// Every edit the blocks form makes, as a pure function from the scene to the new scene. The kinds
// of block and move come from the catalogue the agent reads too.
import { CODE_LINE, HAND_LINE, isHexColor, wordsSize } from "@sketchcast/core/canvasLook";
import { BLOCKS, MOVES } from "@sketchcast/core/catalog";
import { EASES, easeCurve, type Ease, type EaseUse } from "@sketchcast/core/ease";
import { LIMITS } from "@sketchcast/core/limits";

import { fieldOf, setField, type SceneData } from "./domain/Draft.ts";
import {
  addItem,
  DRAWN,
  entrancesFor,
  kindOf,
  placeAt,
  recordColor,
  recordsMove,
  shiftsInto,
  thingsOf,
  type PlaceOf,
  type Thing,
} from "./Place.logic.ts";

export type AnyBlock = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly block: string;
};
export interface AnyMove {
  readonly on: string;
  readonly do: string;
  readonly to?: string;
  readonly lines?: ReadonlyArray<number>;
  readonly how?: string;
  readonly with?: string;
  readonly after?: number;
  readonly for?: number;
  readonly ease?: string;
  readonly place?: PlaceOf;
}
export interface BlockStep {
  readonly say: string;
  readonly moves?: ReadonlyArray<AnyMove>;
}
export interface Bar {
  readonly label: string;
  readonly value: number | string;
}

const arrayOf = <T>(value: unknown): ReadonlyArray<T> =>
  Array.isArray(value) ? (value as ReadonlyArray<T>) : [];

export const blocksOf = (scene: SceneData): ReadonlyArray<AnyBlock> =>
  arrayOf<AnyBlock>(fieldOf(scene, "blocks"));
export const blockStepsOf = (scene: SceneData): ReadonlyArray<BlockStep> =>
  (scene.steps ?? []) as ReadonlyArray<BlockStep>;
const blockOf = (scene: SceneData, id: string) => blocksOf(scene).find((block) => block.id === id);

const withBlocks = (scene: SceneData, blocks: ReadonlyArray<AnyBlock>) =>
  setField(scene, "blocks", blocks);
const withSteps = (scene: SceneData, steps: ReadonlyArray<BlockStep>) =>
  setField(scene, "steps", steps);
// A step whose last move went drops its `moves` key.
const withMoves = (step: BlockStep, moves: ReadonlyArray<AnyMove>): BlockStep => {
  const { moves: _old, ...rest } = step;
  return moves.length ? { ...rest, moves } : rest;
};

// What a kind of block can do, beyond the moves every block understands.
const EXTRA: Record<string, ReadonlyArray<string>> = {
  code: ["highlight", "morph"],
  tree: ["highlight"],
  list: ["reveal"],
  terminal: ["reveal"],
  chart: ["reveal"],
};
export const movesFor = (scene: SceneData, id: string) => {
  // An item of a canvas takes the moves every block takes, and none of a kind of block.
  const kind = scene.type === "canvas" ? "" : kindOf(scene, id);
  return MOVES.filter(
    (move) =>
      // A swap needs two things in one place, which only a canvas has.
      (move.name !== "swap" || scene.type === "canvas") &&
      (!["highlight", "morph", "reveal"].includes(move.name) ||
        (EXTRA[kind]?.includes(move.name) ?? false)),
  );
};

const SWAPS: ReadonlyArray<string> = ["dissolve", "push", "morph", "shift"];
// The moves that are a transition, and so have a length and a feel.
const PACED: ReadonlySet<string> = new Set(["enter", "leave", "swap", "move"]);
export const isPaced = (move: AnyMove) => PACED.has(move.do);
export { EASES };

// How the curve of an ease is read: a way in, a way out, or a move from one place to another.
export const easeUseOf = (move: AnyMove): EaseUse =>
  move.do === "enter" ? "enter" : move.do === "leave" ? "leave" : "move";

