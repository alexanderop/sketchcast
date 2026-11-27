import { describe, expect, it } from "vite-plus/test";

import { blockScenes } from "./BlocksForm.cases.ts";
import type { SceneData } from "./domain/Draft.ts";
import {
  addBar,
  addBlock,
  addMove,
  barValueOf,
  blocksOf,
  changeMove,
  moveBlock,
  movesFor,
  removeBar,
  removeBlock,
  removeMove,
  renameBlock,
  rowsOf,
  setBlockField,
  toggleMoveLine,
} from "./BlocksForm.logic.ts";

const { code, chart, morph, tree, list } = blockScenes;

describe("block edits", () => {
  it("adds a block from the catalogue under a free name", () => {
    const next = addBlock(code, "code", []);
    expect(blocksOf(next).at(-1)).toEqual({
      id: "code",
      block: "code",
      lang: "ts",
      code: "const count = ref(0)",
    });
    expect(blocksOf(addBlock(next, "code", [])).at(-1)).toHaveProperty("id", "code2");
  });

  it("gives a new image block the first screenshot", () => {
    expect(blocksOf(addBlock(code, "image", ["a.png"])).at(-1)).toHaveProperty(
      "image",
      "shots/a.png",
    );
  });

  it("removes a block with the moves that pointed at it", () => {
    const next = removeBlock(code, "new");
    expect(next["blocks"]).toHaveLength(1);
    expect(next.steps?.[1]).toEqual({
      say: "The new way is one tag.",
      moves: [{ on: "old", do: "dim" }],
    });
    expect(removeBlock(next, "old").steps?.[1]).toEqual({ say: "The new way is one tag." });
  });

  it("moves a block, and not past either end", () => {
    expect(blocksOf(moveBlock(code, "new", -1)).map((block) => block.id)).toEqual(["new", "old"]);
    expect(moveBlock(code, "old", -1)).toBe(code);
  });

  it("renames a block in its moves, and refuses a taken name", () => {
    const next = renameBlock(code, "new", "after");
    expect(next.steps?.[1]?.["moves"]).toEqual([
      { on: "after", do: "enter" },
      { on: "old", do: "dim" },
    ]);
    expect(renameBlock(code, "new", "old")).toBe(code);
  });

  it("drops a field set to undefined", () => {
    expect(blocksOf(setBlockField(chart, "size", "unit", undefined))[0]).not.toHaveProperty("unit");
  });

  it("keeps a bar value that does not parse as typed", () => {
    expect(barValueOf("12.5")).toBe(12.5);
    expect(barValueOf("")).toBe("");
  });

  it("adds and removes bars", () => {
    const added = addBar(chart, "size");
    expect((added["blocks"] as Array<{ bars: unknown[] }>)[0]!.bars.at(-1)).toEqual({
      label: "next",
      value: 1,
    });
    expect(
      (removeBar(added, "size", 0)["blocks"] as Array<{ bars: unknown[] }>)[0]!.bars,
    ).toHaveLength(2);
  });
});

describe("move edits", () => {
  it("offers each block only the moves it can do", () => {
    const names = (id: string, scene: SceneData = morph) =>
      movesFor(scene, id).map((move) => move.name);
    expect(names("c")).toContain("morph");
    expect(names("c")).not.toContain("reveal");
    expect(names("l", list)).toContain("reveal");
    expect(names("files", tree)).toEqual(["enter", "pop", "dim", "bright", "leave", "highlight"]);
  });

  it("lists the rows of code and of a tree", () => {
    expect(rowsOf(morph, "c")).toHaveLength(3);
    expect(rowsOf(tree, "files")[0]).toBe("src/");
  });

  it("adds a move on the first block, and drops `moves` with the last one", () => {
    expect(addMove(code, 0).steps?.[0]?.["moves"]).toEqual([{ on: "old", do: "enter" }]);
    expect(removeMove(morph, 1, 0).steps?.[1]).toEqual({ say: "Add one line above it." });
  });

  it("starts a morph from the block's code and a highlight from line 1", () => {
    expect(changeMove(morph, 2, 0, "do", "morph").steps?.[2]?.["moves"]).toEqual([
      { on: "c", do: "morph", to: morph.blocks[0]!.code },
    ]);
    expect(changeMove(morph, 1, 0, "do", "highlight").steps?.[1]?.["moves"]).toEqual([
      { on: "c", do: "highlight", lines: [1] },
    ]);
  });

  it("falls back to enter when the new block cannot do the move", () => {
    expect(changeMove(code, 1, 1, "on", "new").steps?.[1]?.["moves"]).toEqual([
      { on: "new", do: "enter" },
      { on: "new", do: "dim" },
    ]);
    const withList = { ...list, steps: [{ say: "x", moves: [{ on: "l", do: "reveal" }] }] };
    const moved = changeMove(
      { ...withList, blocks: [...list.blocks, { id: "t", block: "text", text: "x" }] },
      0,
      0,
      "on",
      "t",
    );
    expect(moved.steps?.[0]?.["moves"]).toEqual([{ on: "t", do: "enter" }]);
  });

  it("toggles a highlighted line, in order", () => {
    expect(toggleMoveLine(morph, 2, 0, 3).steps?.[2]?.["moves"]).toEqual([
      { on: "c", do: "highlight", lines: [1, 3] },
    ]);
  });
});
