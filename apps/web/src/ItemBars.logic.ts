// The item bars of the timeline: one bar per thing of a blocks scene or a canvas, from the second
// it comes onto the picture to the second it is gone, and what dragging an end of one does to the
// scene. A thing has no free start or end: each end is a move, or the scene's own start or end, and
// a move stays inside a sentence.
import { LIMITS } from "@sketchcast/core/limits";
import { lengthOf } from "@sketchcast/core/pace";

import { removeMove } from "./BlocksForm.logic.ts";
import { setField, type SceneData } from "./domain/Draft.ts";
import { changesOf, secondOf, signOf, type Change, type Timing } from "./Layers.logic.ts";
import { DRAWN, kindOf, thingAt, thingsOf, type HandMove } from "./Place.logic.ts";

export type Side = "in" | "out";

// One end of a stretch in which a thing is on the picture.
export interface Edge {
  readonly side: Side;
  // Seconds into the video where its transition starts, and how long that takes. An end at the
  // scene's own start or end has no transition.
  readonly at: number;
  readonly length: number;
  // The move that is this end, or none at the scene's own start or end.
  readonly step: number | undefined;
  readonly index: number | undefined;
  // What it does, in words: "zoom", "pop", "swapped in", "from the start", "until the end".
  readonly says: string;
  // Where its handle stands (the start of a way in, the end of a way out), how far it may be
  // dragged, and how long the move it is or would become takes.
  readonly handle: number;
  readonly lo: number;
  readonly hi: number;
  readonly takes: number;
}

export interface Span {
  readonly start: number;
  readonly end: number;
  readonly in: Edge;
  readonly out: Edge;
}

// A move inside a bar that changes the thing but does not bring it in or take it out.
export interface Mark {
  readonly at: number;
  readonly does: string;
}

export interface Bar {
  readonly id: string;
  // `item:<id>` or `block:<id>`, as the picture and the inspector name it.
  readonly place: string;
  readonly kind: string;
  readonly sign: string;
  readonly spans: ReadonlyArray<Span>;
  readonly marks: ReadonlyArray<Mark>;
  readonly picked: boolean;
  // What a screen reader says: "page: on from sentence 1 to the end".
  readonly name: string;
}

interface HandStep {
  readonly say?: string;
  readonly moves?: ReadonlyArray<HandMove>;
}
const stepsOf = (scene: SceneData) => (scene.steps ?? []) as ReadonlyArray<HandStep>;

// A move happens no later than this before the next sentence, as the renderer keeps it.
const TAIL = 0.4;
const EDGES = new Set(["enter", "pop", "leave", "swap"]);

const sceneStart = (timing: Timing) => timing.starts[0] ?? 0;
// The latest second a move of the last sentence may start at.
const lastMoment = (timing: Timing) => Math.max(timing.starts.at(-1) ?? 0, timing.end - TAIL);

const twentieth = (value: number) => Math.round(value * 20) / 20;

// The sentence a second falls in and how far into it, as a move says it: `after` is kept to a
// twentieth of a second and never carries the move past the end of its sentence. A second in the
// last moments of a sentence goes to whichever of its end and the next sentence's start is nearer.
export const momentOf = (timing: Timing, at: number): { step: number; after: number } => {
  let step = 0;
  timing.starts.forEach((start, i) => {
    if (start <= at + 1e-6) step = i;
  });
  const from = timing.starts[step] ?? 0;
  const next = timing.starts[step + 1];
  const until = Math.max(from, (next ?? timing.end) - TAIL);
  if (next !== undefined && at > until && next - at < at - until)
    return { step: step + 1, after: 0 };
  const latest = Math.min(LIMITS.moveAfter, Math.floor((until - from) * 20 + 1e-6) / 20);
  return { step, after: Math.max(0, Math.min(latest, twentieth(at - from))) };
};

const sentenceWords = (timing: Timing, at: number) => {
  const { step, after } = momentOf(timing, at);
  return after > 0 ? `sentence ${step + 1} at ${after.toFixed(2)} s` : `sentence ${step + 1}`;
};

