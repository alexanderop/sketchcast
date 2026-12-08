// What working on the picture by hand does to a scene: dragging a block or an item of a canvas,
// drawing a new item, giving something an entrance, and moving a move within its sentence. Each
// is a pure function from the scene to the new scene.
import { CAMERA_DEFAULT, type Camera, type CameraLook } from "@sketchcast/contracts/video";
import { traitsOf } from "@sketchcast/core/blockKinds";
import { LIMITS } from "@sketchcast/core/limits";
import { lengthOf } from "@sketchcast/core/pace";
import { fieldOf, setField, type SceneData } from "./domain/Draft.ts";
import { legsOf, type Sample } from "./Gesture.logic.ts";

type Fields = Readonly<Record<string, unknown>>;

export interface Thing extends Fields {
  readonly id: string;
}
export interface PlaceOf {
  readonly x?: number;
  readonly y?: number;
  // The size and the colour of an item of a canvas.
  readonly w?: number;
  readonly h?: number;
  readonly scale?: number;
  readonly turn?: number;
  readonly opacity?: number;
  readonly color?: string;
}
export interface HandMove {
  readonly on: string;
  readonly do: string;
  readonly how?: string;
  readonly with?: string;
  readonly after?: number;
  readonly for?: number;
  readonly place?: PlaceOf;
}
interface HandStep {
  readonly say: string;
  readonly moves?: ReadonlyArray<HandMove>;
}

// What the picture reports when something was dragged: which thing (`item:<id>` or `block:<id>`),
// and by how much its place, its size and its angle changed, as shares of the picture and degrees.
export interface Drag {
  readonly place: string;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
  readonly turn: number;
}

// A shape drawn on the picture, as shares of it.
export interface Drawn {
  readonly is: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly points?: ReadonlyArray<number>;
}

export const DRAWN: ReadonlyArray<string> = ["rect", "ellipse", "line", "arrow", "pen"];
const ENTRANCES = ["rise", "fade", "slide", "zoom", "wipe", "dissolve", "type", "draw"] as const;

const round = (value: number) => Math.round(value * 1000) / 1000;
// A place moved by hand is kept to a ten-thousandth of the picture, a fifth of a pixel, so a
// nudge of one pixel is not rounded away.
const fine = (value: number) => Math.round(value * 10000) / 10000;
const number = (value: unknown, fallback = 0) => (typeof value === "number" ? value : fallback);
const list = <T>(value: unknown): ReadonlyArray<T> =>
  Array.isArray(value) ? (value as ReadonlyArray<T>) : [];

// A canvas keeps its things in `items`, a blocks scene in `blocks`.
const keyOf = (scene: SceneData) => (scene.type === "canvas" ? "items" : "blocks");
export const thingsOf = (scene: SceneData): ReadonlyArray<Thing> =>
  list<Thing>(fieldOf(scene, keyOf(scene)));
export const kindOf = (scene: SceneData, id: string): string => {
  const thing = thingsOf(scene).find((each) => each.id === id);
  return String((scene.type === "canvas" ? thing?.["is"] : thing?.["block"]) ?? "");
};
const stepsOf = (scene: SceneData) => (scene.steps ?? []) as ReadonlyArray<HandStep>;
export const takesMoves = (scene: SceneData) => scene.type === "canvas" || scene.type === "blocks";

// The id a place names, when it is a thing of this scene.
export const thingAt = (scene: SceneData, place: string | undefined): string | undefined => {
  const [kind, id] = (place ?? "").split(":");
  const own = scene.type === "canvas" ? "item" : scene.type === "blocks" ? "block" : "";
  return kind === own && id && thingsOf(scene).some((each) => each.id === id) ? id : undefined;
};

const withThing = (scene: SceneData, id: string, change: (thing: Thing) => Thing): SceneData =>
  setField(
    scene,
    keyOf(scene),
    thingsOf(scene).map((thing) => (thing.id === id ? change(thing) : thing)),
  );

const withMoves = (step: HandStep, moves: ReadonlyArray<HandMove>): HandStep => {
  const { moves: _old, ...rest } = step;
  return moves.length ? { ...rest, moves } : rest;
};
const withStep = (scene: SceneData, at: number, change: (step: HandStep) => HandStep) =>
  setField(
    scene,
    "steps",
    stepsOf(scene).map((step, i) => (i === at ? change(step) : step)),
  );

const afterOf = (move: HandMove) => move.after ?? 0;
const goesTo = (id: string) => (move: HandMove) => move.on === id && move.do === "move";

// The moves of one thing in a sentence in the order they happen, each in a slot one of them had,
// so the moves of the other things keep their places in the list.
const inOrder = (moves: ReadonlyArray<HandMove>, id: string): ReadonlyArray<HandMove> => {
  const slots = moves.flatMap((move, i) => (goesTo(id)(move) ? [i] : []));
  const sorted = slots.map((i) => moves[i]!).toSorted((a, b) => afterOf(a) - afterOf(b));
  return moves.map((move, i) => (slots.includes(i) ? sorted[slots.indexOf(i)]! : move));
};

// A drag this close in seconds to where a move of the same thing in its sentence arrives, or one
// while that move is on its way, changes that move. Elsewhere it adds another one: a thing may go
// to several places while one sentence is spoken.
export const NEAR_MOVE = 0.3;

// Whether a drag while moves are recorded becomes a move. In the first sentence, what stands at
// its start is the thing's own place, so a drag there still changes that place.
export const recordsMove = (step: number, into: number) => step > 0 || into >= NEAR_MOVE;

