import type { SceneData } from "./domain/Draft.ts";
import type { PartView } from "./domain/Editor.ts";
import type { LineState, Program, SceneState } from "./domain/State.ts";
import { partMenu, sceneMenu, voiceMenu, type Menu } from "./menus.logic.ts";

export interface PartBlock {
  index: number;
  name: string;
  // The number of the part's first scene in the whole video: a click selects it.
  first: number;
  scenes: number;
  // Seconds into the video. A part without scenes starts and ends at the same second.
  start: number;
  end: number;
  // Sentences of the part with the owner's recording, out of all its sentences.
  recorded: number;
  total: number;
}

// Only what the blocks read, so a test can pass a part without its scenes and lines.
type PartOfTimeline = Pick<PartView, "index" | "name" | "first" | "recorded"> & {
  readonly scenes: ReadonlyArray<unknown>;
  readonly lines: ReadonlyArray<unknown>;
};

// One block per part in the timeline's parts row, from the start of its first scene to the end of
// its last. Times come from the built program when there is one, else from the video's state.
export const partBlocks = (
  parts: ReadonlyArray<PartOfTimeline>,
  scenes: ReadonlyArray<SceneState>,
  program?: Pick<Program, "scenes"> | undefined,
): PartBlock[] => {
  const times = program
    ? program.scenes.map((scene) => ({ start: scene.start, end: scene.start + scene.duration }))
    : scenes.map((scene) => ({ start: scene.start, end: scene.start + scene.seconds }));
  let previous = 0;
  return parts.map((part) => {
    const own = times.slice(part.first, part.first + part.scenes.length);
    const start = own[0]?.start ?? previous;
    const end = own.at(-1)?.end ?? start;
    previous = end;
    return {
      index: part.index,
      name: part.name,
      first: part.first,
      scenes: part.scenes.length,
      start,
      end,
      recorded: part.recorded,
      total: part.lines.length,
    };
  });
};

// The part that holds a scene, so the timeline can light it up while that scene is selected.
export const partOfScene = (blocks: ReadonlyArray<PartBlock>, scene: number | undefined) =>
  scene === undefined
    ? undefined
    : blocks.find((block) => scene >= block.first && scene < block.first + block.scenes)?.index;

// Pixels per second: the zoom of the timeline, between these two.
const MIN_SCALE = 6;
const MAX_SCALE = 80;
const ZOOM_STEP = 1.35;

export const zoomedIn = (scale: number) => Math.min(MAX_SCALE, Math.round(scale * ZOOM_STEP));
export const zoomedOut = (scale: number) => Math.max(MIN_SCALE, Math.round(scale / ZOOM_STEP));

// The room after the end of the video, so its last scene never sits under the scroller's edge.
export const TAIL = 48;

// The zoom that shows the whole video in a scroller `room` pixels wide, tail included.
export const fittedScale = (room: number, total: number) =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.floor((room - TAIL) / Math.max(1, total))));

// A stored zoom of 0 follows the scroller: the whole video fits, also after a resize or a new
// build. Any other zoom stays as it is.
export const FIT = 0;
export const scaleOf = (zoom: number, room: number | null, total: number) =>
  zoom === FIT ? fittedScale(room ?? 900, total) : zoom;

// The smallest heights of the other rows in `Timeline.css` (ruler, parts, scenes, moves, voice and
// sound), added up: what the timeline has left over them is what the item bars may claim.
const OTHER_ROWS = 24 + 24 + 44 + 40 + 34 + 24;
// The item bars an open row keeps in sight before the moves, the scenes and the voice grow.
const ITEMS_IN_SIGHT = 4;

// The height of the items row, as a grid track: none without things, one row folded, and open a
// bar per thing (`row` pixels each) that gives up height down to one bar when the timeline is
// small. `cqh` is the timeline's own height, as it is a size container.
export const itemsRow = (count: number | undefined, open: boolean, row: number) => {
  if (count === undefined) return "0px";
  if (!open) return "20px";
  const kept = Math.min(count, ITEMS_IN_SIGHT) * row + 6;
  return `minmax(clamp(20px, 100cqh - ${OTHER_ROWS}px, ${kept}px), ${count * row + 6}px)`;
};

// The seconds under the ruler: closer together when zoomed in, so the labels never overlap.
export const ticksOf = (scale: number, total: number): number[] => {
  const step = scale >= 60 ? 1 : scale >= 26 ? 2 : scale >= 12 ? 5 : 10;
  return Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);
};