const saysOf = (change: Change) => {
  const { move } = change;
  if (move.do === "pop") return "pop";
  if (move.do === "swap")
    return change.comes ? `swapped in for ${move.on}` : `swapped for ${move.with}`;
  if (move.do === "leave") return move.how ? `${move.how} out` : "leave";
  return move.how ?? "enter";
};

interface Timed {
  readonly change: Change;
  readonly at: number;
}

// The changes of every thing, by id, at the second each happens.
const timelines = (scene: SceneData, timing: Timing) => {
  const things = thingsOf(scene);
  const ids = new Set(things.map((thing) => thing.id));
  return new Map(
    things.map((thing) => [
      thing.id,
      changesOf(scene, thing, ids, timing).map((change): Timed => ({
        change,
        at: secondOf(timing, change),
      })),
    ]),
  );
};

// How far the move at `step`/`index` may go: after the change of each thing it touches before it
// has finished, and finished before the change after it starts.
const boundsOf = (
  all: ReadonlyMap<string, ReadonlyArray<Timed>>,
  timing: Timing,
  ids: ReadonlyArray<string>,
  step: number | undefined,
  index: number | undefined,
  takes: number,
  before: "first" | "last" | undefined,
) => {
  let lo = sceneStart(timing);
  let hi = lastMoment(timing);
  for (const id of ids) {
    const list = all.get(id) ?? [];
    // An end at the scene's start stands before every change, one at its end after them all.
    const at =
      before === "first"
        ? -1
        : before === "last"
          ? list.length
          : list.findIndex((each) => each.change.step === step && each.change.index === index);
    const prev = list[at - 1];
    const next = list[at + 1];
    if (prev !== undefined) lo = Math.max(lo, prev.at + prev.change.length);
    if (next !== undefined) hi = Math.min(hi, next.at - takes);
  }
  return { lo, hi };
};

const edgeOf = (
  all: ReadonlyMap<string, ReadonlyArray<Timed>>,
  timing: Timing,
  id: string,
  side: Side,
  timed: Timed | undefined,
  fresh: number,
  first: boolean,
  last: boolean,
): Edge => {
  if (timed === undefined) {
    // The scene's own start or end: dragging it makes a move there.
    const { lo, hi } = boundsOf(
      all,
      timing,
      [id],
      undefined,
      undefined,
      fresh,
      side === "in" ? "first" : "last",
    );
    const handle = side === "in" ? sceneStart(timing) : timing.end;
    return {
      side,
      at: handle,
      length: 0,
      step: undefined,
      index: undefined,
      says: side === "in" ? "from the start" : "until the end",
      handle,
      lo: side === "in" ? handle : Math.min(handle, lo + fresh),
      hi: side === "in" ? Math.max(handle, hi) : handle,
      takes: fresh,
    };
  }
  const { change, at } = timed;
  const touched =
    change.move.do === "swap" && change.move.with !== undefined
      ? [change.move.on, change.move.with]
      : [id];
  const { lo, hi } = boundsOf(
    all,
    timing,
    touched,
    change.step,
    change.index,
    change.length,
    undefined,
  );
  const swap = change.move.do === "swap";
  // The first way in may go back to the scene's start, the last way out on to its end.
  const [low, high] =
    side === "in"
      ? [first && !swap ? sceneStart(timing) : lo, hi]
      : [lo + change.length, last && !swap ? timing.end : hi + change.length];
  const handle = side === "in" ? at : at + change.length;
  const open = low <= high;
  return {
    side,
    at,
    length: change.length,
    step: change.step,
    index: change.index,
    says: saysOf(change),
    handle,
    lo: open ? Math.min(low, handle) : handle,
    hi: open ? Math.max(high, handle) : handle,
    takes: change.length,
  };
};

// How long a move made by dragging an end at the scene's start or end takes.
const freshLength = (scene: SceneData, id: string, side: Side) => {
  const thing = thingsOf(scene).find((each) => each.id === id);
  const words = thing?.["text"] ?? thing?.["code"];
  return lengthOf(
    { do: side === "in" ? "enter" : "leave" },
    typeof words === "string" ? words.length : 12,
  );
};