// Where a thing stands once the sentences up to `step` have been spoken, or `into` seconds into
// that one: after every move that has started by then. A move still on its way counts as arrived.
// A block starts at its nudge, an item of a canvas at its own place.
export const placeAt = (
  scene: SceneData,
  id: string,
  step: number,
  into = Number.POSITIVE_INFINITY,
): Required<PlaceOf> => {
  const thing = thingsOf(scene).find((each) => each.id === id);
  const nudge = (thing?.["nudge"] ?? {}) as PlaceOf;
  const start: Required<PlaceOf> =
    scene.type === "canvas"
      ? {
          x: number(thing?.["x"]),
          y: number(thing?.["y"]),
          w: number(thing?.["w"]),
          h: number(thing?.["h"]),
          scale: 1,
          turn: number(thing?.["turn"]),
          opacity: 1,
          color: typeof thing?.["color"] === "string" ? thing["color"] : "ink",
        }
      : {
          x: number(nudge.x),
          y: number(nudge.y),
          w: 0,
          h: 0,
          scale: 1,
          turn: 0,
          opacity: 1,
          color: "ink",
        };
  const places = stepsOf(scene)
    .slice(0, step + 1)
    .flatMap((each, s) =>
      (each.moves ?? [])
        .filter(goesTo(id))
        .filter((move) => s < step || afterOf(move) <= into + 0.001)
        .toSorted((a, b) => afterOf(a) - afterOf(b)),
    )
    .map((move) => move.place ?? {});
  return Object.assign({}, start, ...places);
};

// The move of a thing in a sentence that a drag `into` seconds into it changes: one on its way
// then, or the one that arrives nearest, within `NEAR_MOVE` of it. -1 when there is none.
const nearMove = (moves: ReadonlyArray<HandMove>, id: string, into: number) => {
  let found = -1;
  let best = Number.POSITIVE_INFINITY;
  moves.forEach((move, i) => {
    const [from, until] = [afterOf(move), afterOf(move) + lengthOf(move)];
    const gap = Math.abs(until - into);
    const near = (into >= from - 0.001 && into <= until + 0.001) || gap <= NEAR_MOVE + 0.001;
    if (goesTo(id)(move) && near && gap < best) [found, best] = [i, gap];
  });
  return found;
};

// When a move recorded `into` seconds into its sentence starts, and how long it takes, so that the
// thing has arrived where it was dropped by then. Too early in the sentence for the usual length,
// it starts with the sentence and goes faster, as long as a transition may be that short.
const arrivingBy = (into: number): Pick<HandMove, "after" | "for"> => {
  const usual = lengthOf({ do: "move" });
  // Kept to a twentieth of a second, and rounded down, so it never arrives after the playhead.
  const after = Math.floor(Math.max(0, into - usual) * 20 + 1e-6) / 20;
  if (into >= usual) return after > 0 ? { after } : {};
  const quick = Math.floor(into * 20 + 1e-6) / 20;
  return quick >= LIMITS.moveFor[0]! ? { for: quick } : {};
};

// A change while keys are recorded: the thing goes there in the sentence under the playhead, as a
// `move` of the step. Near a move of the thing it changes that move, elsewhere it adds one that
// arrives at the playhead. `undefined` when the change is to the thing itself instead.
const keyed = (
  scene: SceneData,
  id: string,
  step: number,
  into: number,
  change: (now: Required<PlaceOf>) => PlaceOf,
): SceneData | undefined => {
  const moves = stepsOf(scene)[step]?.moves ?? [];
  const fresh = arrivingBy(into);
  // A quick move may arrive long before a new one would start at its very moment: that is the
  // same moment, so the change goes into it.
  const near = nearMove(moves, id, into);
  const index =
    near >= 0
      ? near
      : moves.findIndex((move) => goesTo(id)(move) && afterOf(move) === (fresh.after ?? 0));
  if (index < 0 && !recordsMove(step, into)) return undefined;
  // A sentence moves one thing only so many times: one more is refused, and the picture undoes it.
  if (index < 0 && moves.filter(goesTo(id)).length >= LIMITS.movesPerSentence) return scene;
  // Near a move, the change starts from that move's own place, so a push of one pixel just
  // before it moves it by a pixel and does not put it back where the thing stood before it.
  const now = placeAt(scene, id, step, index < 0 ? into : Math.max(into, afterOf(moves[index]!)));
  const changed = change(now);
  // What is already so at the playhead is not a move.
  const same = Object.entries(changed).every(([key, value]) => now[key as keyof PlaceOf] === value);
  if (!Object.keys(changed).length || (index < 0 && same)) return scene;
  const place: PlaceOf = { ...moves[index]?.place, ...changed };
  return withStep(scene, step, (each) =>
    withMoves(
      each,
      index < 0
        ? inOrder([...moves, { on: id, do: "move", ...fresh, place }], id)
        : moves.map((move, i) => (i === index ? { ...move, place } : move)),
    ),
  );
};

// What a drag changes at the playhead: where the thing stands, its angle, and the size of an item
// of a canvas when a corner or an end was pulled. A corner that moves pushes the item along too.
const dragged =
  (scene: SceneData, id: string, drag: Drag) =>
  (now: Required<PlaceOf>): PlaceOf => {
    const between = ["line", "arrow"].includes(kindOf(scene, id));
    const size = (value: number) => (between ? fine(value) : fine(Math.max(0.01, value)));
    const sized = scene.type === "canvas" && (drag.dw !== 0 || drag.dh !== 0);
    return {
      ...(drag.dx === 0 && drag.dy === 0
        ? {}
        : { x: fine(now.x + drag.dx), y: fine(now.y + drag.dy) }),
      ...(sized ? { w: size(now.w + drag.dw), h: size(now.h + drag.dh) } : {}),
      ...(drag.turn === 0 ? {} : { turn: Math.round(now.turn + drag.turn) }),
    };
  };

// Items of a canvas given a colour while keys are recorded: each turns to it in the sentence under
// the playhead, as a `move`, from the colour it has then. Code and pictures have no colour.
export const recordColor = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  color: string,
  step: number,
  into: number,
): SceneData =>
  scene.type !== "canvas"
    ? scene
    : ids
        .filter((id) => !["code", "image"].includes(kindOf(scene, id)))
        .reduce((each, id) => keyed(each, id, step, into, () => ({ color })) ?? each, scene);

