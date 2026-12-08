import { describe, expect, it } from "vite-plus/test";
import { LIMITS } from "@sketchcast/core/limits";

import type { SceneData } from "./domain/Draft.ts";
import {
  addItem,
  alignItems,
  applyCameraDrag,
  applyDrag,
  cameraChoice,
  setCamera,
  applyDrags,
  applyEntrance,
  applyExit,
  applyRoute,
  distributeItems,
  entranceAt,
  entranceOf,
  entrancesFor,
  exitOf,
  itemsAt,
  laneCount,
  moveChips,
  PASTE_OFFSET,
  pasteItems,
  placeAt,
  placedChips,
  recordColor,
  removeThing,
  removeThings,
  reorderItems,
  retimeMove,
  selectedPlaces,
  setInto,
  setMoveAfter,
  setMoveFor,
  stepStarts,
  thingsOf,
  toggled,
  type Drag,
} from "./Place.logic.ts";

const canvas: SceneData = {
  type: "canvas",
  items: [
    { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 },
    { id: "word", is: "text", x: 0.5, y: 0.5, w: 0.2, h: 0.07, text: "Hi" },
  ],
  steps: [{ say: "One." }, { say: "Two.", moves: [{ on: "word", do: "enter" }] }],
};
const blocks: SceneData = {
  type: "blocks",
  blocks: [{ id: "title", block: "text", text: "Before" }],
  steps: [{ say: "One." }, { say: "Two." }],
};
const drag = (place: string, change: Partial<Drag>): Drag => ({
  place,
  dx: 0,
  dy: 0,
  dw: 0,
  dh: 0,
  turn: 0,
  ...change,
});
const item = (scene: SceneData, id: string) => thingsOf(scene).find((each) => each.id === id);
const movesOf = (scene: SceneData, step: number) =>
  (scene.steps?.[step] as { moves?: ReadonlyArray<unknown> } | undefined)?.moves;