const spansOf = (
  scene: SceneData,
  all: ReadonlyMap<string, ReadonlyArray<Timed>>,
  timing: Timing,
  id: string,
): ReadonlyArray<Span> => {
  const list = all.get(id) ?? [];
  const spans: Span[] = [];
  let open: Timed | undefined;
  let on = list[0] === undefined || !list[0].change.comes;
  let first = true;
  const close = (out: Timed | undefined, last: boolean) => {
    const enter = edgeOf(all, timing, id, "in", open, freshLength(scene, id, "in"), first, false);
    const leave = edgeOf(all, timing, id, "out", out, freshLength(scene, id, "out"), false, last);
    spans.push({
      start: enter.at,
      end: Math.max(enter.at, leave.at + leave.length),
      in: enter,
      out: leave,
    });
    first = false;
  };
  list.forEach((timed, i) => {
    if (timed.change.comes) {
      if (!on) open = timed;
      on = true;
      return;
    }
    if (!on) return;
    // A way out is the last when nothing brings the thing back after it.
    close(
      timed,
      list.slice(i + 1).every((each) => !each.change.comes),
    );
    open = undefined;
    on = false;
  });
  if (on) close(undefined, true);
  return spans;
};

const marksOf = (scene: SceneData, timing: Timing, id: string): ReadonlyArray<Mark> =>
  stepsOf(scene).flatMap((step, s) =>
    (step.moves ?? [])
      .filter((move) => move.on === id && !EDGES.has(move.do))
      .map((move) => ({
        at: secondOf(timing, {
          step: s,
          after: timing.offset?.(s, move) ?? Math.max(0, move.after ?? 0),
        }),
        does: move.do,
      })),
  );

const nameOf = (id: string, spans: ReadonlyArray<Span>, timing: Timing) =>
  spans.length === 0
    ? `${id}: never on the picture`
    : `${id}: on ${spans
        .map(
          (span) =>
            `from ${span.in.step === undefined ? "sentence 1" : sentenceWords(timing, span.in.at)} to ${
              span.out.step === undefined ? "the end" : sentenceWords(timing, span.out.at)
            }`,
        )
        .join(", then ")}`;

// One bar per thing, in the order of the script, each with the stretches it is on the picture.
export const barsOf = (
  scene: SceneData,
  timing: Timing,
  picked: string | undefined,
): ReadonlyArray<Bar> => {
  const all = timelines(scene, timing);
  const chosen = thingAt(scene, picked);
  const prefix = scene.type === "canvas" ? "item" : "block";
  return thingsOf(scene).map((thing) => {
    const kind = kindOf(scene, thing.id);
    const spans = spansOf(scene, all, timing, thing.id);
    return {
      id: thing.id,
      place: `${prefix}:${thing.id}`,
      kind,
      sign: signOf(kind),
      spans,
      marks: marksOf(scene, timing, thing.id),
      picked: chosen === thing.id,
      name: nameOf(thing.id, spans, timing),
    };
  });
};

// Pixels within which a dragged end lands on a sentence's start or the scene's edge.
const SNAP = 6;

// Where a dragged handle lands: on a sentence's start when the move would start within a few
// pixels of it, on the scene's edge when the handle is that close to it, and never past its limits.
export const settle = (
  edge: Pick<Edge, "side" | "lo" | "hi" | "takes">,
  timing: Timing,
  scale: number,
  handle: number,
): number => {
  const near = SNAP / Math.max(1, scale);
  const shift = edge.side === "in" ? 0 : edge.takes;
  const edges = [sceneStart(timing), timing.end].find((each) => Math.abs(each - handle) <= near);
  const start = timing.starts.find((each) => Math.abs(each - (handle - shift)) <= near);
  const snapped = edges ?? (start === undefined ? handle : start + shift);
  return Math.min(edge.hi, Math.max(edge.lo, snapped));
};

