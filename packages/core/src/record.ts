// Your own voice. One take covers a whole part; this cuts it into one clip per sentence.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { alignSentences, type HeardWord } from "./align.ts";
import type { Line } from "./speech.ts";

export interface TakeResult {
  sayHash: string;
  say: string;
  /** False when the sentence was not found in the take. It keeps its old voice. */
  found: boolean;
  seconds?: number;
}

/** When every word of a recording was spoken, according to Whisper. */
export function transcribe(audio: string): HeardWord[] {
  const out = mkdtempSync(join(tmpdir(), "sketchcast-whisper-"));
  const wav = join(out, "take.wav");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-i",
    audio,
    "-ac",
    "1",
    "-ar",
    "16000",
    wav,
  ]);
  execFileSync(
    "uvx",
    [
      "--python",
      "3.12",
      "--from",
      "openai-whisper",
      "whisper",
      wav,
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
  const json = JSON.parse(readFileSync(join(out, "take.json"), "utf8")) as {
    segments: { words?: HeardWord[] }[];
  };
  return json.segments.flatMap((segment) => segment.words ?? []);
}

/**
 * Cuts a take of one part into its sentences and saves each as
 * `recorded/<sayHash>.mp3`, at the same loudness as the AI voice.
 * A sentence that is not in the take is left as it was.
 */
export function cutTake(dir: string, take: string, lines: Line[]): TakeResult[] {
  const cuts = alignSentences(
    lines.map((line) => line.say),
    transcribe(take),
  );
  mkdirSync(join(dir, "recorded"), { recursive: true });
  return lines.map((line, index) => {
    const cut = cuts[index];
    if (!cut) {
      return { sayHash: line.sayHash, say: line.say, found: false };
    }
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
      join(dir, "recorded", `${line.sayHash}.mp3`),
    ]);
    return {
      sayHash: line.sayHash,
      say: line.say,
      found: true,
      seconds:
        Math.round(((Number.isFinite(cut.end) ? cut.end : cut.start) - cut.start) * 100) / 100,
    };
  });
}
