// A render made of one segment per scene. A segment is kept by the hash of everything its frames
// come from, so a scene that did not change is never rendered again, and the scenes that did all
// render at once. The sound does not depend on the picture: it is mixed by itself, by HyperFrames'
// own mixer (`mix.ts`), and laid under the joined segments.
import { execFile } from "node:child_process";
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
import {
  createConsoleLogger,
  createRenderJob,
  executeRenderJob,
  resolveConfig,
} from "@hyperframes/producer";
import { pageOf } from "./build.ts";
import { mixSound } from "./mix.ts";

const run = promisify(execFile);

// Bump it when a segment's frames change for a reason its files do not show.
const FORMAT = "1";
// More renders than this side by side only add browsers that wait for the same cores.
const AT_ONCE = 8;
const REFS = /(?:compositions|assets)\/[^"'()\s>]+/g;

interface Segments {
  build: string;
  cache: string;
  final: string;
  scenes: number;
  total: number;
  /** The HyperFrames version that renders; a segment made by another one is made again. */
  version: string;
  /** Whether to join once the scenes are rendered. Until it settles, nothing in `final` changes. */
  ready: Promise<boolean>;
  /** Stops the renders still running; the segments already made stay in `cache`. */
  signal?: AbortSignal;
  /** How far the scenes still missing are rendered, from 0 to 100. */
  progress?: (percent: number) => void;
}

/**
 * Renders the scenes of the project in `build` that `cache` does not hold yet, and joins every
 * scene with the sound into `final`.
 */
export async function renderSegments(input: Segments): Promise<boolean> {
  const { build, cache, scenes, version } = input;
  mkdirSync(cache, { recursive: true });
  const segments = Array.from({ length: scenes }, (_, index) => ({
    page: pageOf(index),
    file: join(cache, `${keyOf(build, pageOf(index), version)}.mp4`),
  }));
  const missing = segments.filter((segment) => !existsSync(segment.file));
  // The working files stay out of `build`: HyperFrames checks it again whenever a file there changes.
  const sound = join(cache, "sound.m4a");
  await Promise.all([
    renderAll(build, missing, input),
    mixSound(build, input.total, sound, join(cache, "mix"), input.signal),
  ]);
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
    "copy",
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
function keyOf(build: string, page: string, version: string): string {
  const hash = createHash("sha256").update(`${FORMAT}\nhyperframes@${version}\n`);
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
  options: Pick<Segments, "signal" | "progress">,
): Promise<void> {
  if (!segments.length) return;
  const cores = availableParallelism();
  const atOnce = Math.min(segments.length, AT_ONCE);
  // On 12 cores: one scene renders with 6 workers, eight side by side with 2 each. Half the cores
  // per render, because the browsers wait on paint as much as on the processor.
  const workers = Math.max(1, Math.min(Math.floor(cores / 2), Math.floor((cores * 1.5) / atOnce)));
  const done = new Map<string, number>();
  const report = (page: string, percent: number) => {
    done.set(page, percent);
    options.progress?.([...done.values()].reduce((sum, value) => sum + value, 0) / segments.length);
  };
  const queue = [...segments];
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      for (let segment = queue.shift(); segment; segment = queue.shift()) {
        options.signal?.throwIfAborted();
        await renderOne(build, segment, workers, report, options.signal);
      }
    }),
  );
}

// What `npx hyperframes render` asks of the producer by default: quality "looks" (standard at CRF 16),
// 30 fps, and the browser's GPU picked by HyperFrames, with BeginFrame capture where it works.
const engine = () =>
  resolveConfig({
    browserGpuMode: "auto",
    forceScreenshot: false,
    beginFrameFirstFrameDeadlineMs: 20_000,
  });

async function renderOne(
  build: string,
  segment: { page: string; file: string },
  workers: number,
  report: (page: string, percent: number) => void,
  signal: AbortSignal | undefined,
): Promise<void> {
  const part = segment.file.replace(/\.mp4$/, ".part.mp4");
  const job = createRenderJob({
    fps: 30,
    quality: "standard",
    crf: 16,
    format: "mp4",
    workers,
    entryFile: `pages/${segment.page}`,
    producerConfig: engine(),
    logger: createConsoleLogger("error"),
  });
  try {
    await executeRenderJob(
      job,
      build,
      part,
      (current) => report(segment.page, current.progress),
      signal,
    );
  } catch (error) {
    rmSync(part, { force: true });
    throw new Error(`The render of ${segment.page} failed.`, { cause: error });
  }
  renameSync(part, segment.file);
  report(segment.page, 100);
}
