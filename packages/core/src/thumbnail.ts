// The thumbnail is made by the same renderer as the video, so it has the same
// look: a few big words, and next to them a logo or a screenshot if the script
// names one. It is one frame of a one-scene video.
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildProject } from "./build.ts";
import { dirOf, hyperframes, newest } from "./pipeline.ts";
import { withFormat } from "./theme.ts";
import type { Scene, Video } from "./types.ts";

/** Writes `out/thumbnail.png` at 1280 x 720, the size YouTube asks for. */
export async function makeThumbnail(name: string, video: Video): Promise<string> {
  const dir = dirOf(name);
  const { text, kicker, image } = video.thumbnail ?? {
    text: video.title.split(/\s+/).slice(0, 5).join(" "),
  };
  const scene: Scene = image
    ? {
        type: "blocks",
        layout: "split",
        blocks: [
          { id: "words", block: "text", text },
          {
            id: "picture",
            block: "image",
            image,
            ...(/logo|icon/i.test(image) ? { logo: true } : {}),
            side: "right",
          },
        ],
        steps: [{ say: text }],
      }
    : { type: "statement", text, ...(kicker ? { kicker } : {}), say: text };
  const out = join(dir, "thumb");
  // One scene of two seconds; the frame is taken when everything has landed.
  await withFormat("wide", () =>
    buildProject(
      name,
      { title: video.title, sound: false, parts: [{ name: "Thumbnail", scenes: [scene] }] },
      [{ start: 0, duration: 2, beats: [{ file: "", length: 1, at: 0.3 }] }],
      dir,
      out,
    ),
  );
  hyperframes(["snapshot", "--at", "1.8"], out);
  const shots = newest(join(out, ".hyperframes/artifacts/snapshots"))!;
  const frame = join(
    shots,
    readdirSync(shots)
      .filter((f) => f.endsWith(".png"))
      .sort()[0]!,
  );
  mkdirSync(join(dir, "out"), { recursive: true });
  const file = join(dir, "out", "thumbnail.png");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", frame, "-vf", "scale=1280:720", file]);
  return file;
}