// The scene after a drag on the picture. With `keying` on, the drag becomes a move of the
// sentence under the playhead, `into` seconds into it; otherwise it changes where the thing is.
export const applyDrag = (
  scene: SceneData,
  drag: Drag,
  step: number,
  keying: boolean,
  into = 0,
): SceneData => {
  const id = thingAt(scene, drag.place);
  if (id === undefined) return scene;
  const recorded = keying ? keyed(scene, id, step, into, dragged(scene, id, drag)) : undefined;
  if (recorded !== undefined) return recorded;
  if (scene.type === "blocks") {
    if (drag.dx === 0 && drag.dy === 0) return scene;
    return withThing(scene, id, (block) => {
      const nudge = (block["nudge"] ?? {}) as PlaceOf;
      const next = { x: fine(number(nudge.x) + drag.dx), y: fine(number(nudge.y) + drag.dy) };
      const { nudge: _old, ...rest } = block;
      return next.x === 0 && next.y === 0 ? (rest as Thing) : { ...rest, nudge: next };
    });
  }
  return withThing(scene, id, (item) => {
    const between = item["is"] === "line" || item["is"] === "arrow";
    const size = (value: number) => (between ? fine(value) : fine(Math.max(0.01, value)));
    // An angle is rounded only when the drag turned the item: a move keeps -3.3 as it is.
    const turn =
      drag.turn === 0 ? number(item["turn"]) : Math.round(number(item["turn"]) + drag.turn);
    const { turn: _old, ...rest } = item;
    return {
      ...rest,
      x: fine(number(item["x"]) + drag.dx),
      y: fine(number(item["y"]) + drag.dy),
      w: size(number(item["w"]) + drag.dw),
      h: size(number(item["h"]) + drag.dh),
      ...(turn % 360 === 0 ? {} : { turn }),
    };
  });
};

// The camera dragged on the picture: its middle moves with the pointer, and a corner pulled out
// or in makes it large or small. `base` is how the video shows the camera when the scene does
// not say. The scene keeps its own place from then on.
export const applyCameraDrag = (
  scene: SceneData,
  base: CameraLook | "off" | undefined,
  drag: Drag,
): SceneData => {
  const own = scene["camera"];
  const look: Required<CameraLook> = {
    ...CAMERA_DEFAULT,
    ...(typeof base === "object" ? base : {}),
    ...(typeof own === "object" && own !== null ? (own as CameraLook) : {}),
  };
  const grown = drag.dw + drag.dh;
  const size =
    look.size === "full" || Math.abs(grown) < 0.04 ? look.size : grown > 0 ? "large" : "small";
  const clamp = (value: number) => fine(Math.min(1, Math.max(0, value)));
  const next: CameraLook = {
    ...look,
    size,
    x: clamp(look.x + drag.dx + drag.dw / 2),
    y: clamp(look.y + drag.dy + drag.dh / 2),
  };
  return { ...scene, camera: next };
};

// The same drag on several things at once, as one change of the scene.
export const applyDrags = (
  scene: SceneData,
  places: ReadonlyArray<string>,
  drag: Drag,
  step: number,
  keying: boolean,
  into = 0,
): SceneData =>
  places.reduce((each, place) => applyDrag(each, { ...drag, place }, step, keying, into), scene);

// A second of a recorded leg, kept to a twentieth.
const twentieth = (seconds: number) => Math.round(seconds * 20) / 20;

// A drag recorded `into` seconds into sentence `step`: one `move` per leg of the hand's route, as
// many as the sentence has room for. Moves of the thing that started during the drag give way.
// One leg near a move of the thing, or a drag too short to be a move, changes that move instead.
const recordRoute = (
  scene: SceneData,
  id: string,
  path: ReadonlyArray<Sample>,
  step: number,
  into: number,
  drag: Drag,
): SceneData => {
  const moves = stepsOf(scene)[step]?.moves ?? [];
  const last = path.reduce((most, each) => Math.max(most, each.t), 0);
  const during = (move: HandMove) =>
    goesTo(id)(move) && afterOf(move) >= into - 0.001 && afterOf(move) <= into + last + 0.001;
  const kept = moves.filter((move) => !during(move));
  const room = LIMITS.movesPerSentence - kept.filter(goesTo(id)).length;
  const legs = legsOf(path, room);
  const straight = legs.length === 1 && nearMove(moves, id, into) >= 0;
  if (legs.length === 0 || straight || last < LIMITS.moveFor[0]!) {
    return applyDrag(scene, drag, step, true, into);
  }
  const cleared = withStep(scene, step, (each) => withMoves(each, kept));
  const from = placeAt(cleared, id, step, into);
  const route = legs.map((leg): HandMove => {
    const after = Math.min(LIMITS.moveAfter, twentieth(into + leg.start));
    const length = Math.max(LIMITS.moveFor[0]!, twentieth(into + leg.end - after));
    return {
      on: id,
      do: "move",
      ...(after > 0 ? { after } : {}),
      for: Math.min(LIMITS.moveFor[1]!, length),
      place: { x: fine(from.x + leg.dx), y: fine(from.y + leg.dy) },
    };
  });
  return withStep(cleared, step, (each) => withMoves(each, inOrder([...kept, ...route], id)));
};

// A drag recorded while moves are, with the route the pointer took: every thing moved together
// follows it. Without a route, or where a drag does not become a move, it is a drag as before.
export const applyRoute = (
  scene: SceneData,
  places: ReadonlyArray<string>,
  drag: Drag,
  path: ReadonlyArray<Sample>,
  step: number,
  into: number,
): SceneData => {
  if (path.length < 2 || !recordsMove(step, into) || drag.dw !== 0 || drag.dh !== 0 || drag.turn)
    return applyDrags(scene, places, drag, step, true, into);
  return places.reduce((each, place) => {
    const id = thingAt(each, place);
    return id === undefined ? each : recordRoute(each, id, path, step, into, { ...drag, place });
  }, scene);
};