describe("a drag on the picture", () => {
  it("moves, resizes and turns an item of a canvas", () => {
    const moved = applyDrag(canvas, drag("item:box", { dx: 0.05, dy: -0.1 }), 0, false);
    expect(item(moved, "box")).toMatchObject({ x: 0.15, y: 0.1, w: 0.3 });
    const sized = applyDrag(canvas, drag("item:box", { dx: 0.1, dw: -0.1, dh: 0.2 }), 0, false);
    expect(item(sized, "box")).toMatchObject({ x: 0.2, w: 0.2, h: 0.5 });
    const turned = applyDrag(canvas, drag("item:box", { turn: 15 }), 0, false);
    expect(item(turned, "box")).toMatchObject({ turn: 15 });
  });

  it("keeps an angle with a decimal when the drag only moves the item", () => {
    const tilted = applyDrag(canvas, drag("item:box", { turn: 0.5 }), 0, false);
    const turnedBy = { ...canvas, items: [{ ...item(canvas, "box")!, turn: -3.3 }] };
    expect(item(tilted, "box")?.["turn"]).toBe(1);
    const moved = applyDrag(turnedBy, drag("item:box", { dx: 0.01 }), 0, false);
    expect(item(moved, "box")).toMatchObject({ x: 0.11, turn: -3.3 });
  });

  it("never makes an item smaller than a hundredth of the picture", () => {
    const sized = applyDrag(canvas, drag("item:box", { dw: -0.9 }), 0, false);
    expect(item(sized, "box")).toMatchObject({ w: 0.01 });
  });

  it("gives a block a nudge, and drops it when the block is back in its place", () => {
    const nudged = applyDrag(blocks, drag("block:title", { dx: 0.1, dy: 0.05 }), 0, false);
    expect(item(nudged, "title")).toMatchObject({ nudge: { x: 0.1, y: 0.05 } });
    const back = applyDrag(nudged, drag("block:title", { dx: -0.1, dy: -0.05 }), 0, false);
    expect(item(back, "title")).not.toHaveProperty("nudge");
  });

  it("is recorded as a move of the sentence under the playhead while keys are on", () => {
    const keyed = applyDrag(canvas, drag("item:box", { dx: 0.2 }), 1, true);
    expect(item(keyed, "box")).toMatchObject({ x: 0.1 });
    expect(movesOf(keyed, 1)).toContainEqual({ on: "box", do: "move", place: { x: 0.3, y: 0.2 } });
    // A second drag in the same sentence changes that move.
    const again = applyDrag(keyed, drag("item:box", { dx: 0.1, turn: 10 }), 1, true);
    expect(movesOf(again, 1)).toContainEqual({
      on: "box",
      do: "move",
      place: { x: 0.4, y: 0.2, turn: 10 },
    });
    expect(placeAt(again, "box", 1)).toMatchObject({ x: 0.4, turn: 10 });
    expect(placeAt(again, "box", 0)).toMatchObject({ x: 0.1, turn: 0 });
  });

  it("changes the place itself at the start of the first sentence, also while keys are on", () => {
    const moved = applyDrag(canvas, drag("item:box", { dx: 0.2 }), 0, true, 0.1);
    expect(item(moved, "box")).toMatchObject({ x: 0.3 });
    // Later in the first sentence it is a move of that sentence, which has arrived by then.
    const later = applyDrag(canvas, drag("item:box", { dx: 0.2 }), 0, true, 1.2);
    expect(item(later, "box")).toMatchObject({ x: 0.1 });
    expect(movesOf(later, 0)).toEqual([
      { on: "box", do: "move", after: 0.6, place: { x: 0.3, y: 0.2 } },
    ]);
  });

  it("times a recorded move so the thing has arrived where it was dropped at the playhead", () => {
    const at = (into: number) =>
      movesOf(applyDrag(canvas, drag("item:box", { dx: 0.2 }), 1, true, into), 1)?.[1];
    // A move takes 0.6 s, so one dropped 1.93 s in starts 1.3 s in: a twentieth, rounded down.
    expect(at(1.93)).toEqual({ on: "box", do: "move", after: 1.3, place: { x: 0.3, y: 0.2 } });
    expect(at(0.6)).toEqual({ on: "box", do: "move", place: { x: 0.3, y: 0.2 } });
    // Earlier than that it starts with the sentence and goes faster.
    expect(at(0.43)).toEqual({ on: "box", do: "move", for: 0.4, place: { x: 0.3, y: 0.2 } });
    // Too early for the quickest transition, it takes its usual length.
    expect(at(0.05)).toEqual({ on: "box", do: "move", place: { x: 0.3, y: 0.2 } });
  });

  it("adds another move at another moment of the same sentence, and changes the one nearby", () => {
    const first = applyDrag(canvas, drag("item:box", { dx: 0.2 }), 1, true, 0.6);
    // Later in the sentence the box starts where the first move took it.
    const second = applyDrag(first, drag("item:box", { dy: 0.1 }), 1, true, 2.53);
    const box = (scene: SceneData) =>
      (movesOf(scene, 1) as ReadonlyArray<{ on: string }>).filter((move) => move.on === "box");
    expect(box(second)).toEqual([
      { on: "box", do: "move", place: { x: 0.3, y: 0.2 } },
      { on: "box", do: "move", after: 1.9, place: { x: 0.3, y: 0.3 } },
    ]);
    expect(placeAt(second, "box", 0)).toMatchObject({ x: 0.1, y: 0.2 });
    expect(placeAt(second, "box", 1, 1.5)).toMatchObject({ x: 0.3, y: 0.2 });
    expect(placeAt(second, "box", 1, 2.53)).toMatchObject({ x: 0.3, y: 0.3 });
    expect(placeAt(second, "box", 1)).toMatchObject({ x: 0.3, y: 0.3 });
    // Close to where the second move arrives, a drag changes it from its own place and adds none.
    for (const into of [2.8, 2.3, 2.0]) {
      const nearby = applyDrag(second, drag("item:box", { dx: 0.1 }), 1, true, into);
      expect(box(nearby)).toEqual([
        box(second)[0],
        { on: "box", do: "move", after: 1.9, place: { x: 0.4, y: 0.3 } },
      ]);
    }
    // Between the two, it adds a third, which stands between them as it happens between them.
    const between = applyDrag(second, drag("item:box", { dx: -0.05 }), 1, true, 1.5);
    expect(box(between).map((move) => (move as { after?: number }).after)).toEqual([
      undefined,
      0.9,
      1.9,
    ]);
  });

  it("refuses one more move of a thing than a sentence takes", () => {
    const full = [0.6, 1.2, 1.8, 2.4].reduce(
      (scene, into) => applyDrag(scene, drag("item:box", { dx: 0.01 }), 1, true, into),
      canvas,
    );
    expect(movesOf(full, 1)).toHaveLength(5);
    expect(applyDrag(full, drag("item:box", { dx: 0.01 }), 1, true, 3.5)).toBe(full);
  });

  it("records a resize and a turn as a move that has arrived at the playhead", () => {
    const sized = applyDrag(canvas, drag("item:box", { dw: 0.15, turn: 20 }), 1, true, 2);
    expect(item(sized, "box")).toMatchObject({ w: 0.3 });
    expect(movesOf(sized, 1)?.[1]).toEqual({
      on: "box",
      do: "move",
      after: 1.4,
      place: { w: 0.45, h: 0.3, turn: 20 },
    });
  });

  it("records a pulled corner as a new size and, for the far corner, a new place", () => {
    const corner = drag("item:box", { dx: -0.05, dy: -0.05, dw: 0.05, dh: 0.05 });
    const sized = applyDrag(canvas, corner, 1, true, 2);
    expect(movesOf(sized, 1)?.[1]).toMatchObject({ place: { x: 0.05, y: 0.15, w: 0.35, h: 0.35 } });
    // A second pull within the window changes the same move, from the size it gave.
    const again = applyDrag(sized, drag("item:box", { dw: 0.05 }), 1, true, 2.1);
    expect(movesOf(again, 1)).toHaveLength(2);
    expect(movesOf(again, 1)?.[1]).toMatchObject({ place: { w: 0.4, h: 0.35 } });
    expect(placeAt(again, "box", 1)).toMatchObject({ w: 0.4, h: 0.35, x: 0.05 });
    expect(placeAt(again, "box", 0)).toMatchObject({ w: 0.3, h: 0.3, x: 0.1 });
  });

  it("records a colour as a move from the colour at the playhead, and none for code", () => {
    const coloured = recordColor(canvas, ["box", "word"], "good", 1, 2);
    expect(movesOf(coloured, 1)).toEqual([
      { on: "word", do: "enter" },
      { on: "box", do: "move", after: 1.4, place: { color: "good" } },
      { on: "word", do: "move", after: 1.4, place: { color: "good" } },
    ]);
    expect(item(coloured, "box")).not.toHaveProperty("color");
    expect(placeAt(coloured, "box", 1).color).toBe("good");
    expect(placeAt(coloured, "box", 0).color).toBe("ink");
    // The colour it already has then is not a move.
    expect(recordColor(coloured, ["box"], "good", 1, 2.5)).toBe(coloured);
    const code: SceneData = {
      ...canvas,
      items: [{ id: "code", is: "code", x: 0.1, y: 0.1, w: 0.3, h: 0.1, text: "x" }],
    };
    expect(recordColor(code, ["code"], "bad", 1, 2)).toBe(code);
  });

  it("leaves the scene alone when it names nothing of it", () => {
    expect(applyDrag(canvas, drag("block:box", { dx: 0.2 }), 0, false)).toBe(canvas);
    expect(applyDrag(canvas, drag("item:gone", { dx: 0.2 }), 0, false)).toBe(canvas);
  });
});