// What the readout says while an end is dragged: where its move would be.
export const readoutOf = (
  edge: Pick<Edge, "side" | "takes">,
  timing: Timing,
  handle: number,
): string => {
  if (edge.side === "in" && handle <= sceneStart(timing) + 0.001) return "scene start";
  if (edge.side === "out" && handle >= timing.end - 0.001) return "scene end";
  const { step, after } = momentOf(timing, edge.side === "in" ? handle : handle - edge.takes);
  return `S${step + 1} +${after.toFixed(2)} s`;
};

const withMoves = (step: HandStep, moves: ReadonlyArray<HandMove>): HandStep => {
  const { moves: _old, ...rest } = step;
  return moves.length ? { ...rest, moves } : rest;
};

const timedMove = (move: HandMove, after: number): HandMove => {
  const { after: _old, ...rest } = move;
  return after > 0 ? { ...rest, after } : rest;
};

// The move at `from`/`index` taken to the sentence `to`, `after` seconds into it. In its own
// sentence it keeps its place in the list; in another it goes last.
const relocate = (
  scene: SceneData,
  from: number,
  index: number,
  to: number,
  after: number,
): SceneData => {
  const steps = stepsOf(scene);
  const move = steps[from]?.moves?.[index];
  if (move === undefined) return scene;
  const moved = timedMove(move, after);
  return setField(
    scene,
    "steps",
    steps.map((step, s) => {
      const moves = step.moves ?? [];
      if (s === from && s === to)
        return withMoves(
          step,
          moves.map((each, i) => (i === index ? moved : each)),
        );
      if (s === from)
        return withMoves(
          step,
          moves.filter((_, i) => i !== index),
        );
      if (s === to) return withMoves(step, [...moves, moved]);
      return step;
    }),
  );
};

const added = (scene: SceneData, to: number, move: HandMove): SceneData =>
  setField(
    scene,
    "steps",
    stepsOf(scene).map((step, s) =>
      s === to ? withMoves(step, [...(step.moves ?? []), move]) : step,
    ),
  );

// A way in that only shows the thing, which a thing there from the start does not need: an enter
// with no way of its own, or with the way its kind comes in anyway.
const plainEntrance = (scene: SceneData, move: HandMove) => {
  if (move.do !== "enter") return false;
  const drawn = scene.type === "canvas" && DRAWN.includes(kindOf(scene, move.on));
  return move.how === undefined || move.how === (drawn ? "draw" : "rise");
};

/**
 * The scene after an end of a thing's bar was dragged to `handle` seconds into the video: the
 * move that is this end goes to the sentence there, with `after` counted from that sentence's
 * start. A plain way in dragged to the scene's start goes, and so does a way out dragged to its
 * end; an end at the scene's own start or end dragged inside makes an enter or a leave.
 */
export const retimeEdge = (
  scene: SceneData,
  timing: Timing,
  id: string,
  side: Side,
  span: number,
  handle: number,
): SceneData => {
  const found = barsOf(scene, timing, undefined).find((bar) => bar.id === id)?.spans[span];
  if (found === undefined) return scene;
  const edge = side === "in" ? found.in : found.out;
  const to = Math.min(edge.hi, Math.max(edge.lo, handle));
  if (Math.abs(to - edge.handle) < 0.001) return scene;
  const atStart = side === "in" && to <= sceneStart(timing) + 0.001;
  const atEnd = side === "out" && to >= timing.end - 0.001;
  const moment = momentOf(timing, side === "in" ? to : to - edge.takes);
  if (edge.step === undefined || edge.index === undefined) {
    if (atStart || atEnd) return scene;
    const move: HandMove = { on: id, do: side === "in" ? "enter" : "leave" };
    return added(scene, moment.step, timedMove(move, moment.after));
  }
  const move = stepsOf(scene)[edge.step]?.moves?.[edge.index];
  if (move === undefined) return scene;
  if ((atStart && plainEntrance(scene, move)) || (atEnd && move.do === "leave"))
    return removeMove(scene, edge.step, edge.index);
  const place = atStart ? { step: 0, after: 0 } : moment;
  return relocate(scene, edge.step, edge.index, place.step, place.after);
};
