import { describe, expect, it } from "vite-plus/test";

import { blockScenes } from "./BlocksForm.cases.ts";
import type { SceneData } from "./domain/Draft.ts";
import type { Thing } from "./Place.logic.ts";
import {
  addBar,
  addBlock,
  addItemOf,
  addMove,
  colorItems,
  itemsOf,
  placeHint,
  placeKeysFor,
  takesColor,
  EASES,
  easePath,
  hexOf,
  nextFill,
  opacitiesFor,
  renameItem,
  resizeWords,
  setItemNumber,
  percentOfShare,
  shareOfPercent,
  setItemsStyle,
  styleApplies,
  styleStripAt,
  styleStripOf,
  wordsSizeOf,
  WORDS_STEP,
  howsFor,
  type AnyMove,
  partnersFor,
  setMoveHow,
  setMoveOption,
  setMovePlace,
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

const { code, chart, morph, tree, list, canvas } = blockScenes;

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
    expect(names("files", tree)).toEqual([
      "enter",
      "pop",
      "dim",
      "bright",
      "leave",
      "highlight",
      "move",
    ]);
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

describe("a canvas in the form", () => {
  const moves = (scene: SceneData) => scene.steps?.[1]?.["moves"] as ReadonlyArray<AnyMove>;

  it("offers an item the moves every block takes, and none of a kind of block", () => {
    expect(movesFor(canvas, "page").map((move) => move.name)).toEqual([
      "enter",
      "pop",
      "dim",
      "bright",
      "leave",
      "move",
      "swap",
    ]);
    expect(movesFor(blockScenes.code, "old").map((move) => move.name)).not.toContain("swap");
  });

  it("starts a swap with another item, and keeps only a transition a swap has", () => {
    const swapped = moves(changeMove(setMoveHow(canvas, 1, 0, "fade"), 1, 0, "do", "swap"))[0]!;
    expect(swapped).toEqual({ on: "call", do: "swap", with: "page" });
    expect(howsFor(canvas, swapped)).toEqual(["dissolve", "push", "morph"]);
    // A shift moves words, so two texts are offered it.
    const texts: SceneData = {
      type: "canvas",
      items: [
        { id: "a", is: "text", x: 0.1, y: 0.1, w: 0.2, h: 0.08, text: "one take" },
        { id: "b", is: "text", x: 0.1, y: 0.3, w: 0.2, h: 0.08, text: "ten takes" },
      ],
      steps: [{ say: "One." }],
    };
    expect(howsFor(texts, { on: "a", do: "swap", with: "b" })).toEqual([
      "dissolve",
      "push",
      "morph",
      "shift",
    ]);
    expect(partnersFor(canvas, "call")).not.toContain("call");
  });

  it("sets the length, the feel and the partner of a move, and an empty field drops it", () => {
    const plain = setMoveHow(canvas, 1, 0, "");
    const paced = setMoveOption(setMoveOption(plain, 1, 0, "for", "0.8"), 1, 0, "ease", "bounce");
    expect(moves(paced)[0]).toEqual({ on: "call", do: "enter", for: 0.8, ease: "bounce" });
    expect(moves(setMoveOption(paced, 1, 0, "for", ""))[0]).toEqual({
      on: "call",
      do: "enter",
      ease: "bounce",
    });
    // A dim is no transition, so it keeps neither.
    expect(moves(changeMove(paced, 1, 0, "do", "dim"))[0]).toEqual({ on: "call", do: "dim" });
  });

  it("sets how something comes in, and leaves the usual way out of the script", () => {
    expect(moves(setMoveHow(canvas, 1, 0, "fade"))[0]).toEqual({
      on: "call",
      do: "enter",
      how: "fade",
    });
    expect(moves(setMoveHow(canvas, 1, 0, ""))[0]).toEqual({ on: "call", do: "enter" });
  });

  it("drops an entrance the new target cannot take, and starts a move with a place", () => {
    expect(moves(changeMove(canvas, 1, 0, "on", "note"))[0]).toEqual({ on: "note", do: "enter" });
    expect(moves(changeMove(canvas, 1, 0, "do", "move"))[0]).toEqual({
      on: "call",
      do: "move",
      place: { scale: 1.1 },
    });
    expect(moves(changeMove(canvas, 1, 2, "do", "dim"))[2]).toEqual({ on: "page", do: "dim" });
  });

  it("changes one part of where a move goes, and an emptied field drops that part", () => {
    expect(moves(setMovePlace(canvas, 1, 2, "x", "0.5"))[2]).toMatchObject({
      place: { y: 0.3, scale: 1.1, x: 0.5 },
    });
    expect(moves(setMovePlace(canvas, 1, 2, "scale", ""))[2]).toMatchObject({ place: { y: 0.3 } });
    // An empty field shows where the item stands before the move.
    expect(placeHint(canvas, "page", 1, "x")).toBe("0.1");
  });

  it("gives an item of a canvas a size and a colour to move to, and a block neither", () => {
    expect(placeKeysFor(canvas).map(([key]) => key)).toEqual([
      "x",
      "y",
      "w",
      "h",
      "scale",
      "turn",
      "opacity",
    ]);
    expect(
      placeKeysFor({ type: "blocks", blocks: [], steps: [] }).map(([key]) => key),
    ).not.toContain("w");
    const sized = setMovePlace(setMovePlace(canvas, 1, 2, "w", "0.4"), 1, 2, "color", "good");
    expect(moves(sized)[2]).toMatchObject({ place: { y: 0.3, w: 0.4, color: "good" } });
    expect(moves(setMovePlace(sized, 1, 2, "color", ""))[2]?.place).not.toHaveProperty("color");
    expect(placeHint(canvas, "page", 1, "w")).toBe("0.24");
    expect(placeHint(canvas, "page", 1, "color")).toBe("ink");
    expect(takesColor(canvas, "page")).toBe(true);
  });

  it("draws every ease as a curve from the bottom left to the top right", () => {
    for (const ease of EASES) {
      const points = [...easePath(ease, "move", 28, 18).matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)];
      expect(points[0]?.slice(1).map(Number)).toEqual([0, 14]);
      expect(points.at(-1)?.slice(1).map(Number)).toEqual([28, 4]);
    }
    // A bounce overshoots nowhere; a back goes past the end before it settles.
    const highest = (ease: (typeof EASES)[number]) =>
      Math.min(
        ...[...easePath(ease, "move").matchAll(/ ([\d.-]+)/g)].map((each) => Number(each[1])),
      );
    expect(highest("back")).toBeLessThan(18 * 0.22);
    expect(highest("soft")).toBeCloseTo(18 * 0.22, 1);
  });

  it("types a number into an item, and ignores what is no number", () => {
    expect(itemsOf(setItemNumber(canvas, "page", "w", "0.5"))[0]).toMatchObject({ w: 0.5 });
    expect(setItemNumber(canvas, "page", "w", "wide")).toBe(canvas);
    expect(itemsOf(setItemNumber(canvas, "page", "turn", "0"))[0]).not.toHaveProperty("turn");
  });

  it("renames an item with the moves on it", () => {
    const renamed = renameItem(canvas, "call", "link");
    expect(itemsOf(renamed)[1]?.id).toBe("link");
    expect(moves(renamed)[0]).toMatchObject({ on: "link" });
    expect(renameItem(canvas, "call", "page")).toBe(canvas);
  });

  it("adds an item in the middle of the picture, with the first screenshot for an image", () => {
    const withText = addItemOf(canvas, "text", []);
    expect(itemsOf(withText).at(-1)).toMatchObject({ id: "text", is: "text", h: 0.07 });
    const withImage = addItemOf(canvas, "image", ["release.png"]);
    expect(itemsOf(withImage).at(-1)).toMatchObject({ image: "shots/release.png" });
    expect(addItemOf(code, "rect", [])).toBe(code);
  });
});