// The unlabelled ticks between the labelled ones: every second, or every half second when a
// second is wide. None when they would stand closer than 6 pixels.
export const minorTicksOf = (scale: number, total: number): number[] => {
  const step = scale >= 60 ? 0.5 : 1;
  if (step * scale < 6) return [];
  const major = new Set(ticksOf(scale, total));
  return Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step).filter(
    (tick) => !major.has(tick),
  );
};

export const stampOf = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

// "sounds/key-tick.mp3" reads "key tick".
export const soundNameOf = (src: string) =>
  (src.split("/").pop() ?? src).replace(".mp3", "").replace("-", " ");

// A drawn sign for each sound effect, so the sound row reads at any zoom.
export const soundIconOf = (src: string) => {
  const name = soundNameOf(src);
  return name.startsWith("key")
    ? "⌨"
    : name.startsWith("pop")
      ? "●"
      : name.startsWith("whoosh")
        ? "≋"
        : name.startsWith("click")
          ? "◦"
          : "♪";
};

interface SoundMark {
  // Seconds into the video, of the first sound of the mark.
  readonly start: number;
  readonly srcs: ReadonlyArray<string>;
}

// The sound row's marks: sounds that would stand on top of each other at this zoom share one mark,
// which counts them, so none hides behind another. `size` is a mark's width in pixels.
export const soundMarksOf = (
  sounds: ReadonlyArray<{ readonly start: number; readonly src: string }>,
  scale: number,
  size = 16,
): ReadonlyArray<SoundMark> =>
  [...sounds]
    .sort((a, b) => a.start - b.start)
    .reduce<Array<SoundMark>>((marks, sound) => {
      const last = marks.at(-1);
      if (last !== undefined && (sound.start - last.start) * scale < size)
        marks[marks.length - 1] = { start: last.start, srcs: [...last.srcs, sound.src] };
      else marks.push({ start: sound.start, srcs: [sound.src] });
      return marks;
    }, []);

// "key tick" for one sound, "3 sounds: key tick ×2, pop" for a mark that holds several.
export const soundMarkNameOf = (mark: SoundMark) => {
  if (mark.srcs.length === 1) return soundNameOf(mark.srcs[0] ?? "");
  const counts = new Map<string, number>();
  for (const src of mark.srcs)
    counts.set(soundNameOf(src), (counts.get(soundNameOf(src)) ?? 0) + 1);
  const names = [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name));
  return `${mark.srcs.length} sounds: ${names.join(", ")}`;
};

// The room a transition's badge needs on either side of its cut, in pixels: half of the badge, so
// it covers neither scene's picture nor words, or half of the transition when that is longer.
export const cutRoomOf = (into: string, seconds: number, scale: number) =>
  Math.ceil(Math.max(16, seconds * scale, into.length * 7.2 + 14) / 2);

// Below this zoom a move is a diamond at its second, not a chip with its name.
export const DOTS_BELOW = 50;
export const DOT_WIDTH = 14;

// The four colours of a move in the timeline: it brings a thing in, changes it, swaps it for
// another, or takes it away.
// A way out reads "fade out" on its chip, so a chip's words alone still tell it apart.
export type MoveKind = "enter" | "change" | "swap" | "leave";
export const moveKindOf = (does: string): MoveKind =>
  does === "swap"
    ? "swap"
    : does === "leave" || does === "dim" || does.endsWith(" out")
      ? "leave"
      : does === "move" || does === "morph" || does === "highlight" || does === "bright"
        ? "change"
        : "enter";

// The kind of a move by what the script says it does, as its chip's words name only the way it
// goes ("dissolve" is a way in and a swap). Without the move, by the chip's words.
export const moveKindIn = (
  scene: SceneData | undefined,
  at: { readonly step: number; readonly index: number; readonly does: string },
): MoveKind => {
  const steps = (scene?.["steps"] ?? []) as ReadonlyArray<{
    readonly moves?: ReadonlyArray<{ readonly do?: unknown }>;
  }>;
  const does = steps[at.step]?.moves?.[at.index]?.do;
  return moveKindOf(typeof does === "string" ? does : at.does);
};

export interface TimedWord {
  readonly word: string;
  // Seconds into the video.
  readonly at: number;
}

// Every word of the video at the second it is spoken, from the clips that play and what Whisper
// heard in them. A clip played faster says its words sooner.
export const spokenOf = (
  program: Pick<Program, "clips"> | undefined,
  lines: ReadonlyArray<Pick<LineState, "words">>,
): ReadonlyArray<TimedWord> =>
  (program?.clips ?? []).flatMap((clip) =>
    clip.kind !== "voice" || clip.line === undefined
      ? []
      : (lines[clip.line]?.words ?? []).map((word) => ({
          word: word.word,
          at: Math.round((clip.start + word.at / (clip.rate || 1)) * 100) / 100,
        })),
  );