// The curve of an ease as an SVG path in a box `width` by `height`: time to the right, the way
// gone upwards, with room above and below for an overshoot or a spring.
export const easePath = (ease: Ease, use: EaseUse, width = 28, height = 18): string => {
  const [top, span] = [height * 0.22, height * 0.56];
  return easeCurve(ease, use)
    .map(
      ([t, v], i) =>
        `${i ? "L" : "M"}${(t * width).toFixed(1)} ${(top + (1 - v) * span).toFixed(1)}`,
    )
    .join("");
};

// The transitions a move can pick from: the ways in and out of its thing, or the swaps.
export const howsFor = (scene: SceneData, move: AnyMove): ReadonlyArray<string> =>
  move.do === "swap"
    ? // A shift moves words, so it is only offered between two texts or two pieces of code.
      SWAPS.filter(
        (how) =>
          how !== "shift" ||
          shiftsInto(scene, move.on, typeof move.with === "string" ? move.with : undefined),
      )
    : move.do === "enter" || move.do === "leave"
      ? entrancesFor(scene, move.on)
      : [];

// What a thing can be swapped with: every other thing of the scene.
export const partnersFor = (scene: SceneData, id: string): ReadonlyArray<string> =>
  thingsOf(scene)
    .map((each) => each.id)
    .filter((each) => each !== id);
export const useOfMove = (name: string) => MOVES.find((entry) => entry.name === name)?.use;

// The rows a highlight can pick from: lines of code or of a file tree.
export const rowsOf = (scene: SceneData, id: string): ReadonlyArray<string> => {
  const block = blockOf(scene, id);
  if (block?.block === "code") return String(block["code"] ?? "").split("\n");
  return arrayOf<string>(block?.["lines"]);
};

export const setLayout = (scene: SceneData, split: boolean): SceneData =>
  setField(scene, "layout", split ? "split" : undefined);

export const addBlock = (
  scene: SceneData,
  kind: string,
  shots: ReadonlyArray<string>,
): SceneData => {
  const entry = BLOCKS.find((each) => each.name === kind);
  if (!entry) return scene;
  let n = 1;
  let id = kind;
  while (blockOf(scene, id)) id = `${kind}${++n}`;
  const example: AnyBlock = { ...structuredClone(entry.example), id };
  const block =
    example.block === "image"
      ? { ...example, image: shots[0] ? `shots/${shots[0]}` : "" }
      : example;
  return withBlocks(scene, [...blocksOf(scene), block]);
};

// A removed block takes the moves that pointed at it.
export const removeBlock = (scene: SceneData, id: string): SceneData =>
  withSteps(
    withBlocks(
      scene,
      blocksOf(scene).filter((block) => block.id !== id),
    ),
    blockStepsOf(scene).map((step) =>
      withMoves(
        step,
        (step.moves ?? []).filter((move) => move.on !== id),
      ),
    ),
  );

export const moveBlock = (scene: SceneData, id: string, by: number): SceneData => {
  const blocks = [...blocksOf(scene)];
  const at = blocks.findIndex((block) => block.id === id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= blocks.length) return scene;
  const [block] = blocks.splice(at, 1);
  blocks.splice(to, 0, block!);
  return withBlocks(scene, blocks);
};

// Renames a block everywhere a move points at it. A name that is empty or taken changes nothing.
export const renameBlock = (scene: SceneData, from: string, to: string): SceneData => {
  const id = to.trim().replace(/[^\w-]/g, "");
  if (!id || id === from || blockOf(scene, id)) return scene;
  return withSteps(
    withBlocks(
      scene,
      blocksOf(scene).map((block) => (block.id === from ? { ...block, id } : block)),
    ),
    blockStepsOf(scene).map((step) =>
      step.moves
        ? {
            ...step,
            moves: step.moves.map((move) => (move.on === from ? { ...move, on: id } : move)),
          }
        : step,
    ),
  );
};