describe("the look of canvas items", () => {
  const items = (scene: SceneData) => itemsOf(scene);

  it("sets one style on every selected item it applies to, as one change", () => {
    const bold = setItemsStyle(canvas, ["page", "call", "note"], "stroke", "bold");
    // A text has no pen line, so it keeps its look.
    expect(items(bold).map((item) => item["stroke"])).toEqual(["bold", "bold", undefined]);
    const usual = setItemsStyle(bold, ["page", "call"], "stroke", "usual");
    expect(items(usual)[0]).not.toHaveProperty("stroke");
    expect(setItemsStyle(canvas, ["note"], "dash", true)).toBe(canvas);
  });

  it("keeps the usual look out of the script", () => {
    const blue = setItemsStyle(canvas, ["page", "note"], "color", "blue");
    expect(items(blue).map((item) => item["color"])).toEqual(["blue", undefined, "blue"]);
    expect(items(setItemsStyle(blue, ["page"], "color", "ink"))[0]).not.toHaveProperty("color");
    const dashed = setItemsStyle(canvas, ["page"], "dash", true);
    expect(items(dashed)[0]).toMatchObject({ dash: true });
    expect(items(setItemsStyle(dashed, ["page"], "dash", false))[0]).not.toHaveProperty("dash");
    expect(items(setItemsStyle(canvas, ["page"], "fill", false))[0]).not.toHaveProperty("fill");
    const hatched = setItemsStyle(canvas, ["page"], "fill", "hatch");
    expect(items(hatched)[0]).toMatchObject({ fill: true });
    const solid = setItemsStyle(hatched, ["page"], "fill", "solid");
    expect(items(solid)[0]).toMatchObject({ fill: "solid" });
    expect(items(setItemsStyle(solid, ["page"], "fill", ""))[0]).not.toHaveProperty("fill");
    expect(nextFill(undefined, false)).toBe(true);
    expect(nextFill(true, false)).toBe("solid");
    expect(nextFill("solid", true)).toBe(false);
  });

  it("keeps an opacity between a tenth and all, and drops it at all", () => {
    const opacity = (value: unknown) =>
      items(setItemsStyle(canvas, ["note"], "opacity", value))[2]?.["opacity"];
    expect(opacity(0.5)).toBe(0.5);
    expect(opacity("0.333")).toBe(0.33);
    expect(opacity(0)).toBe(0.1);
    expect(opacity(1)).toBeUndefined();
    expect(opacity("")).toBeUndefined();
    // The card offers tenths, and an opacity written by hand besides.
    expect(opacitiesFor(undefined)).toEqual([0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1]);
    expect(opacitiesFor(0.45).slice(4, 7)).toEqual([0.5, 0.45, 0.4]);
  });

  it("sizes the words inside a shape only when it has words", () => {
    const sized = setItemsStyle(canvas, ["page", "call"], "textSize", "large");
    expect(items(sized).map((item) => item["textSize"])).toEqual(["large", undefined, undefined]);
    expect(styleApplies({ id: "box", is: "rect" }, "textSize")).toBe(false);
    expect(styleApplies({ id: "pic", is: "image" }, "color")).toBe(false);
  });

  it("shows the font size of a text as the picture draws it, and steps it by its height", () => {
    const note = items(canvas)[2]!;
    // 0.07 of 1080 pixels is 75.6, a line of words 1.2 times its font size.
    expect(wordsSizeOf(note)).toBe(63);
    const larger = resizeWords(canvas, "note", WORDS_STEP);
    expect(wordsSizeOf(items(larger)[2]!)).toBe(63 + WORDS_STEP);
    expect(wordsSizeOf(items(resizeWords(larger, "note", -WORDS_STEP))[2]!)).toBe(63);
    expect(wordsSizeOf(items(canvas)[0]!)).toBeUndefined();
    expect(resizeWords(canvas, "page", WORDS_STEP)).toBe(canvas);
  });
});

