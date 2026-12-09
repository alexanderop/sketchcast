// The steps from a script to a video. The command line and the editor both use these.
import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { normalize } from "./align.ts";
import { buildProject } from "./build.ts";
import { factsOf } from "./facts.ts";
import { ensureWords } from "./record.ts";
import { folderFiles } from "./files.node.ts";
import { checkVideo } from "./rules.ts";
import { cutTimes } from "./scenes/cuts.ts";
import { linesOf, type Line } from "./speech.ts";
import { paceOf, withFormat } from "./theme.ts";
import { plan, type ScenePlan } from "./timeline.ts";
import { renderSegments } from "./segments.ts";
import { scenesOf, type Video } from "./types.ts";
import { voiceClips, voiceOf } from "./voice.ts";

export const ROOT = join(import.meta.dirname, "../../..");
// The library of videos. Scenarios point it at a folder of their own, so they never touch real work.
export const VIDEOS = process.env.SKETCHCAST_VIDEOS ?? join(ROOT, "videos");
export const dirOf = (name: string) => join(VIDEOS, name);
export const listVideos = () =>
  readdirSync(VIDEOS).filter((name) => existsSync(join(dirOf(name), "script.json")));

export function loadVideo(name: string): Video {
  const file = join(dirOf(name), "script.json");
  if (!existsSync(file)) {
    throw new Error(`No script at videos/${name}/script.json`);
  }
  return JSON.parse(readFileSync(file, "utf8")) as Video;
}

/** Saves a script, unless it breaks a rule. Returns the problems. */
export function saveVideo(name: string, video: Video): string[] {
  const problems = checkVideo(video, folderFiles(dirOf(name)));
  if (!problems.length) {
    writeFileSync(join(dirOf(name), "script.json"), `${JSON.stringify(video, null, 2)}\n`);
  }
  return problems;
}

const version = () =>
  JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).config.hyperframes as string;
