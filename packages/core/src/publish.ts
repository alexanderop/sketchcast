// What YouTube needs next to the video file: subtitles and chapters. Both come
// straight from the script and the voice timing, so they are always in step
// with the picture. The title and the description are written by a person or an agent.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { linesOf } from "./speech.ts";
import type { ScenePlan } from "./timeline.ts";
import type { Video } from "./types.ts";

const stamp = (seconds: number) => {
  const ms = Math.round(seconds * 1000);
  const part = (value: number, size = 2) => String(value).padStart(size, "0");
  return `${part(Math.floor(ms / 3600000))}:${part(Math.floor(ms / 60000) % 60)}:${part(Math.floor(ms / 1000) % 60)},${part(ms % 1000, 3)}`;
};
const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/** Subtitles in SRT: one entry per sentence, shown while it is spoken. */
export function subtitles(video: Video, plans: ScenePlan[]): string {
  const lines = linesOf(video);
  let n = 0;
  return plans
    .flatMap((plan) =>
      plan.beats.map((beat) => {
        const line = lines[n++]!;
        return `${n}\n${stamp(plan.start + beat.at)} --> ${stamp(plan.start + beat.at + beat.length)}\n${line.say}\n`;
      }),
    )
    .join("\n");
}

/** One chapter per part, at the second its first scene starts. */
export function chapters(video: Video, plans: ScenePlan[]): { at: number; name: string }[] {
  let scene = 0;
  return video.parts.map((part) => {
    const at = plans[scene]?.start ?? 0;
    scene += part.scenes.length;
    return { at, name: part.name };
  });
}

/** Writes `out/<name>.srt` and `out/youtube.md`. Returns the two files. */
export function publish(name: string, video: Video, plans: ScenePlan[], dir: string): string[] {
  const out = join(dir, "out");
  mkdirSync(out, { recursive: true });
  const list = chapters(video, plans);
  const short = list.some((chapter, i) => (list[i + 1]?.at ?? Infinity) - chapter.at < 10);
  const srt = join(out, `${name}.srt`);
  const notes = join(out, "youtube.md");
  writeFileSync(srt, subtitles(video, plans));
  writeFileSync(
    notes,
    `# ${video.title}

## Chapters

Paste these lines into the description.${list.length < 3 || short ? " YouTube only shows chapters when there are at least three and each is 10 seconds or longer; this video does not meet that yet." : ""}

${list.map((chapter) => `${clock(chapter.at)} ${chapter.name}`).join("\n")}

## Subtitles

Upload \`${name}.srt\` under Subtitles in YouTube Studio.
`,
  );
  return [srt, notes];
}
