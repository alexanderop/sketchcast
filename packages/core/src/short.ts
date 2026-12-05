// A vertical video for YouTube Shorts. It is not a crop of the wide video: the same scenes are
// built again for a 9:16 picture, with the title on top and each sentence as a caption.
// With a part number it is only that part, which is how one tip of a list video becomes a Short.
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildProject } from "./build.ts";
import { dirOf, hyperframes, newest, RENDER } from "./pipeline.ts";
import { linesOf } from "./speech.ts";
import { paceOf, withFormat } from "./theme.ts";
import { plan, type ScenePlan } from "./timeline.ts";
import type { Video } from "./types.ts";
import { voiceClips } from "./voice.ts";

/** YouTube takes Shorts up to three minutes. */
export const SHORT_LIMIT = 180;

/** The video a Short is made of: all of it, or one part (counted from 1). */
export function cutOf(video: Video, part?: number): Video {
  if (part === undefined) return video;
  const only = video.parts[part - 1];
  if (!only) throw new Error(`There is no part ${part}. The video has ${video.parts.length}.`);
  return { ...video, title: only.name, parts: [only] };
}

/** Writes the 9:16 project to `videos/<name>/short/`. With `draft`, sentences without a voice stay silent. */
export async function buildShort(
  name: string,
  video: Video,
  part?: number,
  draft = false,
): Promise<{ out: string; plans: ScenePlan[]; total: number }> {
  const dir = dirOf(name);
  const cut = cutOf(video, part);
  const lines = linesOf(cut);
  const plans = plan(lines, voiceClips(cut, dir, lines, draft), paceOf(cut));
  const last = plans.at(-1)!;
  if (last.start + last.duration > SHORT_LIMIT) {
    throw new Error(
      `This cut is ${Math.round(last.start + last.duration)} seconds. A Short is at most ${SHORT_LIMIT}; pick one part with --part.`,
    );
  }
  const out = join(dir, "short");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  return {
    out,
    plans,
    total: await withFormat("tall", () =>
      buildProject(`${name}-short`, cut, plans, dir, out, { title: cut.title }),
    ),
  };
}

/** Renders `out/<name>-short.mp4`, or `out/<name>-short-<part>.mp4` for one part. */
export async function makeShort(name: string, video: Video, part?: number): Promise<string> {
  const { out } = await buildShort(name, video, part);
  return copyRender(name, out, `${name}-short${part === undefined ? "" : `-${part}`}.mp4`);
}

/**
 * A video made only as a Short has no wide picture: its render is the Short of all of it, at
 * `out/<name>.mp4` where the wide render would be, with the scene starts beside it.
 */
export async function renderShortOnly(name: string, video: Video): Promise<string> {
  const { out, plans } = await buildShort(name, video);
  const final = copyRender(name, out, `${name}.mp4`);
  writeFileSync(join(dirOf(name), "out", "plan.json"), JSON.stringify(plans.map((p) => p.start)));
  return final;
}

function copyRender(name: string, out: string, file: string): string {
  const result = hyperframes(RENDER, out);
  const renders = join(out, "renders");
  const mp4 = existsSync(renders) ? newest(renders, ".mp4") : undefined;
  if (!mp4) {
    throw new Error(
      `The render produced no file.\n${result.stdout.slice(-600)}\n${result.stderr.slice(-600)}`,
    );
  }
  mkdirSync(join(dirOf(name), "out"), { recursive: true });
  const final = join(dirOf(name), "out", file);
  copyFileSync(mp4, final);
  return final;
}

/** One frame per scene of the Short, to look at before rendering. Returns the image files. */
export async function shortStills(name: string, video: Video, part?: number): Promise<string[]> {
  const { out, plans } = await buildShort(name, video, part, true);
  hyperframes(
    ["snapshot", "--at", plans.map((p) => (p.start + p.duration - 0.25).toFixed(2)).join(",")],
    out,
  );
  const { readdirSync } = await import("node:fs");
  const shots = newest(join(out, ".hyperframes/artifacts/snapshots"))!;
  const stills = join(dirOf(name), "out", "short-stills");
  rmSync(stills, { recursive: true, force: true });
  mkdirSync(stills, { recursive: true });
  return readdirSync(shots)
    .filter((f) => f.endsWith(".png"))
    .sort()
    .slice(0, plans.length)
    .map((frame, i) => {
      const file = join(stills, `${String(i + 1).padStart(2, "0")}.png`);
      copyFileSync(join(shots, frame), file);
      return file;
    });
}