// What is selected on the picture, as places: the one the editor picked first, then the others
// that are still things of this scene. Nothing is selected while nothing is picked.
export const selectedPlaces = (
  scene: SceneData,
  picked: string | undefined,
  others: ReadonlyArray<string>,
): ReadonlyArray<string> => {
  if (thingAt(scene, picked) === undefined) return [];
  const rest = others.filter((place) => place !== picked && thingAt(scene, place) !== undefined);
  return [picked!, ...new Set(rest)];
};

// A selection with a thing added, or taken out when it was in it.
export const toggled = (selection: ReadonlyArray<string>, place: string): ReadonlyArray<string> =>
  selection.includes(place) ? selection.filter((each) => each !== place) : [...selection, place];

// The items of a canvas that the places name, in the order of the canvas.
export const itemsAt = (scene: SceneData, places: ReadonlyArray<string>): ReadonlyArray<Thing> => {
  if (scene.type !== "canvas") return [];
  const ids = new Set(places.map((place) => thingAt(scene, place)));
  return thingsOf(scene).filter((item) => ids.has(item.id));
};

const freeId = (scene: SceneData, kind: string) => {
  const taken = new Set(thingsOf(scene).map((each) => each.id));
  let n = 1;
  let id = kind;
  while (taken.has(id)) id = `${kind}${++n}`;
  return id;
};

// The left, top, right and bottom of an item, as shares of the picture.
const edgesOf = (item: Thing) => {
  const [x, y, w, h] = [number(item["x"]), number(item["y"]), number(item["w"]), number(item["h"])];
  return [Math.min(x, x + w), Math.min(y, y + h), Math.max(x, x + w), Math.max(y, y + h)] as const;
};

// Whether an item reaches past the edge of the picture.
const leaves = (item: Thing) => {
  const [x0, y0, x1, y1] = edgesOf(item);
  return x0 < 0 || y0 < 0 || x1 > 1.0001 || y1 > 1.0001;
};

// An item pushed back inside the picture, as far as it fits in it.
const inside = (item: Thing): Thing => {
  const [x0, y0, x1, y1] = edgesOf(item);
  const back = (low: number, high: number) =>
    low < 0 ? -low : high > 1 ? Math.max(-low, 1 - high) : 0;
  return {
    ...item,
    x: fine(number(item["x"]) + back(x0, x1)),
    y: fine(number(item["y"]) + back(y0, y1)),
  };
};

// What a new item of each kind starts with, beyond its place.
const STARTS: Readonly<Record<string, Fields>> = {
  text: { text: "Text" },
  code: { text: "const count = ref(0)", lang: "ts" },
  image: { image: "" },
  pen: { points: [0, 0.5, 0.5, 0, 1, 0.5] },
};
// A click without a drag still makes something large enough to see and grab.
const SMALLEST: Readonly<Record<string, readonly [number, number]>> = {
  text: [0.2, 0.07],
  code: [0.4, 0.08],
  image: [0.3, 0.3],
};

// A canvas with one more item, and the id it got. Drawn while a later sentence is on, the item
// enters in that sentence, `after` seconds into it.
export const addItem = (
  scene: SceneData,
  drawn: Drawn,
  step = 0,
  after = 0,
): { readonly scene: SceneData; readonly id: string } | undefined => {
  if (scene.type !== "canvas") return undefined;
  const between = drawn.is === "line" || drawn.is === "arrow";
  const [minW, minH] = SMALLEST[drawn.is] ?? [0.16, 0.16];
  const tiny = between
    ? Math.hypot(drawn.w, drawn.h) < 0.02
    : Math.abs(drawn.w) < 0.02 || Math.abs(drawn.h) < 0.02;
  const fixed = drawn.is === "text" || drawn.is === "code";
  const id = freeId(scene, drawn.is);
  const item: Thing = {
    id,
    is: drawn.is,
    x: round(drawn.x),
    y: round(drawn.y),
    w: round(tiny ? (between ? 0.2 : minW) : drawn.w),
    // A text is one line tall however far the pointer went.
    h: round(
      tiny ? (between ? 0 : minH) : fixed ? Math.max(minH, Math.min(drawn.h, 0.2)) : drawn.h,
    ),
    ...STARTS[drawn.is],
    ...(drawn.points ? { points: drawn.points.map(round) } : {}),
  };
  // A click near an edge still puts the whole item on the picture.
  const placed = between ? item : inside(item);
  const added = setField(scene, "items", [...thingsOf(scene), placed]);
  if (step <= 0) return { scene: added, id };
  const enter: HandMove = { on: id, do: "enter", ...(after > 0.05 ? { after: round(after) } : {}) };
  return {
    scene: withStep(added, step, (each) => withMoves(each, [...(each.moves ?? []), enter])),
    id,
  };
};

// How far a pasted or duplicated item lands from the one it copies, as a share of the picture:
// far enough to be told apart from it at a glance.
export const PASTE_OFFSET = 0.04;

// The move that brings the copy of an item in at the moment the item comes in: its own enter or
// pop, or, for an item a swap brings in, an entrance that looks most like that swap.
const entranceFor = (
  scene: SceneData,
  id: string,
  copy: string,
): { readonly step: number; readonly move: HandMove } | undefined => {
  for (const [step, each] of stepsOf(scene).entries()) {
    for (const move of each.moves ?? []) {
      if (move.on === id && (move.do === "enter" || move.do === "pop"))
        return { step, move: { ...move, on: copy } };
      if (move.do === "swap" && move.with === id)
        return {
          step,
          move: {
            on: copy,
            do: "enter",
            how: (move.how ?? "dissolve") === "dissolve" ? "dissolve" : "fade",
            ...(move.after === undefined ? {} : { after: move.after }),
          },
        };
    }
  }
  return undefined;
};

/**
 * A canvas with copies of items added under fresh ids, offset and kept inside the picture. A copy
 * is there from the start, or, given `from` (the scene they were copied in), comes in when its
 * item does. Other moves are not copied. Only what fits on the canvas is pasted, or nothing.
 */
