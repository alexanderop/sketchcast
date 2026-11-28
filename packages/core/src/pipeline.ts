// The steps from a script to a video. The command line and the editor both use these.
import { execFileSync, spawnSync } from "node:child_process";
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
import { join } from "node:path";
import { normalize } from "./align.ts";
import { buildProject } from "./build.ts";
import { factsOf } from "./facts.ts";
import { ensureWords } from "./record.ts";
import { checkVideo } from "./rules.ts";
import { cutTimes } from "./scenes/cuts.ts";
import { linesOf, type Line } from "./speech.ts";
import { paceOf, withFormat } from "./theme.ts";
import { plan, type ScenePlan } from "./timeline.ts";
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
  const problems = checkVideo(video, dirOf(name));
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

export interface Built {
  total: number;
  plans: ScenePlan[];
  findings: { severity: string; text: string }[];
}

/**
 * Writes the HyperFrames project and runs HyperFrames' own checks on it.
 * It makes the missing AI voice first, unless `draft` is set: then missing sentences stay silent, which is enough to look at the picture.
 */
export async function buildVideo(name: string, draft = false): Promise<Built> {
  const video = loadVideo(name);
  const lines = linesOf(video);
  const plans = plan(lines, voiceClips(video, dirOf(name), lines, draft), paceOf(video));
  const out = join(dirOf(name), "build");
  const total = await withFormat("wide", () => buildProject(name, video, plans, dirOf(name), out));

  hyperframes(["check", "--json"], out);
  const findings: Built["findings"] = [];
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
  })(
    JSON.parse(readFileSync(newest(join(out, ".hyperframes/artifacts/checks"), ".json")!, "utf8")),
  );
  return { total, plans, findings };
}

/** One frame from the end of each scene, where everything is on screen. Returns the image files in scene order. */
export function snapshotVideo(name: string, plans: ScenePlan[]): string[] {
  const out = join(dirOf(name), "build");
  // A scene of several pictures is judged picture by picture: each one just before it is cut away.
  const scenes = scenesOf(loadVideo(name));
  const earlier = plans.flatMap((p, index) => {
    const scene = scenes[index];
    if (scene?.type !== "cuts" || !p.beats[0]) return [];
    return cutTimes(scene, p.beats[0])
      .slice(1)
      .map((time, n) => ({ scene: index, cut: n, at: p.start + time - 0.1 }));
  });
  hyperframes(
    [
      "snapshot",
      "--at",
      [...plans.map((p) => p.start + p.duration - 0.25), ...earlier.map((frame) => frame.at)]
        .map((time) => time.toFixed(2))
        .join(","),
    ],
    out,
  );
  const dir = newest(join(out, ".hyperframes/artifacts/snapshots"))!;
  const frames = readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .slice(0, plans.length);
  const stills = join(dirOf(name), "out", "stills");
  mkdirSync(stills, { recursive: true });
  const cuts = join(stills, "cuts");
  rmSync(cuts, { recursive: true, force: true });
  const all = readdirSync(dir)
    .filter((f) => f.endsWith(".png"))
    .sort();
  const extra = earlier.flatMap((frame, i) => {
    const source = all[plans.length + i];
    if (!source) return [];
    mkdirSync(cuts, { recursive: true });
    const file = join(cuts, `${String(frame.scene + 1).padStart(2, "0")}-${frame.cut + 1}.png`);
    copyFileSync(join(dir, source), file);
    return [file];
  });
  return [
    ...frames.map((frame, i) => {
      const file = join(stills, `${String(i + 1).padStart(2, "0")}.png`);
      copyFileSync(join(dir, frame), file);
      return file;
    }),
    ...extra,
  ];
}

/** Renders the built project to `videos/<name>/out/<name>.mp4`, and notes where each scene starts in it. */
export function renderVideo(name: string, plans: ScenePlan[]): string {
  const out = join(dirOf(name), "build");
  const result = hyperframes(["render"], out);
  const renders = join(out, "renders");
  const mp4 = existsSync(renders) ? newest(renders, ".mp4") : undefined;
  if (!mp4) {
    throw new Error(
      `The render produced no file.\n${result.stdout.slice(-600)}\n${result.stderr.slice(-600)}`,
    );
  }
  mkdirSync(join(dirOf(name), "out"), { recursive: true });
  const final = join(dirOf(name), "out", `${name}.mp4`);
  copyFileSync(mp4, final);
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