describe("the free looks of canvas items", () => {
  const items = (scene: SceneData) => itemsOf(scene);

  it("takes a colour of its own as six hex digits, and nothing else that starts with #", () => {
    const own = setItemsStyle(canvas, ["page", "note"], "color", "#FF8800");
    expect(items(own).map((item) => item["color"])).toEqual(["#ff8800", undefined, "#ff8800"]);
    expect(setItemsStyle(canvas, ["page"], "color", "#ff88")).toBe(canvas);
    expect(setItemsStyle(canvas, ["page"], "color", "#ggg000")).toBe(canvas);
    expect(hexOf("7DD3FC")).toBe("#7dd3fc");
    expect(hexOf(" #7dd3fc ")).toBe("#7dd3fc");
    expect(hexOf("#7dd3f")).toBeUndefined();
  });

  it("gives each free look only to the items that take it, as one change", () => {
    const pill = setItemsStyle(canvas, ["page", "call", "note"], "corner", "pill");
    expect(items(pill).map((item) => item["corner"])).toEqual(["pill", undefined, undefined]);
    const wild = setItemsStyle(canvas, ["page", "call", "note"], "rough", "wild");
    expect(items(wild).map((item) => item["rough"])).toEqual(["wild", "wild", undefined]);
    const serif = setItemsStyle(canvas, ["page", "call", "note"], "font", "serif");
    expect(items(serif).map((item) => item["font"])).toEqual(["serif", undefined, "serif"]);
    expect(items(setItemsStyle(serif, ["page"], "font", "hand"))[0]).not.toHaveProperty("font");
    const bold = setItemsStyle(canvas, ["page", "note"], "weight", "bold");
    expect(items(bold).map((item) => item["weight"])).toEqual([undefined, undefined, "bold"]);
    expect(items(setItemsStyle(bold, ["note"], "weight", ""))[2]).not.toHaveProperty("weight");
    expect(setItemsStyle(canvas, ["page"], "align", "right")).toBe(canvas);
    expect(setItemsStyle(canvas, ["page"], "mask", "circle")).toBe(canvas);
    const effects = setItemsStyle(
      setItemsStyle(canvas, ["page", "call", "note"], "shadow", true),
      ["note"],
      "float",
      true,
    );
    expect(items(effects).map((item) => [item["shadow"], item["float"]])).toEqual([
      [true, undefined],
      [true, undefined],
      [true, true],
    ]);
    expect(items(setItemsStyle(effects, ["note"], "float", false))[2]).not.toHaveProperty("float");
  });

  it("knows which item takes which look", () => {
    const [page, call, note] = items(canvas) as [Thing, Thing, Thing];
    const picture = { id: "pic", is: "image", image: "shots/a.png" } as Thing;
    expect(styleApplies(page, "corner")).toBe(true);
    expect(styleApplies(call, "corner")).toBe(false);
    expect(styleApplies(call, "rough")).toBe(true);
    expect(styleApplies(call, "font")).toBe(false);
    expect(styleApplies(note, "align")).toBe(true);
    expect(styleApplies(picture, "mask")).toBe(true);
    expect(styleApplies(picture, "shadow")).toBe(true);
    expect(styleApplies(note, "mask")).toBe(false);
  });
});