describe("drawing on a canvas", () => {
  it("adds the item under a free name, there from the start", () => {
    const added = addItem(canvas, { is: "rect", x: 0.5, y: 0.5, w: 0.2, h: 0.2 });
    expect(added?.id).toBe("rect");
    expect(thingsOf(added!.scene)).toHaveLength(3);
    expect(movesOf(added!.scene, 0)).toBeUndefined();
    expect(addItem(added!.scene, { is: "rect", x: 0, y: 0, w: 0.2, h: 0.2 })?.id).toBe("rect2");
  });

  it("gives a click without a drag a size that can be seen", () => {
    const text = addItem(canvas, { is: "text", x: 0.5, y: 0.5, w: 0, h: 0 })!;
    expect(item(text.scene, "text")).toMatchObject({ w: 0.2, h: 0.07, text: "Text" });
    const line = addItem(canvas, { is: "line", x: 0.5, y: 0.5, w: 0, h: 0 })!;
    expect(item(line.scene, "line")).toMatchObject({ w: 0.2, h: 0 });
    // A click near the lower right corner still puts all of it on the picture.
    const code = addItem(canvas, { is: "code", x: 0.9, y: 0.97, w: 0, h: 0 })!;
    expect(item(code.scene, "code")).toMatchObject({ x: 0.6, y: 0.92, w: 0.4, h: 0.08 });
  });

  it("lets it enter at the playhead when it is drawn in a later sentence", () => {
    const added = addItem(canvas, { is: "arrow", x: 0.5, y: 0.5, w: 0.2, h: 0.1 }, 1, 1.234)!;
    expect(movesOf(added.scene, 1)).toContainEqual({ on: "arrow", do: "enter", after: 1.234 });
  });

  it("does nothing to a scene that is not a canvas", () => {
    expect(addItem(blocks, { is: "rect", x: 0, y: 0, w: 0.2, h: 0.2 })).toBeUndefined();
  });

  it("removes an item with its moves, but never the last one", () => {
    const removed = removeThing(canvas, "word");
    expect(thingsOf(removed)).toHaveLength(1);
    expect(movesOf(removed, 1)).toBeUndefined();
    expect(removeThing(removed, "box")).toBe(removed);
  });
});

describe("entrances", () => {
  it("offers drawing to a shape and typing to words only", () => {
    expect(entrancesFor(canvas, "box")).toContain("draw");
    expect(entrancesFor(canvas, "box")).not.toContain("type");
    expect(entrancesFor(canvas, "word")).toContain("type");
    expect(entrancesFor(blocks, "title")).not.toContain("draw");
  });

  it("changes the way in of something that already enters, in its own sentence", () => {
    const typed = applyEntrance(canvas, "item:word", "type", 0);
    expect(movesOf(typed, 1)).toEqual([{ on: "word", do: "enter", how: "type" }]);
    expect(entranceOf(typed, "word")).toBe("type");
    const popped = applyEntrance(typed, "item:word", "pop", 0);
    expect(movesOf(popped, 1)).toEqual([{ on: "word", do: "pop" }]);
  });

  it("lets something that was there from the start enter in the given sentence", () => {
    const drawn = applyEntrance(canvas, "item:box", "draw", 1);
    expect(movesOf(drawn, 1)).toContainEqual({ on: "box", do: "enter", how: "draw" });
    expect(entranceOf(canvas, "box")).toBeUndefined();
  });

  it("refuses an entrance the thing cannot take", () => {
    expect(applyEntrance(canvas, "item:box", "type", 1)).toBe(canvas);
  });
});

