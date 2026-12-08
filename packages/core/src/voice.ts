import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cameraFileOf } from "./camera.ts";
import { factsOf, seconds } from "./facts.ts";
import { ensureWords } from "./record.ts";
import { estimateSeconds } from "./sentence.ts";
import type { Line } from "./speech.ts";
import { LEAD, TAIL } from "./theme.ts";
import type { Clip } from "./timeline.ts";
import { scenesOf, type Video } from "./types.ts";

const ROOT = join(import.meta.dirname, "../../..");

/** Width divided by height of a recording. */
export function aspectOf(file: string): number {
  const [width, height] = execFileSync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height",
    "-of",
    "csv=p=0",
    file,
  ])
    .toString()
    .trim()
    .split(",")
    .map(Number);
  return width && height ? width / height : 16 / 9;
}

export type Source = "recorded" | "ai" | "none";

export interface Voice {
  /** The voice the video uses for this sentence. */
  source: Source;
  file: string;
  /** Which versions exist. A sentence can have both: your recording and the AI draft. */
  ai: string | undefined;
  recorded: string | undefined;
}

// videos/<name>/voice.json lists the sentences where you chose the AI draft over your own recording.
const choicesFile = (dir: string) => join(dir, "voice.json");
const choices = (dir: string): Record<string, "ai"> =>
  existsSync(choicesFile(dir)) ? JSON.parse(readFileSync(choicesFile(dir), "utf8")) : {};

/** Where a sentence's voice comes from. Your recording wins over the AI draft, unless you chose the draft. */
export function voiceOf(dir: string, line: Line): Voice {
  const recordedFile = join(dir, "recorded", `${line.sayHash}.mp3`);
  const aiFile = join(dir, "voice", `${line.hash}.mp3`);
  const inherited = line.previousTake && join(dir, "recorded", line.previousTake.hash + ".mp3");
  const recorded = existsSync(recordedFile)
    ? recordedFile
    : inherited &&
        existsSync(inherited) &&
        !existsSync(join(dir, "recorded", line.sayHash + ".detached"))
      ? inherited
      : undefined;
  const ai = existsSync(aiFile) ? aiFile : undefined;
  if (line.silent || (line.manual && !recorded)) return { source: "none", file: "", ai, recorded };
  if (recorded && (line.manual || !(ai && choices(dir)[line.sayHash] === "ai"))) {
    return { source: "recorded", file: recorded, ai, recorded };
  }
  return { source: ai ? "ai" : "none", file: aiFile, ai, recorded };
}

/** Chooses which version of a sentence the video uses, when both exist. */
export function chooseVoice(dir: string, line: Line, source: "ai" | "recorded") {
  const all = choices(dir);
  if (source === "ai") {
    all[line.sayHash] = "ai";
  } else {
    delete all[line.sayHash];
  }
  writeFileSync(choicesFile(dir), `${JSON.stringify(all, null, 2)}\n`);
}

/** Generates AI clips for the given sentences. */
export function generateVoice(dir: string, lines: Line[]) {
  const wanted = lines.filter((line, i) => lines.findIndex((l) => l.hash === line.hash) === i);
  if (!wanted.length) return;
  console.log(
    `Voice: generating ${wanted.length} sentence(s) with the AI voice. This takes about as long as the audio itself.`,
  );
  mkdirSync(join(dir, "voice"), { recursive: true });
  const jobs = join(mkdtempSync(join(tmpdir(), "sketchcast-")), "jobs.json");
  writeFileSync(
    jobs,
    JSON.stringify(
      wanted.map((line) => ({
        out: join(dir, "voice", `${line.hash}.mp3`),
        text: line.spoken,
        tempo: line.tempo,
      })),
    ),
  );
  execFileSync("uv", ["run", join(ROOT, "voice/narrate.py"), jobs], {
    stdio: ["ignore", "inherit", "ignore"],
  });
  ensureWords(wanted.map((line) => join(dir, "voice", `${line.hash}.mp3`)));
}

/** Makes an AI clip for every sentence that has no voice yet, and returns the clip of each sentence. */
export function ensureVoice(dir: string, lines: Line[]): Clip[] {
  generateVoice(
    dir,
    lines.filter((line) => !line.manual && !line.silent && voiceOf(dir, line).source === "none"),
  );
  ensureWords(
    lines.filter((line) => !line.manual && !line.silent).map((line) => voiceOf(dir, line).file),
  );
  return draftVoice(dir, lines);
}

/** The clip of each sentence without making any: a sentence with no voice stays silent, at the length it will roughly have. */
export function draftVoice(dir: string, lines: Line[]): Clip[] {
  return lines.map((line) => {
    const voice = voiceOf(dir, line);
    if (voice.source === "none") {
      return { file: "", length: estimateSeconds(line.say) };
    }
    const camera = voice.source === "recorded" ? cameraFileOf(voice.file) : undefined;
    return { file: voice.file, ...factsOf(voice.file), ...(camera ? { camera } : {}) };
  });
}

/**
 * The voice clip of every sentence. A filmed scene brings its own sound, so it gets no voice:
 * its place on the clock is as long as its footage. With `draft`, missing AI clips are not made.
 */
export function voiceClips(video: Video, dir: string, lines: Line[], draft = false): Clip[] {
  const scenes = scenesOf(video);
  const filmed = (line: Line) => {
    const scene = scenes[line.scene]!;
    return scene.type === "clip" && scene.sound ? scene : undefined;
  };
  const spoken = lines.filter((line) => !filmed(line));
  const made = draft ? draftVoice(dir, spoken) : ensureVoice(dir, spoken);
  return lines.map((line) => {
    const scene = filmed(line);
    if (!scene) return made[spoken.indexOf(line)]!;
    const footage = existsSync(join(dir, scene.video)) ? seconds(join(dir, scene.video)) : 3;
    return {
      file: "",
      length: Math.max(1, Math.round((footage - (scene.from ?? 0) - LEAD - TAIL) * 100) / 100),
    };
  });
}

/** The loudness of a clip over time, as `buckets` values from 0 to 1. For drawing a waveform. */
export function peaksOf(file: string, buckets = 48): number[] {
  const raw = execFileSync(
    "ffmpeg",
    ["-loglevel", "error", "-i", file, "-ac", "1", "-ar", "4000", "-f", "s16le", "-"],
    { maxBuffer: 16 * 1024 * 1024 },
  );
  const samples = new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 2));
  const size = Math.max(1, Math.floor(samples.length / buckets));
  return Array.from({ length: buckets }, (_, bucket) => {
    let max = 0;
    for (let i = bucket * size; i < Math.min(samples.length, (bucket + 1) * size); i++) {
      max = Math.max(max, Math.abs(samples[i]!));
    }
    return Math.round((max / 32768) * 100) / 100;
  });
}
