// Every edit the blocks form makes, as a pure function from the scene to the new scene. The kinds
// of block and move come from the catalogue the agent reads too.
import { BLOCKS, MOVES } from "@sketchcast/core/catalog";

import { fieldOf, setField, type SceneData } from "./domain/Draft.ts";

export type AnyBlock = Readonly<Record<string, unknown>> & {
  readonly id: string;
  readonly block: string;
};
export interface AnyMove {
  readonly on: string;
  readonly do: string;
  readonly to?: string;
  readonly lines?: ReadonlyArray<number>;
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
  const kind = blockOf(scene, id)?.block ?? "";
  return MOVES.filter(
    (move) =>
      !["highlight", "morph", "reveal"].includes(move.name) ||
      (EXTRA[kind]?.includes(move.name) ?? false),
  );
};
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
  const first = blocksOf(scene)[0];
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
  const { to, lines, ...rest } = move;
  return {
    ...rest,
    do: kind,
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
