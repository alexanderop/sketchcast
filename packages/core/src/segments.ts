// A render made of one segment per scene. A segment is kept by the hash of everything its frames
// come from, so a scene that did not change is never rendered again, and the scenes that did all
// render at once. The sound does not depend on the picture: it is mixed by itself, the way HyperFrames
// mixes it, and laid under the joined segments.
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { pageOf, type Sound } from "./build.ts";

const run = promisify(execFile);

// Bump it when a segment's frames change for a reason its files do not show.
const FORMAT = "1";
// More renders than this side by side only add browsers that wait for the same cores.
const AT_ONCE = 8;
const REFS = /(?:compositions|assets)\/[^"'()\s>]+/g;

/**
 * Renders the scenes of the project in `build` that `cache` does not hold yet, and joins every
 * scene with the sound into `final`. `hyperframes` is how npx names the pinned HyperFrames.
 */
export async function renderSegments(input: {
  build: string;
  cache: string;
  final: string;
  scenes: number;
  total: number;
  hyperframes: string[];
  /** Whether to join once the scenes are rendered. Until it settles, nothing in `final` changes. */
  ready: Promise<boolean>;
}): Promise<boolean> {
  const { build, cache, scenes, hyperframes } = input;
  mkdirSync(cache, { recursive: true });
  const segments = Array.from({ length: scenes }, (_, index) => ({
    page: pageOf(index),
    file: join(cache, `${keyOf(build, pageOf(index), hyperframes)}.mp4`),
  }));
  const missing = segments.filter((segment) => !existsSync(segment.file));
  // The working files stay out of `build`: HyperFrames checks it again whenever a file there changes.
  const sound = join(cache, "sound.wav");
  await Promise.all([renderAll(build, missing, hyperframes), mixSound(build, input.total, sound)]);
  if (!(await input.ready)) return false;

  const list = join(cache, "segments.txt");
  writeFileSync(
    list,
    segments.map((segment) => `file '${segment.file.replaceAll("'", "'\\''")}'`).join("\n"),
  );
  await run("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    list,
    "-i",
    sound,
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-c:v",
    "copy",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-movflags",
    "+faststart",
    input.final,
  ]);

  // The cache holds one video's worth: the segments of the render just made.
  const kept = new Set([sound, list, ...segments.map((segment) => segment.file)]);
  for (const file of readdirSync(cache)) {
    if (!kept.has(join(cache, file))) rmSync(join(cache, file), { force: true });
  }
  return true;
}

/** The hash of a page and of every file it reaches: the compositions it loads and the assets they show. */
function keyOf(build: string, page: string, hyperframes: string[]): string {
  const hash = createHash("sha256").update(`${FORMAT}\n${hyperframes.join(" ")}\n`);
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    const path = join(build, file);
    if (!existsSync(path)) return;
    const bytes = readFileSync(path);
    hash.update(`${file}\n`).update(bytes);
    if (file.endsWith(".html")) {
      for (const [ref] of bytes.toString("utf8").matchAll(REFS)) {
        visit(ref);
      }
    }
  };
  hash.update(readFileSync(join(build, "pages", page)));
  for (const [ref] of readFileSync(join(build, "pages", page), "utf8").matchAll(REFS)) visit(ref);
  return hash.digest("hex").slice(0, 24);
}

async function renderAll(
  build: string,
  segments: { page: string; file: string }[],
  hyperframes: string[],
): Promise<void> {
  if (!segments.length) return;
  const cores = availableParallelism();
  const atOnce = Math.min(segments.length, AT_ONCE);
  // On 12 cores: one scene renders with 6 workers, eight side by side with 2 each. Half the cores
  // per render, because the browsers wait on paint as much as on the processor.
  const workers = Math.max(1, Math.min(Math.floor(cores / 2), Math.floor((cores * 1.5) / atOnce)));
  const queue = [...segments];
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let segment = queue.shift(); segment; segment = queue.shift()) {
        await renderOne(build, segment, workers, hyperframes);
      }
    }),
  );
}