export const pasteItems = (
  scene: SceneData,
  items: ReadonlyArray<Readonly<Record<string, unknown>>>,
  offset = PASTE_OFFSET,
  from?: SceneData,
): { readonly scene: SceneData; readonly ids: ReadonlyArray<string> } | undefined => {
  if (scene.type !== "canvas") return undefined;
  const fitting = items.slice(0, Math.max(0, LIMITS.canvasItems - thingsOf(scene).length));
  if (!fitting.length) return undefined;
  const moved = (dx: number, dy: number) =>
    fitting.map((item): Thing => ({
      ...item,
      id: String(item["id"] ?? ""),
      x: fine(number(item["x"]) + dx),
      y: fine(number(item["y"]) + dy),
    }));
  // Copies that would leave the picture land on the other side of the ones they copy, and what
  // still does not fit is pushed back inside.
  const away = (dx: number, dy: number) => moved(dx, dy).some(leaves);
  const dx = away(offset, 0) && !away(-offset, 0) ? -offset : offset;
  const dy = away(0, offset) && !away(0, -offset) ? -offset : offset;
  return moved(dx, dy)
    .map(inside)
    .reduce<{ scene: SceneData; ids: ReadonlyArray<string> }>(
      (done, item) => {
        const id = freeId(done.scene, item.id.replace(/\d+$/, "") || String(item["is"] ?? "item"));
        const added = setField(done.scene, "items", [...thingsOf(done.scene), { ...item, id }]);
        const entrance = from && entranceFor(from, item.id, id);
        return {
          scene: entrance
            ? withStep(added, entrance.step, (each) =>
                withMoves(each, [...(each.moves ?? []), entrance.move]),
              )
            : added,
          ids: [...done.ids, id],
        };
      },
      { scene, ids: [] },
    );
};

export type Order = "forward" | "backward" | "front" | "back";

/**
 * A canvas with some items brought forward or sent backward. Later items are drawn over earlier
 * ones, so the order of `items` is what lies on top. Several items keep their order among
 * themselves: one step passes the next item that is not among them, and to the front or the back
 * moves them all there together. An order that changes nothing returns the same scene.
 */
export const reorderItems = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  order: Order,
): SceneData => {
  if (scene.type !== "canvas") return scene;
  const items = thingsOf(scene);
  const picked = new Set(ids);
  const moved = items.filter((item) => picked.has(item.id));
  const rest = items.filter((item) => !picked.has(item.id));
  let next: Array<Thing>;
  if (order === "front") next = [...rest, ...moved];
  else if (order === "back") next = [...moved, ...rest];
  else {
    next = [...items];
    // Walked from the side the items go to, so each one passes a single neighbour.
    const swap = (low: number) => ([next[low], next[low + 1]] = [next[low + 1]!, next[low]!]);
    if (order === "forward") {
      for (let i = next.length - 2; i >= 0; i--)
        if (picked.has(next[i]!.id) && !picked.has(next[i + 1]!.id)) swap(i);
    } else {
      for (let i = 1; i < next.length; i++)
        if (picked.has(next[i]!.id) && !picked.has(next[i - 1]!.id)) swap(i - 1);
    }
  }
  return next.every((item, i) => item === items[i]) ? scene : setField(scene, "items", next);
};

export type Align = "left" | "center" | "right" | "top" | "middle" | "bottom";

// The box around items, as shares of the picture: lines and arrows by the box their ends span,
// turned items by their box before the turn.
const boundsOf = (items: ReadonlyArray<Thing>) => {
  const edges = items.map(edgesOf);
  return [
    Math.min(...edges.map((each) => each[0])),
    Math.min(...edges.map((each) => each[1])),
    Math.max(...edges.map((each) => each[2])),
    Math.max(...edges.map((each) => each[3])),
  ] as const;
};

// An item pushed by `dx` and `dy` shares of the picture.
const pushed = (item: Thing, dx: number, dy: number): Thing => ({
  ...item,
  x: fine(number(item["x"]) + dx),
  y: fine(number(item["y"]) + dy),
});

const withItemsPushed = (
  scene: SceneData,
  push: ReadonlyMap<string, readonly [number, number]>,
) => {
  const items = thingsOf(scene);
  const next = items.map((item) => {
    const [dx, dy] = push.get(item.id) ?? [0, 0];
    const moved = pushed(item, dx, dy);
    return moved["x"] === item["x"] && moved["y"] === item["y"] ? item : moved;
  });
  return next.every((item, i) => item === items[i]) ? scene : setField(scene, "items", next);
};

/**
 * A canvas with items lined up along one edge or their middle. One item lines up with the
 * picture, several with the box around them all. Only where an item stands changes, so it is one
 * change of the scene. Nothing to line up returns the same scene.
 */
export const alignItems = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  align: Align,
): SceneData => {
  if (scene.type !== "canvas") return scene;
  const items = itemsAt(
    scene,
    ids.map((id) => `item:${id}`),
  );
  if (items.length === 0) return scene;
  const [left, top, right, bottom] = items.length === 1 ? [0, 0, 1, 1] : boundsOf(items);
  const push = new Map(
    items.map((item) => {
      const [x0, y0, x1, y1] = edgesOf(item);
      const by: readonly [number, number] =
        align === "left"
          ? [left - x0, 0]
          : align === "center"
            ? [(left + right) / 2 - (x0 + x1) / 2, 0]
            : align === "right"
              ? [right - x1, 0]
              : align === "top"
                ? [0, top - y0]
                : align === "middle"
                  ? [0, (top + bottom) / 2 - (y0 + y1) / 2]
                  : [0, bottom - y1];
      return [item.id, by] as const;
    }),
  );
  return withItemsPushed(scene, push);
};

/**
 * A canvas with three or more items spread out evenly: the first and the last in the direction
 * stay, and the ones between them move so the gaps between their boxes are all the same.
 */