describe("the style strip on the picture", () => {
  it("offers what any selected item takes, and shows the look of the first that takes it", () => {
    const scene = setItemsStyle(canvas, ["call"], "stroke", "bold");
    const strip = styleStripOf(scene, ["note", "call"])!;
    // The text is picked, but it has no line: the arrow's is shown.
    expect(strip.stroke).toEqual({ takes: true, value: "bold" });
    expect(strip.fill.takes).toBe(false);
    expect(strip.color).toEqual({ takes: true, value: undefined });
    expect(styleStripOf(canvas, ["note"])!.dash.takes).toBe(false);
    expect(styleStripOf(canvas, [])).toBeUndefined();
  });

  it("picks a colour as a move while moves are recorded later on, and shows the colour there", () => {
    const board: SceneData = {
      type: "canvas",
      items: [
        { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 },
        { id: "code", is: "code", x: 0.5, y: 0.5, w: 0.3, h: 0.1, text: "a" },
      ],
      steps: [{ say: "One." }, { say: "Two." }],
    };
    const keying = { step: 1, into: 2 };
    const recorded = colorItems(board, ["box", "code"], "good", keying);
    // The item keeps its own colour; the code takes no colour as a move.
    expect(itemsOf(recorded).map((item) => item["color"])).toEqual([undefined, undefined]);
    expect(recorded.steps?.[1]?.["moves"]).toHaveLength(1);
    expect(styleStripAt(recorded, ["box"], keying)?.color).toEqual({ takes: true, value: "good" });
    expect(styleStripAt(recorded, ["box"], undefined)?.color).toEqual({
      takes: true,
      value: undefined,
    });
    // Not recorded, or at the very start: the item's own colour.
    for (const at of [undefined, { step: 0, into: 0 }])
      expect(itemsOf(colorItems(board, ["box"], "good", at))[0]!["color"]).toBe("good");
  });
});

describe("percent of a share", () => {
  it("shows a share of the picture as percent with one decimal", () => {
    expect(percentOfShare(0.0955)).toBe("9.6");
    expect(percentOfShare(0.4564)).toBe("45.6");
    expect(percentOfShare(0.22)).toBe("22");
    expect(percentOfShare(0)).toBe("0");
    expect(percentOfShare(-0.05)).toBe("-5");
    expect(percentOfShare(undefined)).toBe("");
  });

  it("turns a typed percent back into the share it names, without float noise", () => {
    expect(shareOfPercent("9.6")).toBe("0.096");
    expect(shareOfPercent("22")).toBe("0.22");
    expect(shareOfPercent("45.64")).toBe("0.4564");
    expect(shareOfPercent("-5")).toBe("-0.05");
    expect(shareOfPercent("")).toBe("");
    expect(shareOfPercent("wide")).toBe("wide");
  });

  it("gives back the same percent for every one-decimal percent typed", () => {
    for (let tenths = -1000; tenths <= 2000; tenths++) {
      const typed = String(tenths / 10);
      expect(percentOfShare(Number(shareOfPercent(typed)))).toBe(typed);
    }
  });

  it("changes nothing in the script when a typed percent goes through the item's number", () => {
    const canvas = {
      type: "canvas",
      items: [{ id: "page", is: "rect", x: 0.0955, y: 0.4564, w: 0.22, h: 0.0867 }],
      steps: [{ say: "One." }],
    } as unknown as SceneData;
    expect(setItemNumber(canvas, "page", "x", shareOfPercent("bad"))).toBe(canvas);
    expect(itemsOf(setItemNumber(canvas, "page", "x", shareOfPercent("12.5")))[0]).toMatchObject({
      x: 0.125,
      y: 0.4564,
    });
  });
});