// One field of a block. `undefined` drops it, as the forms clear an optional setting.
export const setBlockField = (
  scene: SceneData,
  id: string,
  key: string,
  value: unknown,
): SceneData =>
  withBlocks(
    scene,
    blocksOf(scene).map((block) => {
      if (block.id !== id) return block;
      if (value !== undefined) return { ...block, [key]: value };
      const { [key]: _dropped, ...rest } = block;
      return rest as AnyBlock;
    }),
  );

// A textarea with one row per line.
export const rowsFromText = (text: string): ReadonlyArray<string> => text.split("\n");

export const barsOf = (block: AnyBlock): ReadonlyArray<Bar> => arrayOf<Bar>(block["bars"]);

// A typed number becomes a number; what does not parse stays as typed, as `v-model.number` did.
export const barValueOf = (typed: string): number | string => {
  const n = Number.parseFloat(typed);
  return Number.isNaN(n) ? typed : n;
};

export const setBar = (
  scene: SceneData,
  id: string,
  index: number,
  bar: Partial<Bar>,
): SceneData => {
  const block = blockOf(scene, id);
  if (!block) return scene;
  return setBlockField(
    scene,
    id,
    "bars",
    barsOf(block).map((each, i) => (i === index ? { ...each, ...bar } : each)),
  );
};
export const addBar = (scene: SceneData, id: string): SceneData => {
  const block = blockOf(scene, id);
  if (!block) return scene;
  return setBlockField(scene, id, "bars", [...barsOf(block), { label: "next", value: 1 }]);
};
export const removeBar = (scene: SceneData, id: string, index: number): SceneData => {
  const block = blockOf(scene, id);
  if (!block) return scene;
  return setBlockField(
    scene,
    id,
    "bars",
    barsOf(block).filter((_, i) => i !== index),
  );
};

const mapStep = (scene: SceneData, at: number, change: (step: BlockStep) => BlockStep) =>
  withSteps(
    scene,
    blockStepsOf(scene).map((step, i) => (i === at ? change(step) : step)),
  );
const mapMove = (scene: SceneData, at: number, index: number, change: (move: AnyMove) => AnyMove) =>
  mapStep(scene, at, (step) =>
    withMoves(
      step,
      (step.moves ?? []).map((move, m) => (m === index ? change(move) : move)),
    ),
  );

export const setBlockStepSay = (scene: SceneData, at: number, say: string): SceneData =>
  mapStep(scene, at, (step) => ({ ...step, say }));
export const addBlockStep = (scene: SceneData): SceneData =>
  withSteps(scene, [...blockStepsOf(scene), { say: "Say what happens now." }]);
export const removeBlockStep = (scene: SceneData, at: number): SceneData =>
  withSteps(
    scene,
    blockStepsOf(scene).filter((_, i) => i !== at),
  );

export const addMove = (scene: SceneData, at: number): SceneData => {
  const first = thingsOf(scene)[0];
  if (!first) return scene;
  return mapStep(scene, at, (step) =>
    withMoves(step, [...(step.moves ?? []), { on: first.id, do: "enter" }]),
  );
};
export const removeMove = (scene: SceneData, at: number, index: number): SceneData =>
  mapStep(scene, at, (step) =>
    withMoves(
      step,
      (step.moves ?? []).filter((_, m) => m !== index),
    ),
  );

// Keeps a move valid when its block or its kind changes: a kind the block cannot do becomes
// `enter`, a morph starts from the block's code, and a highlight from its first line.
const tidy = (scene: SceneData, move: AnyMove): AnyMove => {
  const kind = movesFor(scene, move.on).some((entry) => entry.name === move.do) ? move.do : "enter";
  const { to, lines, how, place, with: partner, for: length, ease, ...rest } = move;
  const next = { ...move, do: kind };
  const partners = partnersFor(scene, move.on);
  return {
    ...rest,
    do: kind,
    // A transition stays only where it fits the thing and the move, and a place only on a move.
    ...(kind === "swap"
      ? { with: partner !== undefined && partners.includes(partner) ? partner : partners[0]! }
      : {}),
    ...(how !== undefined && howsFor(scene, next).includes(how) ? { how } : {}),
    ...(length !== undefined && isPaced(next) ? { for: length } : {}),
    ...(ease !== undefined && isPaced(next) ? { ease } : {}),
    ...(kind === "move" ? { place: place ?? { scale: 1.1 } } : {}),
    ...(kind === "morph" ? { to: to ?? String(blockOf(scene, move.on)?.["code"] ?? "") } : {}),
    ...(kind === "highlight" ? { lines: lines ?? [1] } : {}),
  };
};