export const distributeItems = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  axis: "x" | "y",
): SceneData => {
  const items = itemsAt(
    scene,
    ids.map((id) => `item:${id}`),
  );
  if (items.length < 3) return scene;
  const [low, high] = axis === "x" ? ([0, 2] as const) : ([1, 3] as const);
  const sorted = items
    .map((item) => ({ item, edges: edgesOf(item) }))
    .toSorted((a, b) => a.edges[low] + a.edges[high] - (b.edges[low] + b.edges[high]));
  const sizes = sorted.map(({ edges }) => edges[high] - edges[low]);
  const start = sorted[0]!.edges[low];
  const span = sorted.at(-1)!.edges[high] - start;
  const gap = (span - sizes.reduce((sum, size) => sum + size, 0)) / (sorted.length - 1);
  let at = start;
  const push = new Map(
    sorted.map(({ item, edges }, i) => {
      const by = at - edges[low];
      at += sizes[i]! + gap;
      return [item.id, axis === "x" ? ([by, 0] as const) : ([0, by] as const)] as const;
    }),
  );
  return withItemsPushed(scene, push);
};

// A thing taken away, with the moves that pointed at it. The last one stays.
export const removeThing = (scene: SceneData, id: string): SceneData => {
  const things = thingsOf(scene);
  if (things.length <= 1 || !things.some((each) => each.id === id)) return scene;
  return setField(
    setField(
      scene,
      keyOf(scene),
      things.filter((each) => each.id !== id),
    ),
    "steps",
    stepsOf(scene).map((step) =>
      withMoves(
        step,
        (step.moves ?? []).filter((move) => move.on !== id),
      ),
    ),
  );
};

// Several things taken away at once. The last one of the scene still stays.
export const removeThings = (scene: SceneData, ids: ReadonlyArray<string>): SceneData =>
  ids.reduce(removeThing, scene);

// The entrances a thing can take: only a shape of a canvas is drawn, only words are typed.
export const entrancesFor = (scene: SceneData, id: string): ReadonlyArray<string> => {
  const kind = kindOf(scene, id);
  const typed =
    scene.type === "canvas" ? kind === "text" || kind === "code" : traitsOf(kind)?.typed === true;
  return ENTRANCES.filter(
    (how) =>
      (how !== "draw" || (scene.type === "canvas" && DRAWN.includes(kind))) &&
      (how !== "type" || typed),
  );
};

// Gives a thing an entrance: `how` is one of the entrances, or "pop". A thing that already comes
// in keeps its sentence and changes its way in; one that was there from the start now enters in
// the sentence at `step`.
export const applyEntrance = (
  scene: SceneData,
  place: string,
  how: string,
  step: number,
): SceneData => {
  const id = thingAt(scene, place);
  if (id === undefined) return scene;
  if (how !== "pop" && !entrancesFor(scene, id).includes(how)) return scene;
  const fresh = (move: HandMove): HandMove => {
    const { how: _how, place: _place, ...rest } = move;
    return how === "pop" ? { ...rest, do: "pop" } : { ...rest, do: "enter", how };
  };
  const steps = stepsOf(scene);
  const comesIn = (move: HandMove) => move.on === id && (move.do === "enter" || move.do === "pop");
  if (steps.some((each) => (each.moves ?? []).some(comesIn)))
    return setField(
      scene,
      "steps",
      steps.map((each) =>
        withMoves(
          each,
          (each.moves ?? []).map((move) => (comesIn(move) ? fresh(move) : move)),
        ),
      ),
    );
  const at = Math.min(Math.max(0, step), steps.length - 1);
  return withStep(scene, at, (each) =>
    withMoves(each, [...(each.moves ?? []), fresh({ on: id, do: "enter" })]),
  );
};

// How a thing comes in, when a move says so.
export const entranceOf = (scene: SceneData, id: string): string | undefined => {
  const move = stepsOf(scene)
    .flatMap((each) => each.moves ?? [])
    .find((each) => each.on === id && (each.do === "enter" || each.do === "pop"));
  if (move === undefined) return undefined;
  if (move.do === "pop") return "pop";
  return (
    move.how ?? (scene.type === "canvas" && DRAWN.includes(kindOf(scene, id)) ? "draw" : "rise")
  );
};

/**
 * When a thing comes onto the picture: the sentence and the second into it of its enter or pop,
 * or of the swap that brings it in, and how long that takes. Nothing when it is there from the
 * start.
 */
export const entranceAt = (
  scene: SceneData,
  id: string,
): { readonly step: number; readonly after: number; readonly length: number } | undefined => {
  const comesIn = (move: HandMove) =>
    (move.on === id && (move.do === "enter" || move.do === "pop")) ||
    (move.do === "swap" && move.with === id);
  for (const [step, each] of stepsOf(scene).entries()) {
    const move = (each.moves ?? []).find(comesIn);
    if (move !== undefined) return { step, after: afterOf(move), length: lengthOf(move) };
  }
  return undefined;
};

// Gives a thing a way out, or another one when it already leaves. The way it already has takes
// the leave away again, so a chip switches it on and off.
export const applyExit = (
  scene: SceneData,
  place: string,
  how: string,
  step: number,
): SceneData => {
  const id = thingAt(scene, place);
  if (id === undefined || !entrancesFor(scene, id).includes(how)) return scene;
  const steps = stepsOf(scene);
  const leaves = (move: HandMove) => move.on === id && move.do === "leave";
  if (!steps.some((each) => (each.moves ?? []).some(leaves))) {
    // A thing never leaves before it has come in: in the sentence it comes in, it leaves once
    // it has arrived.
    const entrance = entranceAt(scene, id);
    const asked = Math.min(Math.max(0, step), steps.length - 1);
    const at = entrance === undefined ? asked : Math.max(asked, entrance.step);
    const after =
      entrance !== undefined && at === entrance.step
        ? Math.ceil((entrance.after + entrance.length) * 20 - 1e-6) / 20
        : 0;
    return withStep(scene, at, (each) =>
      withMoves(each, [
        ...(each.moves ?? []),
        { on: id, do: "leave", how, ...(after > 0 ? { after } : {}) },
      ]),
    );
  }
  const same = exitOf(scene, id) === how;
  return setField(
    scene,
    "steps",
    steps.map((each) =>
      withMoves(
        each,
        (each.moves ?? []).flatMap((move) => {
          if (!leaves(move)) return [move];
          const { how: _how, ...rest } = move;
          return same ? [] : [{ ...rest, how }];
        }),
      ),
    ),
  );
};