export const hyperframes = (args: string[], cwd: string) =>
  spawnSync("npx", ["--yes", `hyperframes@${version()}`, ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
export const newest = (dir: string, ending = "") =>
  readdirSync(dir)
    .filter((f) => f.endsWith(ending))
    .map((f) => join(dir, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];

export interface Finding {
  severity: string;
  text: string;
}

export interface Built {
  total: number;
  plans: ScenePlan[];
  /** HyperFrames' check of the project. It runs while the caller goes on, for example to render. */
  findings: Promise<Finding[]>;
}

export const hasErrors = (findings: Finding[]) =>
  findings.some((finding) => finding.severity === "error");

/**
 * Writes the HyperFrames project and runs HyperFrames' own checks on it.
 * It makes the missing AI voice first, unless `draft` is set: then missing sentences stay silent, which is enough to look at the picture.
 */
export async function buildVideo(
  name: string,
  options: { draft?: boolean; forRender?: boolean } = {},
): Promise<Built> {
  const video = loadVideo(name);
  const lines = linesOf(video);
  const plans = plan(lines, voiceClips(video, dirOf(name), lines, options.draft), paceOf(video));
  const out = join(dirOf(name), "build");
  const total = await withFormat("wide", () => buildProject(name, video, plans, dirOf(name), out));

  return { total, plans, findings: checkProject(out, options.forRender) };
}

// Before a render, the craft and contrast passes are advice nobody reads: without them the check takes half as long.
async function checkProject(out: string, forRender = false): Promise<Finding[]> {
  // It exits with an error when it finds one; its report is on stdout either way.
  const stdout = await promisify(execFile)(
    "npx",
    [
      "--yes",
      `hyperframes@${version()}`,
      "check",
      "--json",
      ...(forRender ? ["--no-craft", "--no-contrast"] : []),
    ],
    {
      cwd: out,
      maxBuffer: 64 * 1024 * 1024,
    },
  ).then(
    (result) => result.stdout,
    (error: { stdout?: string; message: string }) => error.stdout || "",
  );
  const report = JSON.parse(stdout || "{}") as Record<string, unknown>;
  // A check that crashed has no findings, only the reason: that is one error of its own.
  const failure = report.error as { code?: string; message?: string } | undefined;
  if (report.ok === false && failure) {
    return [{ severity: "error", text: `${failure.code ?? "check"}: ${failure.message ?? ""}` }];
  }
  const findings: Finding[] = [];
  (function collect(node: unknown) {
    if (Array.isArray(node)) {
      node.forEach(collect);
    } else if (node && typeof node === "object") {
      const record = node as Record<string, unknown>;
      for (const finding of (record.findings as Record<string, string>[] | undefined) ?? []) {
        findings.push({
          severity: finding.severity ?? "warning",
          text: `${finding.code ?? finding.rule ?? ""}: ${finding.message ?? ""}`,
        });
      }
      Object.entries(record).forEach(([key, value]) => key !== "findings" && collect(value));
    }
  })(report);
  return findings;
}

interface Still {
  at: number;
  file: string;
}

/** One frame from the end of each scene, where everything is on screen, then one before each cut of a `cuts` scene. */
function stillsOf(name: string, plans: ScenePlan[]): Still[] {
  const stills = join(dirOf(name), "out", "stills");
  const cuts = join(stills, "cuts");
  mkdirSync(stills, { recursive: true });
  rmSync(cuts, { recursive: true, force: true });
  const scenes = scenesOf(loadVideo(name));
  const pad = (n: number) => String(n).padStart(2, "0");
  // A scene of several pictures is judged picture by picture: each one just before it is cut away.
  const earlier = plans.flatMap((p, index) => {
    const scene = scenes[index];
    if (scene?.type !== "cuts" || !p.beats[0]) return [];
    return cutTimes(scene, p.beats[0])
      .slice(1)
      .map((time, n) => ({
        at: p.start + time - 0.1,
        file: join(cuts, `${pad(index + 1)}-${n + 1}.png`),
      }));
  });
  if (earlier.length) mkdirSync(cuts, { recursive: true });
  return [
    ...plans.map((p, i) => ({
      at: p.start + p.duration - 0.25,
      file: join(stills, `${pad(i + 1)}.png`),
    })),
    ...earlier,
  ];
}

/** Takes the stills with HyperFrames from the built project. Returns the image files in scene order. */
export function snapshotVideo(name: string, plans: ScenePlan[]): string[] {
  const out = join(dirOf(name), "build");
  const stills = stillsOf(name, plans);
  const run = hyperframes(
    ["snapshot", "--json", "--at", stills.map((still) => still.at.toFixed(2)).join(",")],
    out,
  );
  // One frame per `--at` time, in that order; HyperFrames may add the last frame after them.
  const result = JSON.parse(run.stdout || "{}") as {
    ok?: boolean;
    frames?: { path: string; time: number }[];
    error?: { message?: string };
  };
  if (!result.ok || !result.frames) {
    throw new Error(
      `HyperFrames could not take the stills: ${result.error?.message ?? run.stderr}`,
    );
  }
  const frames = result.frames;
  return stills.flatMap((still, i) => {
    const frame = frames[i];
    if (!frame) return [];
    copyFileSync(frame.path, still.file);
    return [still.file];
  });
}

/** Cuts the stills out of a rendered video: the frames are already there, so no browser starts again. */
async function stillsFromRender(name: string, plans: ScenePlan[], mp4: string): Promise<void> {
  await Promise.all(
    stillsOf(name, plans).map((still) =>
      promisify(execFile)("ffmpeg", [
        "-y",
        "-loglevel",
        "error",
        "-ss",
        still.at.toFixed(2),
        "-i",
        mp4,
        "-frames:v",
        "1",
        still.file,
      ]),
    ),
  );
}

// HyperFrames picks 3 workers by itself. On 12 cores, 6 renders the showcase in 12.4 s instead of 14.4 s;
// more than that starves the audio mix that runs beside the capture.
export const RENDER = [
  "render",
  "--workers",
  String(Math.max(1, Math.floor(availableParallelism() / 2))),
];

/**
 * Renders the built project to `videos/<name>/out/<name>.mp4`, and notes where each scene starts in it.
 * Only the scenes that changed since the last render are rendered again.
 * With `stills`, it also cuts one still per scene out of the render, as `snapshotVideo` would take them.
 */
export async function renderVideo(
  name: string,
  plans: ScenePlan[],
  options: { stills?: boolean; findings?: Promise<Finding[]> } = {},
): Promise<string | undefined> {
  mkdirSync(join(dirOf(name), "out"), { recursive: true });
  const final = join(dirOf(name), "out", `${name}.mp4`);
  const last = plans.at(-1)!;
  const joined = await renderSegments({
    build: join(dirOf(name), "build"),
    cache: join(dirOf(name), "segments"),
    final,
    scenes: plans.length,
    total: last.start + last.duration,
    version: version(),
    // The scenes render while HyperFrames checks the project; the video is only replaced when the check passes.
    ready: options.findings?.then((findings) => !hasErrors(findings)) ?? Promise.resolve(true),
  });
  if (!joined) return undefined;
  if (options.stills) await stillsFromRender(name, plans, final);
  writeFileSync(join(dirOf(name), "out", "plan.json"), JSON.stringify(plans.map((p) => p.start)));
  // The full timing of this render. The vertical cut and its captions are made from it.
  writeFileSync(join(dirOf(name), "out", "plans.json"), JSON.stringify(plans));
  return final;
}

/**
 * Reads what Whisper heard in every clip and reports the ones that lost words.
 * An agent cannot hear, so this is the check that a clip says its sentence.
 * A clip is heard once, when it is made; this only hears the ones made before that.
 */
export function verifyVoice(name: string, lines: Line[]): string[] {
  const problems: string[] = [];
  const voices = lines.map((line) => voiceOf(dirOf(name), line));
  ensureWords(voices.filter((voice) => voice.source !== "none").map((voice) => voice.file));
  for (const [index, line] of lines.entries()) {
    const { source, file } = voices[index]!;
    if (source === "none") continue;
    const heardWords = factsOf(file).words;
    if (!heardWords) {
      problems.push(
        `Scene ${line.scene + 1} (${source}): "${line.say}" could not be heard, because Whisper did not run.`,
      );
      continue;
    }
    const words = heardWords.flatMap((word) => normalize(word.word));
    const heard = new Set(words);
    const squashed = words.join("");
    // A respelled word ("com-POSE-able") is heard as one word, and a name as two ("use counter").
    // So a word also counts when it is part of what was heard, and the sentence is checked as written and as spoken.
    const lostOf = (text: string) =>
      normalize(text).filter(
        (word) => !heard.has(word) && !(word.length >= 3 && squashed.includes(word)),
      );
    const expected = normalize(line.say);
    const lost = [lostOf(line.say), lostOf(line.spoken)].sort((a, b) => a.length - b.length)[0]!;
    if (lost.length > Math.max(1, expected.length * 0.25)) {
      problems.push(
        `Scene ${line.scene + 1} (${source}): "${line.say}" may be missing: ${lost.join(", ")}. Whisper mishears names, so listen to it before you redo it.`,
      );
    }
  }
  return problems;
}

export const lengthOf = (file: string) =>
  Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ]).toString(),
  );
export { checkVideo, linesOf, scenesOf };