// The word a dragged move snaps to: the nearest one within `reach` seconds that it may move to.
export const snapOf = (
  words: ReadonlyArray<TimedWord>,
  at: number,
  bounds: { readonly from: number; readonly until: number; readonly reach: number },
): TimedWord | undefined => {
  let best: TimedWord | undefined;
  for (const word of words) {
    if (word.at < bounds.from || word.at > bounds.until) continue;
    if (Math.abs(word.at - at) > bounds.reach) continue;
    if (best === undefined || Math.abs(word.at - at) < Math.abs(best.at - at)) best = word;
  }
  return best;
};

// The scene a second of the video belongs to.
export const sceneAt = (
  scenes: ReadonlyArray<{ readonly start: number; readonly duration: number }>,
  at: number,
) => {
  const found = scenes.findIndex((scene) => at < scene.start + scene.duration);
  return found < 0 ? scenes.length - 1 : found;
};

// Where a dragged scene lands: before the first scene whose middle is right of `at` seconds, or
// after the last one.
export const dropBefore = (
  scenes: ReadonlyArray<{ readonly start: number; readonly duration: number }>,
  at: number,
) => {
  const before = scenes.findIndex((scene) => at < scene.start + scene.duration / 2);
  return before < 0 ? scenes.length : before;
};

// The second where the pink drop line shows, for a scene that would land before `before`.
export const dropSecond = (
  scenes: ReadonlyArray<{ readonly start: number; readonly duration: number }>,
  before: number,
) => {
  const next = scenes[before];
  const last = scenes.at(-1);
  if (next) return next.start;
  return last ? last.start + last.duration : undefined;
};

// Dropping a scene next to itself changes nothing.
export const movesScene = (from: number, before: number) => before !== from && before !== from + 1;

// The new scroll position that keeps the playhead at `x` pixels in view, or `undefined` while it
// already is. Playing, the view turns a page at a time; a seek puts the playhead a third in.
export const followScroll = (view: {
  readonly x: number;
  readonly scrollLeft: number;
  readonly width: number;
  readonly playing: boolean;
}) =>
  view.x < view.scrollLeft || view.x > view.scrollLeft + view.width - 60
    ? Math.max(0, view.x - (view.playing ? 40 : view.width / 3))
    : undefined;

// What a right-click on the timeline lands on, named as the menu's target key: "scene-2",
// "part-0" or "line-5".
export type TimelineTarget =
  | { readonly kind: "scene"; readonly index: number }
  | { readonly kind: "part"; readonly index: number }
  | { readonly kind: "line"; readonly index: number };

export const targetKey = (target: TimelineTarget) => `${target.kind}-${target.index}`;

export const targetOf = (key: string): TimelineTarget | undefined => {
  const [kind, index] = key.split("-");
  const at = Number(index);
  if (!Number.isInteger(at)) return undefined;
  return kind === "scene" || kind === "part" || kind === "line" ? { kind, index: at } : undefined;
};

export interface TimelineMenuInput {
  // The draft's scenes in order through all parts.
  readonly scenes: ReadonlyArray<SceneData>;
  readonly parts: ReadonlyArray<PartOfTimeline>;
  readonly blocks: ReadonlyArray<PartBlock>;
  readonly lines: ReadonlyArray<LineState>;
  readonly notes: ReadonlyArray<ReadonlyArray<unknown>>;
  readonly busy: boolean;
  readonly agentWorking: boolean;
  readonly auditioning: "" | "ai" | "recorded";
  readonly playingPart: number | undefined;
}

// The menu of a target, or `undefined` when there is nothing to offer: a scene or a part that is
// gone, or a sentence without any voice, which has nothing but its name.
export const timelineMenu = (
  target: TimelineTarget,
  input: TimelineMenuInput,
): Menu | undefined => {
  if (target.kind === "scene") {
    const scene = input.scenes[target.index];
    if (!scene) return undefined;
    return sceneMenu({
      index: target.index,
      scene,
      parts: input.parts,
      notes: input.notes[target.index]?.length ?? 0,
      busy: input.busy,
      agentWorking: input.agentWorking,
      playable: true,
    });
  }
  if (target.kind === "part") {
    const block = input.blocks.find((each) => each.index === target.index);
    if (!block) return undefined;
    return partMenu({
      index: block.index,
      name: block.name,
      scenes: block.scenes,
      parts: input.parts.length,
      playing: input.playingPart === block.index,
      busy: input.busy,
    });
  }
  const line = input.lines[target.index];
  if (!line) return undefined;
  const menu = voiceMenu({ line, auditioning: input.auditioning, busy: input.busy });
  return menu.length < 2 ? undefined : menu;
};