// How a thing goes out, when a move says so. A leave that names no way rises out.
export const exitOf = (scene: SceneData, id: string): string | undefined => {
  const move = stepsOf(scene)
    .flatMap((each) => each.moves ?? [])
    .find((each) => each.on === id && each.do === "leave");
  return move && (move.how ?? "rise");
};

// The item a thing gives way to: the one it is already swapped with, or the item after it, or the
// one before it when it is the last.
export const partnerOf = (scene: SceneData, id: string): string | undefined => {
  const move = stepsOf(scene)
    .flatMap((each) => each.moves ?? [])
    .find((each) => each.on === id && each.do === "swap");
  if (typeof move?.with === "string") return move.with;
  const others = thingsOf(scene).map((each) => each.id);
  const at = others.indexOf(id);
  return at < 0 ? undefined : (others[at + 1] ?? others[at - 1]);
};

// Whether a shift can turn one item into the other: it moves words, so both are texts or both
// are code.
export const shiftsInto = (scene: SceneData, id: string, partner: string | undefined): boolean => {
  const kind = kindOf(scene, id);
  return (
    partner !== undefined && (kind === "text" || kind === "code") && kindOf(scene, partner) === kind
  );
};

// Lets a thing give way to another one in a single transition. The other one is the one it is
// already swapped with, or the item after it. The swap it already has is taken away again.
export const applySwap = (
  scene: SceneData,
  place: string,
  how: string,
  step: number,
): SceneData => {
  const id = thingAt(scene, place);
  const others = thingsOf(scene).map((each) => each.id);
  if (scene.type !== "canvas" || id === undefined || others.length < 2) return scene;
  const steps = stepsOf(scene);
  const swaps = (move: HandMove) => move.on === id && move.do === "swap";
  const partner = partnerOf(scene, id)!;
  if (how === "shift" && !shiftsInto(scene, id, partner)) return scene;
  if (!steps.some((each) => (each.moves ?? []).some(swaps))) {
    const into = Math.min(Math.max(0, step), steps.length - 1);
    return withStep(scene, into, (each) =>
      withMoves(each, [...(each.moves ?? []), { on: id, do: "swap", with: partner, how }]),
    );
  }
  const same = swapOf(scene, id) === how;
  return setField(
    scene,
    "steps",
    steps.map((each) =>
      withMoves(
        each,
        (each.moves ?? []).flatMap((move) => {
          if (!swaps(move)) return [move];
          const { how: _how, ...rest } = move;
          return same ? [] : [{ ...rest, how }];
        }),
      ),
    ),
  );
};

// How a thing gives way to another, when a move says so. A swap that names no way dissolves.
export const swapOf = (scene: SceneData, id: string): string | undefined => {
  const move = stepsOf(scene)
    .flatMap((each) => each.moves ?? [])
    .find((each) => each.on === id && each.do === "swap");
  return move && (move.how ?? "dissolve");
};

// How a scene takes over from the one before it. A hard cut is the usual, so it drops the key.
export const setInto = (scene: SceneData, into: string): SceneData =>
  setField(scene, "into", into || undefined);

// The ways the camera can show, as the selects offer them.
export const CAMERA_LOOKS: ReadonlyArray<readonly [value: string, label: string]> = [
  ["off", "off"],
  ["small circle", "a small circle"],
  ["large circle", "a large circle"],
  ["small round", "a small rectangle"],
  ["large round", "a large rectangle"],
  ["full", "the whole picture"],
];

// How the camera shows, from a select: "" follows what is above it, "off" hides it, and
// otherwise "<size> <mask>" ("small circle", "full"). A place dragged before is kept.
export const cameraOfChoice = (own: unknown, value: string): Camera | undefined => {
  if (value === "") return undefined;
  if (value === "off") return "off";
  const [size, mask] = value.split(" ") as [
    NonNullable<CameraLook["size"]>,
    CameraLook["mask"] | undefined,
  ];
  const kept = typeof own === "object" && own !== null ? (own as CameraLook) : {};
  return { ...kept, size, ...(mask ? { mask } : {}) };
};

// The select's value of a camera, the reverse of `cameraOfChoice`.
export const choiceOfCamera = (own: unknown): string => {
  if (own === "off") return "off";
  if (typeof own !== "object" || own === null) return "";
  const look = own as CameraLook;
  const size = look.size ?? CAMERA_DEFAULT.size;
  return size === "full" ? "full" : `${size} ${look.mask ?? CAMERA_DEFAULT.mask}`;
};

// How the camera shows on a scene, from the inspector. "" follows the video.
export const setCamera = (scene: SceneData, value: string): SceneData =>
  setField(scene, "camera", cameraOfChoice(scene["camera"], value));

// The inspector's value of a scene's camera, the reverse of `setCamera`.
export const cameraChoice = (scene: SceneData): string => choiceOfCamera(scene["camera"]);

// How long a move's transition takes. The usual length of its kind drops the key.
export const setMoveFor = (
  scene: SceneData,
  step: number,
  index: number,
  seconds: number,
): SceneData =>
  withStep(scene, step, (each) =>
    withMoves(
      each,
      (each.moves ?? []).map((move, i) => {
        if (i !== index) return move;
        const { for: _old, ...rest } = move;
        const length = Math.round(Math.min(3, Math.max(0.1, seconds)) * 20) / 20;
        return Math.abs(length - lengthOf(rest)) < 0.03 ? rest : { ...rest, for: length };
      }),
    ),
  );

// A move at another moment of its sentence. Zero is the start of the sentence, which is the
// usual, so it drops the key.
export const setMoveAfter = (
  scene: SceneData,
  step: number,
  index: number,
  after: number,
): SceneData =>
  withStep(scene, step, (each) =>
    withMoves(
      each,
      (each.moves ?? []).map((move, i) => {
        if (i !== index) return move;
        const { after: _old, ...rest } = move;
        const seconds = Math.round(Math.max(0, after) * 20) / 20;
        return seconds === 0 ? rest : { ...rest, after: seconds };
      }),
    ),
  );