export const changeMove = (
  scene: SceneData,
  at: number,
  index: number,
  key: "on" | "do",
  value: string,
): SceneData => mapMove(scene, at, index, (move) => tidy(scene, { ...move, [key]: value }));

export const toggleMoveLine = (
  scene: SceneData,
  at: number,
  index: number,
  line: number,
): SceneData =>
  mapMove(scene, at, index, (move) => {
    const lines = new Set(move.lines ?? []);
    if (!lines.delete(line)) lines.add(line);
    return { ...move, lines: [...lines].sort((a, b) => a - b) };
  });

export const setMoveTo = (scene: SceneData, at: number, index: number, to: string): SceneData =>
  mapMove(scene, at, index, (move) => ({ ...move, to }));

// How an `enter` comes in. An empty choice is the usual way, which the script leaves out.
export const setMoveHow = (scene: SceneData, at: number, index: number, how: string): SceneData =>
  mapMove(scene, at, index, (move) => {
    const { how: _old, ...rest } = move;
    return how === "" ? rest : { ...rest, how };
  });

// The partner of a swap, the feel of a transition, or its length in seconds. An emptied field is
// the usual, which the script leaves out.
export const setMoveOption = (
  scene: SceneData,
  at: number,
  index: number,
  key: "with" | "ease" | "for",
  typed: string,
): SceneData =>
  mapMove(scene, at, index, (move) => {
    const { [key]: _old, ...rest } = move;
    const value = key === "for" ? Number.parseFloat(typed) : typed;
    return value === "" || Number.isNaN(value) ? rest : { ...rest, [key]: value };
  });

export type PlaceKey = Exclude<keyof PlaceOf, "color">;
const PLACE_KEYS: ReadonlyArray<readonly [key: PlaceKey, label: string, step: string]> = [
  ["x", "x", "0.01"],
  ["y", "y", "0.01"],
  ["w", "w", "0.01"],
  ["h", "h", "0.01"],
  ["scale", "scale", "0.05"],
  ["turn", "turn °", "1"],
  ["opacity", "opacity", "0.05"],
];

// The parts of a place a move of this thing can name: only an item of a canvas takes a size.
export const placeKeysFor = (scene: SceneData) =>
  PLACE_KEYS.filter(([key]) => scene.type === "canvas" || (key !== "w" && key !== "h"));

// Whether a move can give the thing another colour: an item of a canvas that has one.
export const takesColor = (scene: SceneData, id: string): boolean =>
  scene.type === "canvas" && !["code", "image"].includes(kindOf(scene, id));

// One part of where a `move` goes. An emptied field leaves that part as it is.
export const setMovePlace = (
  scene: SceneData,
  at: number,
  index: number,
  key: PlaceKey | "color",
  typed: string,
): SceneData =>
  mapMove(scene, at, index, (move) => {
    const { [key]: _old, ...rest } = move.place ?? {};
    if (key === "color") return { ...move, place: typed === "" ? rest : { ...rest, color: typed } };
    const value = Number.parseFloat(typed);
    return { ...move, place: Number.isNaN(value) ? rest : { ...rest, [key]: value } };
  });

// What a place field shows before it is filled in: where the thing stands in that sentence.
export const placeHint = (
  scene: SceneData,
  id: string,
  at: number,
  key: PlaceKey | "color",
): string => String(placeAt(scene, id, at - 1)[key]);

export const itemsOf = (scene: SceneData): ReadonlyArray<Thing> =>
  scene.type === "canvas" ? thingsOf(scene) : [];