describe("the timing of a move", () => {
  it("is set in steps of a twentieth of a second, and zero is left out", () => {
    const later = setMoveAfter(canvas, 1, 0, 0.731);
    expect(movesOf(later, 1)).toEqual([{ on: "word", do: "enter", after: 0.75 }]);
    expect(movesOf(setMoveAfter(later, 1, 0, -2), 1)).toEqual([{ on: "word", do: "enter" }]);
  });

  it("keeps the moves of a thing in the order they happen when a chip passes another", () => {
    const go = (after: number, x: number) => ({ on: "box", do: "move", after, place: { x } });
    const scene: SceneData = {
      ...canvas,
      steps: [
        canvas.steps![0]!,
        { say: "Two.", moves: [go(0.5, 0.2), { on: "word", do: "enter" }, go(1.5, 0.4)] },
      ],
    };
    const passed = retimeMove(scene, 1, 0, 2.03);
    expect(movesOf(passed, 1)).toEqual([go(1.5, 0.4), { on: "word", do: "enter" }, go(2.05, 0.2)]);
    // It never lands on the moment of another: it stops short of it, on the side it came from.
    expect(movesOf(retimeMove(scene, 1, 0, 1.5), 1)).toEqual([
      go(1.45, 0.2),
      { on: "word", do: "enter" },
      go(1.5, 0.4),
    ]);
    expect(movesOf(retimeMove(scene, 1, 2, 0.5), 1)?.[2]).toEqual(go(0.55, 0.4));
    // Other moves are timed as before.
    expect(movesOf(retimeMove(scene, 1, 1, 0.73), 1)?.[1]).toEqual({
      on: "word",
      do: "enter",
      after: 0.75,
    });
  });

  it("puts each chip at the second its move happens, inside its own sentence", () => {
    const program = {
      scenes: [
        { start: 0, duration: 4 },
        { start: 4, duration: 8 },
      ],
      clips: [
        { kind: "voice", start: 0.3, line: 0 },
        { kind: "voice", start: 4.3, line: 1 },
        { kind: "sound", start: 5 },
        { kind: "voice", start: 8, line: 2 },
      ],
    };
    const scenes: SceneData[] = [
      { type: "keyword", text: "x", say: "One." },
      setMoveAfter(canvas, 1, 0, 1.5),
    ];
    expect(stepStarts(program, scenes, 1)).toEqual([4, 8]);
    expect(moveChips(scenes[1]!)).toEqual([
      { step: 1, index: 0, on: "word", does: "enter", after: 1.5, length: 0.4, paced: true },
    ]);
    expect(placedChips(program, scenes)).toEqual([
      {
        scene: 1,
        step: 1,
        index: 0,
        on: "word",
        does: "enter",
        after: 1.5,
        length: 0.4,
        paced: true,
        at: 9.5,
        from: 8,
        until: 11.6,
        lane: 0,
      },
    ]);
    expect(placedChips(undefined, scenes)).toEqual([]);
  });

  it("is as long as its kind unless the move says so, and the usual length is left out", () => {
    const longer = setMoveFor(canvas, 1, 0, 1.23);
    expect(movesOf(longer, 1)).toEqual([{ on: "word", do: "enter", for: 1.25 }]);
    expect(moveChips(longer)[0]).toMatchObject({ length: 1.25, paced: true });
    expect(movesOf(setMoveFor(longer, 1, 0, 0.4), 1)).toEqual([{ on: "word", do: "enter" }]);
    expect(movesOf(setMoveFor(canvas, 1, 0, 99), 1)).toEqual([{ on: "word", do: "enter", for: 3 }]);
  });

  it("puts a chip that would cover another one row down", () => {
    const program = {
      scenes: [{ start: 0, duration: 8 }],
      clips: [
        { kind: "voice", start: 0.3, line: 0 },
        { kind: "voice", start: 4, line: 1 },
      ],
    };
    const crowded: SceneData = {
      ...canvas,
      steps: [
        { say: "One." },
        {
          say: "Two.",
          moves: [
            { on: "word", do: "enter" },
            { on: "box", do: "leave", how: "fade", after: 0.1 },
            { on: "box", do: "dim", after: 2 },
          ],
        },
      ],
    };
    const chips = placedChips(program, [crowded], 100);
    expect(chips.map((chip) => [chip.does, chip.lane])).toEqual([
      ["enter", 0],
      ["fade out", 1],
      ["dim", 0],
    ]);
    expect(laneCount(chips)).toBe(2);
    // Four at one moment stand in four rows, and the row grows to hold them.
    const four: SceneData = {
      ...canvas,
      steps: [
        { say: "One." },
        {
          say: "Two.",
          moves: [
            { on: "word", do: "enter" },
            { on: "box", do: "dim" },
            { on: "word", do: "bright" },
            { on: "box", do: "pop" },
          ],
        },
      ],
    };
    const stacked = placedChips(program, [four], 100);
    expect(stacked.map((chip) => chip.lane)).toEqual([0, 1, 2, 3]);
    expect(laneCount(stacked)).toBe(4);
    expect(laneCount([])).toBe(2);
  });
});

