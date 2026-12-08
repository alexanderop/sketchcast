import type { Note } from "./domain/Editor.ts";
import type { LineState } from "./domain/State.ts";
import type { Step, StepId } from "./domain/Steps.ts";

// The video the editor opens when it starts: the one you had open last, if it still exists.
export const videoToOpen = (videos: ReadonlyArray<string>, last: string | null) =>
  last !== null && videos.includes(last) ? last : videos[0];

export interface Progress {
  manual?: boolean;
  lines: ReadonlyArray<Pick<LineState, "source">>;
  // When the last render was made, 0 for never.
  rendered: number;
  stale: boolean;
  problems: number;
  // The part the Record step opens the teleprompter on.
  nextPart: number;
}

const recordAction = (recorded: number, total: number, part: number) => {
  if (total > 0 && recorded === total) return "Record again";
  return recorded ? `Continue recording with part ${part + 1}` : "Start recording";
};

// Exactly one step is next: AI voice until every sentence has a voice, then Record while
// recording is started but unfinished (a video may go out with the AI voice alone, so an
// unstarted recording is skipped), then Render until the render is current, then Export.
export const stepsOf = ({
  lines,
  rendered,
  stale,
  problems,
  nextPart,
  manual,
}: Progress): Step[] => {
  const total = lines.length;
  const voiced = lines.filter((line) => line.source !== "none").length;
  const recorded = lines.filter((line) => line.source === "recorded").length;
  const current = rendered > 0 && !stale;
  const next: StepId =
    !manual && voiced < total
      ? "voice"
      : recorded > 0 && recorded < total
        ? "record"
        : current
          ? "export"
          : "render";
  const step = (
    id: StepId,
    label: string,
    fields: Pick<Step, "detail" | "says" | "action" | "done" | "blocked">,
  ): Step => ({ id, label, ...fields, next: id === next });
  return [
    step("voice", "AI voice", {
      detail: `${voiced}/${total}`,
      says: `${voiced} of ${total} sentences have a voice`,
      action: "Generate AI voice",
      done: total > 0 && voiced === total,
      blocked: false,
    }),
    step("record", "Record voice", {
      detail: `${recorded}/${total}`,
      says: `${recorded} of ${total} sentences recorded`,
      action: recordAction(recorded, total, nextPart),
      done: total > 0 && recorded === total,
      blocked: false,
    }),
    step("render", "Render", {
      detail: current ? "current" : rendered ? "out of date" : "none",
      says: current ? "up to date" : rendered ? "out of date" : "not rendered yet",
      action: current
        ? "Show render"
        : rendered
          ? "Render again: the script or a voice has changed"
          : "Render",
      done: current,
      blocked: problems > 0,
    }),
    step("export", "Export", {
      detail: "MP4",
      says: current ? "MP4 ready to save" : "renders first",
      action: current ? "Export MP4" : "Render, then export MP4",
      done: false,
      blocked: problems > 0,
    }),
  ].filter((step) => !manual || step.id !== "voice");
};

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const ONE_SCENE = /^Scene (\d+)(?: \([^)]*\))?: (.+)$/s;
const SCENE_RANGE = /^Scenes (\d+) to (\d+)\b/;

// Which scenes a text is about, counted from 0, and the text without its "Scene 3 (code): "
// prefix. A text that names no scene, or one that does not exist, is about the whole video.
const placeOf = (text: string, count: number) => {
  const inRange = (first: number, last: number) => first >= 1 && first <= last && last <= count;
  const one = ONE_SCENE.exec(text);
  if (one) {
    const at = Number(one[1]);
    if (inRange(at, at)) return { scenes: [at - 1], text: capitalized(one[2]!) };
  }
  const range = SCENE_RANGE.exec(text);
  if (range) {
    const [first, last] = [Number(range[1]), Number(range[2])];
    if (inRange(first, last))
      return { scenes: Array.from({ length: last - first + 1 }, (_, i) => first - 1 + i), text };
  }
  return { scenes: [], text };
};

/** The check's problems and the critic's tips, sorted by the scene they are about, problems first. */
export const notesByScene = (
  problems: ReadonlyArray<string>,
  advice: ReadonlyArray<string>,
  count: number,
) => {
  const scenes: Note[][] = Array.from({ length: count }, () => []);
  const video: Note[] = [];
  const notes = [
    ...problems.map((text) => ({ kind: "problem" as const, text })),
    ...advice.map((text) => ({ kind: "tip" as const, text })),
  ];
  for (const { kind, text } of notes) {
    const place = placeOf(text, count);
    const note = { kind, text: place.text };
    if (!place.scenes.length) video.push(note);
    for (const at of place.scenes) scenes[at]!.push(note);
  }
  return { scenes, video };
};

export const counted = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The mark on a scene: red when one of its notes blocks saving, amber for tips only. */
export const markOf = (notes: ReadonlyArray<Note> = []) => {
  if (!notes.length) return undefined;
  const problems = notes.filter((note) => note.kind === "problem").length;
  const tips = notes.length - problems;
  return {
    kind: problems ? ("problem" as const) : ("tip" as const),
    count: notes.length,
    label: [problems && counted(problems, "problem"), tips && counted(tips, "tip")]
      .filter(Boolean)
      .join(", "),
  };
};

/** The next scene after `current` that has something to fix, wrapping around to the start. */
export const nextToFix = (scenes: ReadonlyArray<ReadonlyArray<Note>>, current: number) => {
  for (let step = 1; step <= scenes.length; step++) {
    const at = (current + step) % scenes.length;
    if (scenes[at]!.length) return at;
  }
  return undefined;
};

export const clock60 = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

// The link in an idea, when the idea is about one article: a link, with or without a few words
// around it. The rest of the text is what the owner wants from the article.
export const articleOf = (idea: string) => {
  const urls = idea.match(/https?:\/\/[^\s<>"')]+/g) ?? [];
  const url = urls[0]?.replace(/[.,;:!?]+$/, "");
  if (urls.length !== 1 || !url) return undefined;
  return {
    url,
    note: idea
      .replace(urls[0] ?? "", " ")
      .replace(/\s+/g, " ")
      .trim(),
  };
};

// A folder name for a video about an article: the last part of its address.
const slugOfUrl = (url: string) =>
  new URL(url).pathname.split("/").findLast((segment) => segment.length > 0) ??
  new URL(url).hostname;

// What a new video is called when it starts from an idea: a folder name from its first words,
// and a title from its first sentence.
export const namesOfIdea = (idea: string, folder: string) => {
  const text = idea.trim();
  const article = articleOf(text);
  // The agent gives a video about an article its real title once it has read the article.
  if (article)
    return { name: folder.trim() || slugOfUrl(article.url), title: slugOfUrl(article.url) };
  return {
    name: folder.trim() || text.split(/\s+/).slice(0, 4).join("-"),
    title: (text.split(/\n|[.?!](?=\s)/)[0] ?? "").slice(0, 70),
  };
};