const withItems = (scene: SceneData, items: ReadonlyArray<Thing>) =>
  setField(scene, "items", items);

// One field of an item. `undefined` drops it.
export const setItemField = (
  scene: SceneData,
  id: string,
  key: string,
  value: unknown,
): SceneData =>
  withItems(
    scene,
    itemsOf(scene).map((item) => {
      if (item.id !== id) return item;
      if (value !== undefined) return { ...item, [key]: value };
      const { [key]: _dropped, ...rest } = item;
      return rest as Thing;
    }),
  );

// A typed number of an item: what does not parse changes nothing.
export const setItemNumber = (
  scene: SceneData,
  id: string,
  key: string,
  typed: string,
): SceneData => {
  const value = Number.parseFloat(typed);
  if (Number.isNaN(value)) return scene;
  return setItemField(scene, id, key, key === "turn" && value === 0 ? undefined : value);
};

// Where an item stands and how large it is are shares of the picture (0.0955). The inspector
// shows them as percent with one decimal (9.6), and a typed percent goes back as its share. A field
// that is not typed in writes nothing, so the stored share stays as it was.
export const percentOfShare = (share: unknown): string =>
  typeof share === "number" ? String(Math.round(share * 1000) / 10) : "";

// A typed percent as the share it names, as text for `setItemNumber`. What does not parse is passed
// on as typed, and changes nothing there.
export const shareOfPercent = (typed: string): string => {
  const percent = Number.parseFloat(typed);
  return Number.isNaN(percent) ? typed : String(Math.round(percent * 10_000) / 1_000_000);
};

// Renames an item everywhere a move points at it. A name that is empty or taken changes nothing.
export const renameItem = (scene: SceneData, from: string, to: string): SceneData => {
  const id = to.trim().replace(/[^\w-]/g, "");
  if (!id || id === from || itemsOf(scene).some((item) => item.id === id)) return scene;
  return withSteps(
    withItems(
      scene,
      itemsOf(scene).map((item) => (item.id === from ? { ...item, id } : item)),
    ),
    blockStepsOf(scene).map((step) =>
      step.moves
        ? {
            ...step,
            moves: step.moves.map((move) => (move.on === from ? { ...move, on: id } : move)),
          }
        : step,
    ),
  );
};

export const ITEM_KINDS = ["rect", "ellipse", "line", "arrow", "text", "code", "image"] as const;

// A new item in the middle of the picture, a little lower for each one that is already there.
export const addItemOf = (scene: SceneData, kind: string, shots: ReadonlyArray<string>) => {
  const shift = (itemsOf(scene).length % 5) * 0.04;
  // A text and code take their own smallest size; a line lies flat.
  const words = kind === "text" || kind === "code";
  const flat = kind === "line" || kind === "arrow";
  const added = addItem(scene, {
    is: kind,
    x: 0.38 + shift,
    y: 0.36 + shift,
    w: words ? 0 : 0.24,
    h: words || flat ? 0 : 0.24,
  });
  if (added === undefined) return scene;
  return kind === "image" && shots[0]
    ? setItemField(added.scene, added.id, "image", `shots/${shots[0]}`)
    : added.scene;
};

// The palette of a canvas item, in the order the editor offers it.
export const COLORS = ["ink", "accent", "quiet", "good", "bad", "blue", "yellow"] as const;

// How an item may look. The picture's style strip and the item's card both ask `styleApplies`, so
// neither offers a style the rules would refuse. The first six are the usual ones; the rest are
// the free looks the card keeps under "More".
export type StyleKey =
  | "color"
  | "fill"
  | "stroke"
  | "dash"
  | "textSize"
  | "opacity"
  | "corner"
  | "rough"
  | "font"
  | "weight"
  | "align"
  | "shadow"
  | "float"
  | "mask";

const TOGGLES: ReadonlySet<StyleKey> = new Set(["dash", "shadow", "float"]);