describe("a way out", () => {
  it("adds a leave in the given sentence, and changes the way of one that is there", () => {
    const faded = applyExit(canvas, "item:box", "fade", 1);
    expect(movesOf(faded, 1)).toContainEqual({ on: "box", do: "leave", how: "fade" });
    expect(exitOf(faded, "box")).toBe("fade");
    const drawn = applyExit(faded, "item:box", "draw", 0);
    expect(movesOf(drawn, 1)).toContainEqual({ on: "box", do: "leave", how: "draw" });
    expect(movesOf(drawn, 0)).toBeUndefined();
  });

  it("is taken away again by the way it already has", () => {
    const faded = applyExit(canvas, "item:box", "fade", 1);
    expect(applyExit(faded, "item:box", "fade", 1)).toEqual(canvas);
    expect(exitOf(canvas, "box")).toBeUndefined();
  });

  it("refuses a way the thing cannot take", () => {
    expect(applyExit(canvas, "item:box", "type", 1)).toBe(canvas);
  });

  it("never leaves before the thing comes in: it leaves once it has arrived", () => {
    // `word` enters in sentence 2; the playhead stands in sentence 1.
    const out = applyExit(canvas, "item:word", "fade", 0);
    expect(movesOf(out, 0)).toBeUndefined();
    expect(movesOf(out, 1)).toEqual([
      { on: "word", do: "enter" },
      { on: "word", do: "leave", how: "fade", after: 0.4 },
    ]);
    // Swapped in by another item, it leaves after the swap.
    const swapped: SceneData = {
      ...canvas,
      steps: [
        { say: "One." },
        { say: "Two.", moves: [{ on: "box", do: "swap", with: "word", after: 1 }] },
      ],
    };
    expect(entranceAt(swapped, "word")).toEqual({ step: 1, after: 1, length: 0.55 });
    expect(movesOf(applyExit(swapped, "item:word", "fade", 0), 1)).toContainEqual({
      on: "word",
      do: "leave",
      how: "fade",
      after: 1.55,
    });
    // In a later sentence than the entrance, it leaves where the playhead is.
    const later = { ...canvas, steps: [...canvas.steps!, { say: "Three." }] };
    expect(movesOf(applyExit(later, "item:word", "fade", 2), 2)).toEqual([
      { on: "word", do: "leave", how: "fade" },
    ]);
  });
});

describe("the transition of a scene", () => {
  it("is named in `into`, and a hard cut leaves the key out", () => {
    const pushed = setInto(canvas, "push");
    expect(pushed["into"]).toBe("push");
    expect(setInto(pushed, "")).toEqual(canvas);
  });
});

describe("several things selected on the picture", () => {
  it("are the pick first, then the others that are still things of the scene", () => {
    expect(selectedPlaces(canvas, "item:word", ["item:box", "item:word", "item:gone"])).toEqual([
      "item:word",
      "item:box",
    ]);
    // Nothing is selected while nothing of the scene is picked.
    expect(selectedPlaces(canvas, undefined, ["item:box"])).toEqual([]);
    expect(selectedPlaces(canvas, "block:title", ["item:box"])).toEqual([]);
  });

  it("take a thing in, or out again when it is there", () => {
    expect(toggled(["item:box"], "item:word")).toEqual(["item:box", "item:word"]);
    expect(toggled(["item:box", "item:word"], "item:box")).toEqual(["item:word"]);
  });

  it("move together, as one change of the scene", () => {
    const moved = applyDrags(canvas, ["item:box", "item:word"], drag("", { dy: 0.1 }), 0, false);
    expect(item(moved, "box")).toMatchObject({ x: 0.1, y: 0.3 });
    expect(item(moved, "word")).toMatchObject({ x: 0.5, y: 0.6 });
    // Recorded, each gets a move of its own in that sentence.
    const keyed = applyDrags(canvas, ["item:box", "item:word"], drag("", { dx: 0.1 }), 1, true);
    expect(movesOf(keyed, 1)).toContainEqual({ on: "box", do: "move", place: { x: 0.2, y: 0.2 } });
    expect(movesOf(keyed, 1)).toContainEqual({ on: "word", do: "move", place: { x: 0.6, y: 0.5 } });
  });

  it("are pushed by a single pixel without it being rounded away", () => {
    const pushed = applyDrag(canvas, drag("item:box", { dx: 1 / 1920, dy: 1 / 1080 }), 0, false);
    expect(item(pushed, "box")).toMatchObject({ x: 0.1005, y: 0.2009 });
  });

  it("are removed together, but the last one of the scene stays", () => {
    expect(thingsOf(removeThings(canvas, ["box"]))).toHaveLength(1);
    expect(thingsOf(removeThings(canvas, ["box", "word"])).map((each) => each.id)).toEqual([
      "word",
    ]);
  });
});

