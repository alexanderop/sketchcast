// What the layers list says about each thing of a blocks scene or a canvas: its kind, a few of its
// words, when it is on the picture, whether it is there at the playhead, and the second where it
// can be seen whole. Everything is read from the moves of the scene and the times of the program.
import { offsetsOf } from "./CueTiming.logic.ts";
import { lengthOf } from "@sketchcast/core/pace";

import type { SceneData } from "./domain/Draft.ts";
import {
  kindOf,
  stepStarts,
  takesMoves,
  thingAt,
  thingsOf,
  type HandMove,
  type Thing,
  type Timed,
} from "./Place.logic.ts";

// When the sentences of one scene start, in seconds into the video, and when the scene ends.
export interface Timing {
  readonly offset?: ReturnType<typeof offsetsOf>;
  readonly starts: ReadonlyArray<number>;
  readonly end: number;
}

export const timingOf = (
  program: Timed | null,
  scenes: ReadonlyArray<SceneData>,
  index: number,
): Timing | undefined => {
  const timed = program?.scenes[index];
  if (program === null || timed === undefined) return undefined;
  const offset = offsetsOf(program, scenes, index);
  return {
    ...(offset ? { offset } : {}),
    starts: stepStarts(program, scenes, index),
    end: timed.start + (timed.duration ?? 0),
  };
};

// Where the eye takes the playhead: to a second, nowhere because the thing is already seen, or
// nowhere because it is never seen, with the sentence that says why.
export type Show =
  | { readonly _tag: "Seek"; readonly time: number }
  | { readonly _tag: "Here" }
  | { readonly _tag: "Never"; readonly why: string };

export interface Layer {
  readonly id: string;
  // `item:<id>` or `block:<id>`, as the picture and the inspector name it.
  readonly place: string;
  readonly kind: string;
  readonly sign: string;
  readonly label: string;
  readonly when: string;
  // Undefined while the picture has no times yet.
  readonly visible: boolean | undefined;
  readonly picked: boolean;
  readonly show: Show;
}

const SIGNS: Readonly<Record<string, string>> = {
  rect: "▭",
  ellipse: "◯",
  line: "╱",
  arrow: "→",
  pen: "✎",
  text: "T",
  code: "‹›",
  image: "▣",
  verdict: "✓",
  list: "☰",
  terminal: "$",
  tree: "├",
  chart: "▥",
};

// The sign the layers list and the timeline's item bars show for a kind of thing.
export const signOf = (kind: string): string => SIGNS[kind] ?? "•";

const words = (value: unknown) => (typeof value === "string" ? value : "");
const firstLine = (value: unknown) =>
  words(value)
    .split("\n")
    .find((line) => line.trim()) ?? "";
const fileName = (value: unknown) => words(value).split("/").pop() ?? "";

// The words a thing shows first, cut to what fits on one row.
const labelOf = (thing: Thing, kind: string): string => {
  const rows = (key: string) =>
    Array.isArray(thing[key]) ? firstLine((thing[key] as ReadonlyArray<unknown>)[0]) : "";
  const text =
    kind === "image"
      ? fileName(thing["image"])
      : kind === "list"
        ? rows("items")
        : kind === "terminal" || kind === "tree"
          ? rows("lines")
          : kind === "chart"
            ? (Array.isArray(thing["bars"])
                ? (thing["bars"] as ReadonlyArray<{ label?: unknown }>)
                : []
              )
                .map((bar) => words(bar.label))
                .filter(Boolean)
                .join(", ")
            : firstLine(thing["code"] ?? thing["text"]);
  const cut = text.trim().split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
  return cut.length > 28 ? `${cut.slice(0, 27)}…` : cut;
};

// A moment a thing comes onto the picture or leaves it: the move that does it, at `index` of its
// sentence's moves, and how long its transition takes.
export interface Change {
  readonly step: number;
  readonly index: number;
  readonly after: number;
  readonly length: number;
  readonly comes: boolean;
  readonly says: string;
  readonly move: HandMove;
}

const stepsOf = (scene: SceneData) =>
  (scene.steps ?? []) as ReadonlyArray<{ readonly moves?: ReadonlyArray<HandMove> }>;

export const changesOf = (
  scene: SceneData,
  thing: Thing,
  ids: ReadonlySet<string>,
  timing?: Timing,
) =>
  stepsOf(scene)
    .flatMap((step, s) =>
      (step.moves ?? []).flatMap((move, index): ReadonlyArray<Change> => {
        const at = {
          step: s,
          index,
          move,
          after: timing?.offset?.(s, move) ?? Math.max(0, move.after ?? 0),
        };
        const chars = words(thing["text"] ?? thing["code"]).length;
        const length = lengthOf(move, chars);
        if (move.on === thing.id && (move.do === "enter" || move.do === "pop"))
          return [{ ...at, length, comes: true, says: move.do === "pop" ? "pops in" : "comes in" }];
        if (move.on === thing.id && move.do === "leave")
          return [{ ...at, length, comes: false, says: "leaves" }];
        // A swap with a thing the scene does not have does nothing on the picture.
        if (move.do !== "swap" || move.with === undefined || !ids.has(move.with)) return [];
        if (move.on === thing.id) return [{ ...at, length, comes: false, says: "swapped out" }];
        if (move.with === thing.id) return [{ ...at, length, comes: true, says: "swapped in" }];
        return [];
      }),
    )
    .toSorted((a, b) => a.step - b.step || a.after - b.after);