function renderOne(
  build: string,
  segment: { page: string; file: string },
  workers: number,
  hyperframes: string[],
): Promise<void> {
  const part = segment.file.replace(/\.mp4$/, ".part.mp4");
  return new Promise<void>((resolve, reject) => {
    const child = spawn(
      "npx",
      [
        ...hyperframes,
        "render",
        "--workers",
        String(workers),
        "-c",
        `pages/${segment.page}`,
        "-o",
        part,
      ],
      // Renders of one video side by side are the point here, so HyperFrames' one-at-a-time lock is off.
      { cwd: build, env: { ...process.env, HYPERFRAMES_RENDER_LOCK: "off" } },
    );
    let output = "";
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString("utf8")).slice(-4000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0 && existsSync(part)) {
        renameSync(part, segment.file);
        resolve();
      } else {
        rmSync(part, { force: true });
        reject(new Error(`The render of ${segment.page} failed.\n${output.slice(-1200)}`));
      }
    });
  });
}

/**
 * Mixes every sound of the video into one track, as HyperFrames does: a mono file plays on both
 * sides, each clip is trimmed, sped up, set to its volume, faded and placed, then all are summed
 * and held under -1 dB.
 */
async function mixSound(build: string, total: number, file: string): Promise<void> {
  const sounds = JSON.parse(readFileSync(join(build, "sound.json"), "utf8")) as Sound[];
  const length = total.toFixed(6);
  if (!sounds.length) {
    await run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "anullsrc=r=48000:cl=stereo",
      "-t",
      length,
      file,
    ]);
    return;
  }
  const mono = new Map<string, boolean>();
  for (const sound of sounds) {
    if (mono.has(sound.src)) continue;
    const { stdout } = await run("ffprobe", [
      "-v",
      "error",
      "-select_streams",
      "a:0",
      "-show_entries",
      "stream=channels",
      "-of",
      "csv=p=0",
      join(build, sound.src),
    ]);
    mono.set(sound.src, stdout.trim() === "1");
  }
  const clips = sounds.map((sound, index) => {
    const rate = sound.rate ?? 1;
    const delay = Math.round(sound.start * 1000);
    return [
      `[${index}:a]aresample=48000`,
      `atrim=start=${sound.from ?? 0}`,
      mono.get(sound.src) ? "pan=stereo|c0=c0|c1=c0" : "aformat=channel_layouts=stereo",
      ...(rate === 1 ? [] : tempo(rate)),
      `atrim=duration=${sound.duration}`,
      "asetpts=PTS-STARTPTS",
      `volume=${sound.volume}`,
      ...(sound.fadeIn ? [`afade=t=in:st=0:d=${sound.fadeIn}`] : []),
      ...(sound.fadeOut
        ? [`afade=t=out:st=${Math.max(0, sound.duration - sound.fadeOut)}:d=${sound.fadeOut}`]
        : []),
      `adelay=${delay}|${delay}[a${index}]`,
    ].join(",");
  });
  const inputs = sounds.map((_, index) => `[a${index}]`).join("");
  const graph = [
    ...clips,
    `${inputs}amix=inputs=${sounds.length}:normalize=0:duration=longest:dropout_transition=0,apad,atrim=duration=${length},alimiter=limit=0.891:level=0:latency=1[out]`,
  ].join(";");
  await run("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    ...sounds.flatMap((sound) => ["-i", join(build, sound.src)]),
    "-filter_complex",
    graph,
    "-map",
    "[out]",
    "-ar",
    "48000",
    file,
  ]);
}

/** atempo takes 0.5 to 2 at a time, so a larger change is made in steps. */
function tempo(rate: number): string[] {
  const steps: string[] = [];
  let left = rate;
  while (left < 0.5) {
    steps.push("atempo=0.5");
    left /= 0.5;
  }
  while (left > 2) {
    steps.push("atempo=2");
    left /= 2;
  }
  return [...steps, `atempo=${left}`];
}
