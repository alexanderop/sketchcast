// Your own voice. One take covers a whole part; this cuts it into one clip per sentence.
import { execFileSync } from "node:child_process";
import { renameSync, rmSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { alignSentences, type HeardWord } from "./align.ts";
import { CAMERA_PAD } from "./camera.ts";
import { seconds, factsOf, saveWords } from "./facts.ts";
import type { Line } from "./speech.ts";

export interface TakeResult {
  sayHash: string;
  say: string;
  /** False when the sentence was not found in the take. It keeps its old voice. */
  found: boolean;
  seconds?: number;
}

/**
 * When every word of each recording was spoken, according to Whisper.
 * All of them are heard in one run, because loading Whisper takes longer than hearing a sentence.
 */
export function transcribeAll(audio: ReadonlyArray<string>): HeardWord[][] {
  if (!audio.length) return [];
  const out = mkdtempSync(join(tmpdir(), "sketchcast-whisper-"));
  const wavs = audio.map((file, index) => {
    const wav = join(out, `${index}.wav`);
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-i",
      file,
      "-ac",
      "1",
      "-ar",
      "16000",
      wav,
    ]);
    return wav;
  });
  execFileSync(
    "uvx",
    [
      "--python",
      "3.12",
      "--from",
      "openai-whisper",
      "whisper",
      ...wavs,
      "--model",
      "small.en",
      "--language",
      "en",
      "--word_timestamps",
      "True",
      "--output_format",
      "json",
      "--output_dir",
      out,
    ],
    { stdio: "ignore" },
  );
  return audio.map((_, index) => {
    const json = JSON.parse(readFileSync(join(out, `${index}.json`), "utf8")) as {
      segments: { words?: HeardWord[] }[];
    };
    return json.segments.flatMap((segment) => segment.words ?? []);
  });
}

export const transcribe = (audio: string): HeardWord[] => transcribeAll([audio])[0]!;

/**
 * Hears every clip that has not been heard yet and keeps its words beside it, so a picture can
 * land on a word. A clip Whisper cannot hear keeps the timing guessed from its text.
 */
export function ensureWords(clips: ReadonlyArray<string>) {
  const unheard = [...new Set(clips)].filter((clip) => existsSync(clip) && !factsOf(clip).words);
  if (!unheard.length) return;
  console.log(`Voice: listening to ${unheard.length} clip(s) for the time of each word.`);
  try {
    transcribeAll(unheard).forEach((words, index) => saveWords(unheard[index]!, words));
  } catch (error) {
    console.warn(
      `Voice: Whisper did not run, so pictures land where the text says, not where the word is heard. ${(error as Error).message.split("\n")[0]}`,
    );
  }
}

/** True when a take filmed a picture with the voice. */
export function hasPicture(take: string): boolean {
  try {
    return (
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-select_streams",
        "v",
        "-show_entries",
        "stream=index",
        "-of",
        "csv=p=0",
        take,
      ])
        .toString()
        .trim() !== ""
    );
  } catch {
    return false;
  }
}

/**
 * Cuts the picture of one sentence out of a filmed take: from CAMERA_PAD seconds before `start`
 * to well after `end`. Where the take has no picture that early or that late, its first or last
 * frame stands still, so every clip starts exactly CAMERA_PAD before its sentence.
 */
export function cutPicture(take: string, start: number, end: number, out: string) {
  const from = Math.max(0, start - CAMERA_PAD);
  const until = Number.isFinite(end) ? ["-to", (end + 3 * CAMERA_PAD).toFixed(3)] : [];
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-i",
    take,
    "-ss",
    from.toFixed(3),
    ...until,
    "-an",
    "-vf",
    `tpad=start_mode=clone:start_duration=${(CAMERA_PAD - (start - from)).toFixed(3)}:stop_mode=clone:stop_duration=2,scale=-2:'min(720,ih)'`,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ]);
}

/**
 * Cuts a take of one part into its sentences and saves each as
 * `recorded/<sayHash>.mp3`, at the same loudness as the AI voice.
 * A sentence that is not in the take is left as it was.
 */
export function cutTake(dir: string, take: string, lines: Line[]): TakeResult[] {
  const heard = transcribe(take);
  const cuts = alignSentences(
    lines.map((line) => line.say),
    heard,
  );
  mkdirSync(join(dir, "recorded"), { recursive: true });
  const filmed = hasPicture(take);
  return lines.map((line, index) => {
    const cut = cuts[index];
    if (!cut) {
      return { sayHash: line.sayHash, say: line.say, found: false };
    }
    const clip = join(dir, "recorded", `${line.sayHash}.mp3`);
    const picture = join(dir, "recorded", `${line.sayHash}.mp4`);
    // A take without a picture takes away the picture of the take before it.
    rmSync(picture, { force: true });
    if (filmed) cutPicture(take, cut.start, cut.end, picture);
    const end = Number.isFinite(cut.end) ? ["-to", cut.end.toFixed(3)] : [];
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-i",
      take,
      "-ss",
      cut.start.toFixed(3),
      ...end,
      "-af",
      "loudnorm=I=-16:TP=-1.5",
      "-ac",
      "1",
      "-b:a",
      "128k",
      clip,
    ]);
    // The take was heard already, so the clip's words are known without hearing it again.
    saveWords(
      clip,
      heard
        .filter((word) => word.start >= cut.start && word.end <= cut.end)
        .map((word) => ({ ...word, start: word.start - cut.start, end: word.end - cut.start })),
    );
    return {
      sayHash: line.sayHash,
      say: line.say,
      found: true,
      seconds:
        Math.round(((Number.isFinite(cut.end) ? cut.end : cut.start) - cut.start) * 100) / 100,
    };
  });
}

export function saveSentenceTake(dir: string, take: string, line: Line): TakeResult {
  mkdirSync(join(dir, "recorded"), { recursive: true });
  const clip = join(dir, "recorded", line.sayHash + ".mp3");
  const temporary = join(mkdtempSync(join(dir, "recorded", "take-")), "audio.mp3");
  try {
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-i",
      take,
      "-vn",
      "-af",
      "loudnorm=I=-16:TP=-1.5",
      "-ac",
      "1",
      "-b:a",
      "128k",
      temporary,
    ]);
    const length = seconds(temporary);
    renameSync(temporary, clip);
    const picture = join(dir, "recorded", line.sayHash + ".mp4");
    rmSync(picture, { force: true });
    if (hasPicture(take)) cutPicture(take, 0, Number.POSITIVE_INFINITY, picture);
    return { sayHash: line.sayHash, say: line.say, found: true, seconds: length };
  } finally {
    rmSync(dirname(temporary), { recursive: true, force: true });
  }
}