// The second a move happens, as the timeline places its chip: `after` into its sentence, never
// later than shortly before the next one.
export const secondOf = (
  timing: Timing,
  change: { readonly step: number; readonly after: number },
): number => {
  const from = timing.starts[change.step] ?? timing.starts[0] ?? 0;
  const until = Math.max(from, (timing.starts[change.step + 1] ?? timing.end) - 0.4);
  return Math.min(until, from + change.after);
};

// A moment after a transition has finished, so the thing is seen whole.
const SETTLED = 0.05;
// How long a scene that comes in with a transition takes to stand on its own.
const SCENE_IN = 0.55;

const presence = (
  scene: SceneData,
  changes: ReadonlyArray<Change>,
  timing: Timing,
  time: number,
): { readonly visible: boolean; readonly show: Show } => {
  const start = timing.starts[0] ?? 0;
  const last = Math.max(start, timing.end - SETTLED);
  const inside = time >= start && time < timing.end;
  const first = changes[0];
  let on = first === undefined || !first.comes;
  let visible = inside && on;
  // The stretches in which the thing is seen whole, from the end of its way in to the start of
  // its way out.
  const whole: Array<readonly [number, number]> = [];
  let from: number | undefined = on ? start + (scene["into"] ? SCENE_IN : SETTLED) : undefined;
  for (const change of changes) {
    const at = secondOf(timing, change);
    if (change.comes) {
      // Like the picture, which lets a thing be clicked once it can be made out.
      if (inside && time >= at + change.length / 4) visible = true;
      if (!on) from = at + change.length + SETTLED;
      on = true;
    } else {
      if (inside && time >= at + change.length) visible = false;
      if (on && from !== undefined) whole.push([from, at]);
      from = undefined;
      on = false;
    }
  }
  if (on && from !== undefined) whole.push([from, timing.end]);
  if (visible) return { visible, show: { _tag: "Here" } };
  const stretch = whole.find(([a, b]) => Math.min(a, last) < b);
  return {
    visible,
    show:
      stretch === undefined
        ? { _tag: "Never", why: "It never shows: it goes out as soon as it comes in." }
        : { _tag: "Seek", time: Math.min(stretch[0], last) },
  };
};

const whenOf = (changes: ReadonlyArray<Change>) => {
  const first = changes[0];
  return [
    ...(first === undefined || !first.comes ? ["from the start"] : []),
    ...changes.map((change) => `${change.says}: sentence ${change.step + 1}`),
  ].join(" · ");
};

const NO_TIMES: Show = { _tag: "Never", why: "The picture is not built yet." };

// One row per thing, in the order of the script: on a canvas the first is at the back and the
// last in front, in a blocks scene they are in the order of the layout.
export const layersOf = (
  scene: SceneData,
  timing: Timing | undefined,
  time: number,
  picked: string | undefined,
): ReadonlyArray<Layer> => {
  const things = thingsOf(scene);
  const ids = new Set(things.map((thing) => thing.id));
  const prefix = scene.type === "canvas" ? "item" : "block";
  const chosen = thingAt(scene, picked);
  return things.map((thing) => {
    const kind = kindOf(scene, thing.id);
    const changes = changesOf(scene, thing, ids, timing);
    const now =
      timing === undefined
        ? { visible: undefined, show: NO_TIMES }
        : presence(scene, changes, timing, time);
    return {
      id: thing.id,
      place: `${prefix}:${thing.id}`,
      kind,
      sign: signOf(kind),
      label: labelOf(thing, kind),
      when: whenOf(changes),
      visible: now.visible,
      picked: chosen === thing.id,
      show: now.show,
    };
  });
};

// A list, a terminal or a chart whose rows come by reveal shows none of them before the first.
const REVEALED: ReadonlySet<string> = new Set(["list", "terminal", "chart"]);
// The first row of a sentence waits this long, and is made out this long after it starts.
const FIRST_ROW_WAIT = 0.2;
const ROW_SEEN = 0.6;

const firstRevealOf = (scene: SceneData, id: string, timing: Timing): number | undefined => {
  const step = stepsOf(scene).findIndex((each) =>
    (each.moves ?? []).some((move) => move.on === id && move.do === "reveal"),
  );
  const move = stepsOf(scene)[step]?.moves?.find((each) => each.on === id && each.do === "reveal");
  if (move === undefined) return undefined;
  const wait = !move.cue && move.after === undefined && step === 0 ? FIRST_ROW_WAIT : 0;
  const at =
    secondOf(timing, { step, after: timing.offset?.(step, move) ?? Math.max(0, move.after ?? 0) }) +
    wait +
    ROW_SEEN;
  return Math.min(at, Math.max(timing.starts[0] ?? 0, timing.end - SETTLED));
};

/**
 * Where a scene selected at `time` is better looked at, when nothing on it can be made out yet,
 * such as a terminal before its first row: the first second something can. Undefined when
 * something can already, or never does.
 */
export const firstSeenAt = (
  scene: SceneData,
  timing: Timing | undefined,
  time: number,
): number | undefined => {
  if (timing === undefined || !takesMoves(scene)) return undefined;
  const things = thingsOf(scene);
  const ids = new Set(things.map((thing) => thing.id));
  const seen = things.flatMap((thing) => {
    const now = presence(scene, changesOf(scene, thing, ids, timing), timing, time);
    const shown = now.visible ? time : now.show._tag === "Seek" ? now.show.time : undefined;
    if (shown === undefined) return [];
    const reveal = REVEALED.has(kindOf(scene, thing.id))
      ? firstRevealOf(scene, thing.id, timing)
      : undefined;
    return [reveal === undefined ? shown : Math.max(shown, reveal)];
  });
  if (seen.length === 0 || seen.some((at) => at <= time)) return undefined;
  return Math.min(...seen);
};