export const styleApplies = (item: Thing, key: StyleKey): boolean => {
  const kind = String(item["is"]);
  const shape = kind === "rect" || kind === "ellipse";
  const words = shape && String(item["text"] ?? "").trim() !== "";
  switch (key) {
    case "color":
      return kind !== "image" && kind !== "code";
    case "fill":
      return shape || kind === "pen";
    case "stroke":
    case "dash":
    case "rough":
      return DRAWN.includes(kind);
    case "textSize":
      return words;
    case "corner":
      return kind === "rect";
    case "font":
      return kind === "text" || words;
    case "weight":
    case "align":
      return kind === "text";
    case "mask":
      return kind === "image";
    case "opacity":
    case "shadow":
    case "float":
      return true;
  }
};

const [FAINTEST] = LIMITS.canvasOpacity;

/** The fill a click of the style strip gives next: hatched, then solid, then none. A pen is solid or none. */
export const nextFill = (current: unknown, pen: boolean): true | "solid" | false => {
  if (pen) return current === "solid" ? false : "solid";
  if (current === true) return "solid";
  if (current === "solid") return false;
  return true;
};

// A style as the script keeps it: the usual look is left out, and an opacity stays in its range.
// A colour of its own is kept as six lower-case hex digits.
const scriptValue = (key: StyleKey, value: unknown): unknown => {
  if (key === "fill")
    return value === true || value === "hatch" || value === "on"
      ? true
      : value === "solid"
        ? "solid"
        : undefined;
  if (TOGGLES.has(key)) return value === true ? true : undefined;
  if (key === "color" && isHexColor(value)) return value.toLowerCase();
  if (key === "opacity") {
    const share = typeof value === "number" ? value : Number.parseFloat(String(value));
    if (Number.isNaN(share) || share >= 1) return undefined;
    return Math.round(Math.max(FAINTEST!, share) * 100) / 100;
  }
  return value === "" ||
    value === "ink" ||
    value === "usual" ||
    (key === "font" && value === "hand") ||
    (key === "weight" && value !== "bold")
    ? undefined
    : value;
};

/** A hex colour as typed: `#` and six digits, with or without the `#`; anything else is none. */
export const hexOf = (typed: string): `#${string}` | undefined => {
  const value = typed.trim().startsWith("#") ? typed.trim() : `#${typed.trim()}`;
  return isHexColor(value) ? (value.toLowerCase() as `#${string}`) : undefined;
};

// The opacities the item's card offers, from the usual down to the faintest the rules allow. An
// opacity the agent wrote that is not among them is offered too, so the card can show it.
export const opacitiesFor = (current: unknown): ReadonlyArray<number> => {
  const steps = Array.from({ length: 9 }, (_, i) => Math.round((0.9 - i * 0.1) * 10) / 10);
  return typeof current === "number" && !steps.includes(current)
    ? [...steps, current].toSorted((a, b) => b - a)
    : steps;
};

// One style on several items at once, as one change of the scene, so it is one step of undo.
// Items the style does not apply to keep their look; when nothing changes, the scene stays.
export const setItemsStyle = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  key: StyleKey,
  value: unknown,
): SceneData => {
  const wanted = new Set(ids);
  // A colour that is neither a name of the palette nor six hex digits changes nothing.
  if (key === "color" && typeof value === "string" && value.startsWith("#") && !isHexColor(value))
    return scene;
  let changed = false;
  const items = itemsOf(scene).map((item) => {
    if (!wanted.has(item.id) || !styleApplies(item, key)) return item;
    // A pen has no pen-line fill: asking for one fills it flat.
    const next =
      key === "fill" && String(item["is"]) === "pen" && scriptValue(key, value) === true
        ? "solid"
        : scriptValue(key, value);
    if (item[key] === next) return item;
    changed = true;
    const { [key]: _old, ...rest } = item;
    return (next === undefined ? rest : { ...rest, [key]: next }) as Thing;
  });
  return changed ? withItems(scene, items) : scene;
};

