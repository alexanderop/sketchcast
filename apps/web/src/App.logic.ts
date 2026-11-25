import type { LineState, SceneData } from "./types";

export interface DraftPart {
  name: string;
  scenes: SceneData[];
}

// Scenes are numbered through the whole video; each lives in the list of one part.
export const locate = (parts: ReadonlyArray<DraftPart>, index: number) => {
  let left = index;
  for (const [part, { scenes }] of parts.entries()) {
    if (left < scenes.length) return { part, at: left };
    left -= scenes.length;
  }
  return { part: parts.length - 1, at: 0 };
};

const firstOf = (parts: ReadonlyArray<DraftPart>, part: number) =>
  parts.slice(0, part).reduce((sum, each) => sum + each.scenes.length, 0);

const indexOf = (parts: ReadonlyArray<DraftPart>, scene: SceneData) =>
  parts.flatMap((part) => part.scenes).indexOf(scene);

// The outline operations change `parts` in place, because the draft is reactive, and return the
// number of the scene that should be selected afterwards.

export const insertScene = (parts: DraftPart[], part: number, at: number, scene: SceneData) => {
  parts[part]?.scenes.splice(at, 0, scene);
  return firstOf(parts, part) + at;
};

export const removeScene = (parts: DraftPart[], index: number) => {
  const { part, at } = locate(parts, index);
  parts[part]?.scenes.splice(at, 1);
  return Math.max(0, index - 1);
};

export const copyScene = (parts: DraftPart[], index: number) => {
  const { part, at } = locate(parts, index);
  const original = parts[part]?.scenes[at];
  if (!original) return index;
  // A diagram's node ids stay; they only have to be unique inside one scene. The copy goes
  // through JSON because the draft is a reactive proxy, which structuredClone refuses.
  const twin: SceneData = JSON.parse(JSON.stringify(original));
  parts[part]?.scenes.splice(at + 1, 0, twin);
  return index + 1;
};

// Moves a scene one place. At the edge of a part it crosses into the neighbouring part.
export const moveScene = (parts: DraftPart[], index: number, by: number) => {
  const { part, at } = locate(parts, index);
  const list = parts[part]?.scenes;
  const moved = list?.splice(at, 1)[0];
  if (!list || !moved) return index;
  const target = at + by;
  const previous = parts[part - 1];
  const following = parts[part + 1];
  if (target < 0 && previous) previous.scenes.push(moved);
  else if (target > list.length && following) following.scenes.unshift(moved);
  else list.splice(Math.min(Math.max(target, 0), list.length), 0, moved);
  return indexOf(parts, moved);
};

// Puts a scene in front of another one, anywhere in the video. Dropped at the very end, it joins
// the last part.
export const placeScene = (parts: DraftPart[], from: number, before: number) => {
  const all = parts.flatMap((part) => part.scenes);
  const moved = all[from];
  const next = all[before];
  if (!moved || moved === next) return from;
  const origin = locate(parts, from);
  parts[origin.part]?.scenes.splice(origin.at, 1);
  const target = next ? parts.find((part) => part.scenes.includes(next)) : parts.at(-1);
  if (!target) return from;
  target.scenes.splice(next ? target.scenes.indexOf(next) : target.scenes.length, 0, moved);
  return indexOf(parts, moved);
};

export interface PartView {
  index: number;
  name: string;
  // The number of the part's first scene in the whole video.
  first: number;
  scenes: SceneData[];
  lines: LineState[];
  recorded: number;
  seconds: number;
}

export const partViews = (
  parts: ReadonlyArray<DraftPart>,
  lines: ReadonlyArray<LineState>,
): PartView[] =>
  parts.map((part, index) => {
    const own = lines.filter((line) => line.part === index);
    return {
      index,
      name: part.name,
      first: firstOf(parts, index),
      scenes: part.scenes,
      lines: own,
      recorded: own.filter((line) => line.source === "recorded").length,
      seconds: own.reduce((sum, line) => sum + line.seconds, 0),
    };
  });

// The first part that still has a sentence without a recording.
export const nextToRecord = (parts: ReadonlyArray<PartView>) =>
  parts.find((part) => part.recorded < part.lines.length)?.index ?? 0;

// The check names the scene at the start of each problem: "Scene 3 (code): ...".
export const problemsOfScene = (problems: ReadonlyArray<string>, scene: number) => {
  const prefix = `Scene ${scene + 1} (`;
  return {
    scene: problems.filter((problem) => problem.startsWith(prefix)),
    other: problems.filter((problem) => !problem.startsWith(prefix)),
  };
};

export const clock60 = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

// What a new video is called when it starts from an idea: a folder name from its first words,
// and a title from its first sentence.
export const namesOfIdea = (idea: string, folder: string) => {
  const text = idea.trim();
  return {
    name: folder.trim() || text.split(/\s+/).slice(0, 4).join("-"),
    title: (text.split(/\n|[.?!](?=\s)/)[0] ?? "").slice(0, 70),
  };
};