describe("copying items", () => {
  it("copies the items the places name, in the order of the canvas", () => {
    expect(itemsAt(canvas, ["item:word", "item:box"]).map((each) => each.id)).toEqual([
      "box",
      "word",
    ]);
    expect(itemsAt(blocks, ["block:title"])).toEqual([]);
  });

  it("pastes them a little away, under fresh ids, there from the start", () => {
    const pasted = pasteItems(canvas, itemsAt(canvas, ["item:box", "item:word"]))!;
    expect(pasted.ids).toEqual(["box2", "word2"]);
    expect(item(pasted.scene, "box2")).toEqual({
      id: "box2",
      is: "rect",
      x: 0.14,
      y: 0.24,
      w: 0.3,
      h: 0.3,
    });
    expect(item(pasted.scene, "word2")).toMatchObject({ text: "Hi", x: 0.5 + PASTE_OFFSET });
    expect(movesOf(pasted.scene, 1)).toEqual([{ on: "word", do: "enter" }]);
    // Pasted again, the copy of a copy gets the next free number.
    expect(pasteItems(pasted.scene, itemsAt(pasted.scene, ["item:box2"]))?.ids).toEqual(["box3"]);
  });

  it("lands on the other side when the copy would leave the picture", () => {
    const edge = pasteItems(canvas, [
      { id: "corner", is: "rect", x: 0.8, y: 0.8, w: 0.2, h: 0.2 },
    ])!;
    expect(item(edge.scene, "corner")).toMatchObject({ x: 0.76, y: 0.76 });
    // As wide as the picture, it cannot go either way, so it stays inside it.
    const wide = pasteItems(canvas, [{ id: "band", is: "rect", x: 0, y: 0.1, w: 1, h: 0.1 }])!;
    expect(item(wide.scene, "band")).toMatchObject({ x: 0, y: 0.14 });
  });

  it("gives a copy the entrance of what it copies, at the same moment", () => {
    const later: SceneData = {
      ...canvas,
      steps: [
        { say: "One." },
        {
          say: "Two.",
          moves: [
            { on: "word", do: "enter", how: "type", after: 0.5 },
            { on: "word", do: "swap", with: "box", how: "push", after: 1 },
          ],
        },
      ],
    };
    const copied = pasteItems(
      later,
      itemsAt(later, ["item:box", "item:word"]),
      PASTE_OFFSET,
      later,
    )!;
    expect(movesOf(copied.scene, 1)).toEqual([
      { on: "word", do: "enter", how: "type", after: 0.5 },
      { on: "word", do: "swap", with: "box", how: "push", after: 1 },
      { on: "box2", do: "enter", how: "fade", after: 1 },
      { on: "word2", do: "enter", how: "type", after: 0.5 },
    ]);
    // Without the scene it came from, a copy is there from the start.
    expect(movesOf(pasteItems(later, itemsAt(later, ["item:word"]))!.scene, 1)).toHaveLength(2);
  });

  it("pastes only what fits on the canvas, and nothing into a full one", () => {
    const many = Array.from({ length: 11 }, (_, n) => ({
      id: `r${n}`,
      is: "rect",
      x: 0.1,
      y: 0.1,
      w: 0.1,
      h: 0.1,
    }));
    const pasted = pasteItems(canvas, many)!;
    expect(thingsOf(pasted.scene)).toHaveLength(12);
    expect(pasted.ids).toHaveLength(10);
    expect(pasteItems(pasted.scene, many)).toBeUndefined();
    expect(pasteItems(blocks, many)).toBeUndefined();
  });
});

describe("the order of items on a canvas", () => {
  const four: SceneData = {
    type: "canvas",
    items: ["a", "b", "c", "d"].map((id) => ({ id, is: "rect", x: 0, y: 0, w: 0.1, h: 0.1 })),
  };
  const ids = (scene: SceneData) => thingsOf(scene).map((each) => each.id);

  it("brings items forward and sends them backward one step, keeping their own order", () => {
    expect(ids(reorderItems(four, ["b"], "forward"))).toEqual(["a", "c", "b", "d"]);
    expect(ids(reorderItems(four, ["a", "b"], "forward"))).toEqual(["c", "a", "b", "d"]);
    expect(ids(reorderItems(four, ["a", "c"], "forward"))).toEqual(["b", "a", "d", "c"]);
    expect(ids(reorderItems(four, ["c", "d"], "backward"))).toEqual(["a", "c", "d", "b"]);
    expect(ids(reorderItems(four, ["b", "d"], "backward"))).toEqual(["b", "a", "d", "c"]);
  });

  it("takes items to the front or the back together, in the order they had", () => {
    expect(ids(reorderItems(four, ["c", "a"], "front"))).toEqual(["b", "d", "a", "c"]);
    expect(ids(reorderItems(four, ["d", "b"], "back"))).toEqual(["b", "d", "a", "c"]);
  });

  it("returns the same scene when nothing can go further, or it is no canvas", () => {
    expect(reorderItems(four, ["c", "d"], "forward")).toBe(four);
    expect(reorderItems(four, ["c", "d"], "front")).toBe(four);
    expect(reorderItems(four, ["a"], "backward")).toBe(four);
    expect(reorderItems(four, ["gone"], "front")).toBe(four);
    expect(reorderItems(blocks, ["title"], "front")).toBe(blocks);
  });
});