// A move dragged in the timeline to another moment of its sentence. It may pass the other moves
// of its thing, which then stay in the order they happen, but never lands on the moment of one:
// it stops a twentieth of a second short of it.
export const retimeMove = (
  scene: SceneData,
  step: number,
  index: number,
  after: number,
): SceneData => {
  const moves = stepsOf(scene)[step]?.moves ?? [];
  const move = moves[index];
  if (move === undefined) return scene;
  if (move.do !== "move") return setMoveAfter(scene, step, index, after);
  const taken = new Set(
    moves.filter((each, i) => i !== index && goesTo(move.on)(each)).map(afterOf),
  );
  const back = after >= afterOf(move) ? -0.05 : 0.05;
  let seconds = Math.round(Math.max(0, after) * 20) / 20;
  for (let tries = 0; taken.has(seconds) && tries <= taken.size; tries++)
    seconds = Math.round(Math.max(0, seconds + (seconds + back < 0 ? 0.05 : back)) * 20) / 20;
  const timed = setMoveAfter(scene, step, index, seconds);
  return withStep(timed, step, (each) => withMoves(each, inOrder(each.moves ?? [], move.on)));
};

export interface MoveChip {
  readonly step: number;
  readonly index: number;
  readonly on: string;
  readonly does: string;
  readonly after: number;
  // How long its transition takes, and whether that length can be changed.
  readonly length: number;
  readonly paced: boolean;
}

const PACED = new Set(["enter", "leave", "swap", "move"]);

// Every move of a scene, in the order of its sentences: the chips of the timeline's moves row.
export const moveChips = (scene: SceneData): ReadonlyArray<MoveChip> =>
  takesMoves(scene)
    ? stepsOf(scene).flatMap((step, s) =>
        (step.moves ?? []).map((move, index) => ({
          step: s,
          index,
          on: move.on,
          does:
            move.do === "enter" && move.how
              ? move.how
              : move.do === "leave" && move.how
                ? `${move.how} out`
                : move.do === "swap"
                  ? (move.how ?? "dissolve")
                  : move.do,
          after: move.after ?? 0,
          length: lengthOf(move),
          paced: PACED.has(move.do),
        })),
      )
    : [];

export interface Timed {
  readonly scenes: ReadonlyArray<{ readonly start: number; readonly duration?: number }>;
  readonly clips: ReadonlyArray<{
    readonly kind: string;
    readonly start: number;
    readonly line?: number | undefined;
  }>;
}

// When each sentence of a scene starts, in seconds into the video. Sentences are counted through
// the whole video, so a scene's own start after the ones of the scenes before it.
export const stepStarts = (
  program: Timed,
  scenes: ReadonlyArray<SceneData>,
  scene: number,
): ReadonlyArray<number> => {
  const first = scenes.slice(0, scene).reduce((sum, each) => sum + (each.steps?.length ?? 1), 0);
  const count = scenes[scene]?.steps?.length ?? 1;
  const voices = program.clips.filter((clip) => clip.kind === "voice");
  return Array.from({ length: count }, (_, step) => {
    const clip = voices.find((each) => each.line === first + step);
    return step === 0 ? (program.scenes[scene]?.start ?? 0) : (clip?.start ?? 0);
  });
};

export interface PlacedChip extends MoveChip {
  readonly scene: number;
  // Seconds into the video: where the chip stands, and the sentence it may be dragged within.
  readonly at: number;
  readonly from: number;
  readonly until: number;
  // The row it stands in: chips that would cover each other go one row down.
  readonly lane: number;
}

// The chips of every scene with the second each stands at. A move stays inside its sentence, so a
// chip can be dragged from the start of its sentence to shortly before the next one.
export const placedChips = (
  program: Timed | undefined,
  scenes: ReadonlyArray<SceneData>,
  /** Pixels per second in the timeline: a chip needs room to be read however short it is. */
  scale = 100,
  /** How many pixels a chip takes at the least: a full chip, or a diamond when zoomed out. */
  width = CHIP_WIDTH,
): ReadonlyArray<PlacedChip> => {
  if (program === undefined) return [];
  // Chips in the order they stand, each in the first row that is free at its second.
  const free: number[] = [];
  const laned = (chip: Omit<PlacedChip, "lane">): PlacedChip => {
    const room = Math.max(chip.length, width / scale);
    let lane = free.findIndex((end) => end <= chip.at + 0.001);
    // Every row taken: a new one while there may be more, else the one that frees up first.
    if (lane < 0) lane = free.length < LANES ? free.length : free.indexOf(Math.min(...free));
    free[lane] = chip.at + room;
    return { ...chip, lane };
  };
  return placed(program, scenes)
    .toSorted((a, b) => a.at - b.at)
    .map(laned);
};

// A chip is at least this many pixels wide, so it can be read and grabbed. Chips that would cover
// each other stand in rows, up to this many; the moves row grows to hold them.
const CHIP_WIDTH = 56;
const LANES = 5;

/** How many rows of chips the moves row needs: at least two, so it keeps its height. */
export const laneCount = (chips: ReadonlyArray<PlacedChip>): number =>
  Math.max(2, ...chips.map((chip) => chip.lane + 1));

const placed = (
  program: Timed,
  scenes: ReadonlyArray<SceneData>,
): ReadonlyArray<Omit<PlacedChip, "lane">> => {
  return scenes.flatMap((scene, index) => {
    const chips = moveChips(scene);
    if (!chips.length) return [];
    const starts = stepStarts(program, scenes, index);
    const timed = program.scenes[index];
    const end = (timed?.start ?? 0) + (timed?.duration ?? 0);
    return chips.map((chip) => {
      const from = starts[chip.step] ?? 0;
      const until = Math.max(from, (starts[chip.step + 1] ?? end) - 0.4);
      return { ...chip, scene: index, from, until, at: Math.min(until, from + chip.after) };
    });
  });
};