// The font size of a text or code item in pixels of the wide picture, as the renderer draws it.
export const wordsSizeOf = (item: Thing): number | undefined => {
  const kind = item["is"];
  if (kind !== "text" && kind !== "code") return undefined;
  const lines = String(item["text"] ?? "").split("\n").length;
  return wordsSize(Number(item["h"] ?? 0) * 1080, lines, kind === "code");
};

// How many pixels A- and A+ change the font size by.
export const WORDS_STEP = 4;

// A text or code made larger or smaller by `by` pixels of font size. Its size follows its height,
// so this sets the smallest `h` that holds the new size.
export const resizeWords = (scene: SceneData, id: string, by: number): SceneData => {
  const item = itemsOf(scene).find((each) => each.id === id);
  const size = item && wordsSizeOf(item);
  if (item === undefined || size === undefined) return scene;
  const lines = String(item["text"] ?? "").split("\n").length;
  const line = lines * (item["is"] === "code" ? CODE_LINE : HAND_LINE);
  const wanted = Math.max(8, size + by);
  if (wanted === size) return scene;
  const h = Math.ceil(((wanted * line + 0.01) / 1080) * 10000) / 10000;
  return h === item["h"] ? scene : setItemField(scene, id, "h", h);
};

// What the picture's style strip shows for the selected items: whether any of them takes a style,
// and the value of the first one that does. The pick comes first, so it is the one shown.
export interface StyleShown {
  readonly takes: boolean;
  readonly value: unknown;
}
export type StyleStrip = Readonly<Record<StyleKey, StyleShown>>;

const STYLE_KEYS: ReadonlyArray<StyleKey> = [
  "color",
  "fill",
  "stroke",
  "dash",
  "textSize",
  "opacity",
  "corner",
  "rough",
  "font",
  "weight",
  "align",
  "shadow",
  "float",
  "mask",
];

export const styleStripOf = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
): StyleStrip | undefined => {
  const items = itemsOf(scene);
  const chosen = ids.flatMap((id) => items.filter((item) => item.id === id));
  if (chosen.length === 0) return undefined;
  const shown = (key: StyleKey): StyleShown => {
    const lead = chosen.find((item) => styleApplies(item, key));
    return { takes: lead !== undefined, value: lead?.[key] };
  };
  return Object.fromEntries(STYLE_KEYS.map((key) => [key, shown(key)])) as StyleStrip;
};

/** The sentence under the playhead and how many seconds into it, while moves are recorded. */
export interface Keying {
  readonly step: number;
  readonly into: number;
}

// Whether a colour picked now is a move: moves are recorded, and the playhead is past the start.
const keyed = (keying: Keying | undefined): keying is Keying =>
  keying !== undefined && recordsMove(keying.step, keying.into);

// The items a colour is picked for that take one as a move: code and pictures keep their own.
const tinted = (scene: SceneData, ids: ReadonlyArray<string>) =>
  ids.find((id) => !["code", "image"].includes(kindOf(scene, id)));

/**
 * The look of the selected items as the style strip and the picture's menu show it. While moves
 * are recorded, its colour is the one the first item has at the playhead.
 */
export const styleStripAt = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  keying: Keying | undefined,
): StyleStrip | undefined => {
  const found = scene.type === "canvas" ? styleStripOf(scene, ids) : undefined;
  const lead = tinted(scene, ids);
  if (found === undefined || !keyed(keying) || lead === undefined) return found;
  return {
    ...found,
    color: { takes: true, value: placeAt(scene, lead, keying.step, keying.into).color },
  };
};

/**
 * A colour picked for the selected items, from the style strip or the picture's menu alike. While
 * moves are recorded, it is a move to that colour at the playhead; otherwise their own colour.
 */
export const colorItems = (
  scene: SceneData,
  ids: ReadonlyArray<string>,
  color: string,
  keying: Keying | undefined,
): SceneData =>
  keyed(keying)
    ? recordColor(scene, ids, color, keying.step, keying.into)
    : setItemsStyle(scene, ids, "color", color);