describe("lining up items on a canvas", () => {
  const board: SceneData = {
    type: "canvas",
    items: [
      { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.2, h: 0.2 },
      { id: "dot", is: "ellipse", x: 0.5, y: 0.6, w: 0.1, h: 0.1, turn: 30 },
      // A line drawn from right to left: its box runs from 0.4 to 0.7.
      { id: "line", is: "line", x: 0.7, y: 0.3, w: -0.3, h: 0 },
      { id: "word", is: "text", x: 0.8, y: 0.1, w: 0.1, h: 0.05, text: "Hi" },
    ],
  };
  const at = (scene: SceneData) =>
    Object.fromEntries(thingsOf(scene).map((each) => [each.id, [each["x"], each["y"]]]));

  it("lines one item up with the picture", () => {
    expect(at(alignItems(board, ["box"], "right"))["box"]).toEqual([0.8, 0.2]);
    expect(at(alignItems(board, ["box"], "middle"))["box"]).toEqual([0.1, 0.4]);
    expect(at(alignItems(board, ["box"], "center"))["box"]).toEqual([0.4, 0.2]);
  });

  it("lines several up with the box around them all, a line by the box of its ends", () => {
    const left = at(alignItems(board, ["box", "line", "dot"], "left"));
    expect(left["box"]).toEqual([0.1, 0.2]);
    expect(left["dot"]).toEqual([0.1, 0.6]);
    // The line keeps its direction: its far end moves to the edge.
    expect(left["line"]).toEqual([0.4, 0.3]);
    const bottom = at(alignItems(board, ["box", "dot"], "bottom"));
    expect(bottom["box"]).toEqual([0.1, 0.5]);
    expect(bottom["dot"]).toEqual([0.5, 0.6]);
    // A turned item lines up by its box before the turn, and keeps its turn.
    expect(thingsOf(alignItems(board, ["box", "dot"], "top"))[1]).toMatchObject({
      y: 0.2,
      turn: 30,
    });
  });

  it("changes only the items it moves, and nothing when they already line up", () => {
    const aligned = alignItems(board, ["box", "dot"], "left");
    expect(thingsOf(aligned)[2]).toBe(thingsOf(board)[2]);
    expect(alignItems(aligned, ["box", "dot"], "left")).toBe(aligned);
    expect(alignItems(board, [], "left")).toBe(board);
    expect(alignItems(blocks, ["title"], "left")).toBe(blocks);
  });

  it("spreads three or more items so the gaps between them are the same", () => {
    const spread = at(distributeItems(board, ["box", "dot", "word"], "x"));
    // From 0.1 to 0.9 with 0.4 of boxes: two gaps of 0.2.
    expect(spread["box"]).toEqual([0.1, 0.2]);
    expect(spread["dot"]).toEqual([0.5, 0.6]);
    expect(spread["word"]).toEqual([0.8, 0.1]);
    const tall = at(distributeItems(board, ["box", "dot", "word"], "y"));
    // In height: the word (0.1 to 0.15) is first, the dot (0.6 to 0.7) last.
    expect(tall["word"]).toEqual([0.8, 0.1]);
    expect(tall["box"]).toEqual([0.1, 0.275]);
    expect(tall["dot"]).toEqual([0.5, 0.6]);
    expect(distributeItems(board, ["box", "dot"], "x")).toBe(board);
  });
});

describe("given the camera over a scene", () => {
  const scene: SceneData = { type: "keyword", text: "ref()", say: "One." };
  const still = { place: "camera", dx: 0, dy: 0, dw: 0, dh: 0, turn: 0 };

  it("should move its middle with a drag, from where the video puts it", () => {
    const moved = applyCameraDrag(scene, { size: "large" }, { ...still, dx: -0.5, dy: -0.5 });
    expect(moved["camera"]).toEqual({ size: "large", x: 0.36, y: 0.26, mask: "circle" });
  });

  it("should make it large when a corner is pulled out, and keep it inside the picture", () => {
    const moved = applyCameraDrag(scene, undefined, { ...still, dx: 0.5, dw: 0.1, dh: 0.1 });
    expect(moved["camera"]).toMatchObject({ size: "large", x: 1 });
  });

  it("should pick a size and a shape in the inspector, keeping a dragged place", () => {
    const placed = { ...scene, camera: { x: 0.2, y: 0.3 } };
    const next = setCamera(placed, "large round");
    expect(next["camera"]).toEqual({ x: 0.2, y: 0.3, size: "large", mask: "round" });
    expect(cameraChoice(next)).toBe("large round");
    expect(cameraChoice(setCamera(next, "off"))).toBe("off");
    expect(setCamera(next, "")["camera"]).toBeUndefined();
    expect(cameraChoice(setCamera(scene, "full"))).toBe("full");
  });
});

describe("a drag recorded with its route", () => {
  // An L: right by 0.3 in the first second, down by 0.2 in the next, sampled 30 times a second.
  const L = [
    ...Array.from({ length: 31 }, (_, f) => ({ t: f / 30, dx: (0.3 * f) / 30, dy: 0 })),
    ...Array.from({ length: 30 }, (_, f) => ({
      t: 1 + (f + 1) / 30,
      dx: 0.3,
      dy: (0.2 * (f + 1)) / 30,
    })),
  ];
  const end = drag("item:box", { dx: 0.3, dy: 0.2 });

  it("follows the hand: one move a leg, leaving and arriving when the hand did", () => {
    const routed = applyRoute(canvas, ["item:box"], end, L, 1, 0.5);
    expect(movesOf(routed, 1)).toEqual([
      { on: "word", do: "enter" },
      { on: "box", do: "move", after: 0.5, for: 1, place: { x: 0.4, y: 0.2 } },
      { on: "box", do: "move", after: 1.5, for: 1, place: { x: 0.4, y: 0.4 } },
    ]);
    // The item itself stays where it was.
    expect(item(routed, "box")).toMatchObject({ x: 0.1, y: 0.2 });
  });

  it("takes the place of the moves that started during the drag, and keeps the others", () => {
    const busy: SceneData = {
      ...canvas,
      steps: [
        { say: "One." },
        {
          say: "Two.",
          moves: [
            { on: "box", do: "move", after: 0.1, place: { x: 0.2 } },
            { on: "box", do: "move", after: 2, place: { x: 0.9 } },
            { on: "box", do: "move", after: 4, place: { y: 0.6 } },
            { on: "box", do: "move", after: 5, place: { y: 0.7 } },
          ],
        },
      ],
    };
    // Three moves stay, so the route has room for one leg only: straight to where it was let go,
    // from where the move before the drag took the box.
    expect(movesOf(applyRoute(busy, ["item:box"], end, L, 1, 1.5), 1)).toEqual([
      { on: "box", do: "move", after: 0.1, place: { x: 0.2 } },
      { on: "box", do: "move", after: 1.5, for: 2, place: { x: 0.5, y: 0.4 } },
      { on: "box", do: "move", after: 4, place: { y: 0.6 } },
      { on: "box", do: "move", after: 5, place: { y: 0.7 } },
    ]);
  });

  it("adds nothing to a sentence that already moves the thing as often as it may", () => {
    const full: SceneData = {
      ...canvas,
      steps: [
        { say: "One." },
        {
          say: "Two.",
          moves: [3, 4, 5, 6].map((after) => ({ on: "box", do: "move", after, place: { x: 0.2 } })),
        },
      ],
    };
    expect(applyRoute(full, ["item:box"], end, L, 1, 0.5)).toBe(full);
  });

  it("keeps every move inside the times the rules allow", () => {
    const late = movesOf(applyRoute(canvas, ["item:box"], end, L, 1, 9.5), 1) as ReadonlyArray<{
      after?: number;
      for?: number;
    }>;
    expect(late.slice(1).map((move) => [move.after, move.for])).toEqual([
      [9.5, 1],
      [10, 1.5],
    ]);
    for (const move of late.slice(1)) {
      expect(move.after).toBeLessThanOrEqual(LIMITS.moveAfter);
      expect(move.for).toBeGreaterThanOrEqual(LIMITS.moveFor[0]!);
      expect(move.for).toBeLessThanOrEqual(LIMITS.moveFor[1]!);
    }
  });

  it("moves everything dragged together along the same route", () => {
    const both = applyRoute(canvas, ["item:box", "item:word"], end, L, 1, 0.5);
    const word = (movesOf(both, 1) as ReadonlyArray<{ on: string; do: string; place?: unknown }>)
      .filter((move) => move.on === "word" && move.do === "move")
      .map((move) => move.place);
    expect(word).toEqual([
      { x: 0.8, y: 0.5 },
      { x: 0.8, y: 0.7 },
    ]);
  });

  it("is a plain drag where a drag does not become a move, or one leg near a move", () => {
    // At the very start of the first sentence the thing itself moves.
    expect(applyRoute(canvas, ["item:box"], end, L, 0, 0)).toEqual(
      applyDrags(canvas, ["item:box"], end, 0, true, 0),
    );
    // One straight leg right where a move arrives changes that move.
    const moved = applyDrag(canvas, drag("item:box", { dx: 0.2 }), 1, true, 1);
    const straight = L.slice(0, 31).map((s) => ({ ...s, t: s.t / 2 }));
    expect(applyRoute(moved, ["item:box"], drag("item:box", { dx: 0.1 }), straight, 1, 1)).toEqual(
      applyDrag(moved, drag("item:box", { dx: 0.1 }), 1, true, 1),
    );
  });
});
