import { describe, expect, it } from "vite-plus/test";

import type { SceneData } from "./domain/Draft.ts";
import { board, card } from "./Transitions.cases.ts";
import { activeOf, applyCard, blockedOf, cardsOf } from "./Transitions.logic.ts";

const movesOf = (scene: { steps?: ReadonlyArray<unknown> }, step: number) =>
  (scene.steps?.[step] as { moves?: ReadonlyArray<unknown> } | undefined)?.moves;
const find = (group: "scene" | "in" | "out" | "swap", how: string) =>
  cardsOf(group).find((each) => each.how === how)!;

describe("the cards of the transitions panel", () => {
  it("offers a hard cut between scenes, a pop only on the way in, and three swaps", () => {
    expect(cardsOf("scene").map((each) => each.how)).toContain("cut");
    expect(cardsOf("in").map((each) => each.how)).toContain("pop");
    expect(cardsOf("out").map((each) => each.how)).not.toContain("pop");
    expect(cardsOf("swap").map((each) => each.how)).toEqual(["dissolve", "push", "morph", "shift"]);
  });

  it("says why a card cannot be picked", () => {
    expect(blockedOf(card, 0, undefined, "scene", find("scene", "fade"))).toContain("first scene");
    expect(blockedOf(card, 1, undefined, "scene", find("scene", "fade"))).toBeUndefined();
    expect(blockedOf(card, 1, undefined, "in", find("in", "fade"))).toContain("blocks scene");
    expect(blockedOf(board, 1, undefined, "in", find("in", "fade"))).toContain("Click something");
    expect(blockedOf(board, 1, "item:box", "in", find("in", "type"))).toContain("words");
    expect(blockedOf(board, 1, "item:word:text", "out", find("out", "draw"))).toContain("shape");
    expect(blockedOf(board, 1, "item:word:text", "in", find("in", "type"))).toBeUndefined();
    expect(blockedOf(board, 1, "item:box", "swap", find("swap", "morph"))).toBeUndefined();
  });

  it("offers a shift only between two texts or two pieces of code", () => {
    expect(blockedOf(board, 1, "item:box", "swap", find("swap", "shift"))).toContain(
      "two texts or two pieces of code",
    );
    const texts: SceneData = {
      ...board,
      items: [
        { id: "old", is: "text", x: 0.1, y: 0.1, w: 0.2, h: 0.08, text: "one take" },
        { id: "new", is: "text", x: 0.1, y: 0.3, w: 0.2, h: 0.08, text: "ten takes" },
      ],
      steps: [{ say: "One." }, { say: "Two." }],
    };
    expect(blockedOf(texts, 1, "item:old:text", "swap", find("swap", "shift"))).toBeUndefined();
    expect(movesOf(applyCard(texts, 1, "item:old:text", "swap", "shift", 1), 1)).toEqual([
      { on: "old", do: "swap", with: "new", how: "shift" },
    ]);
    // A shape cannot be shifted, so the card leaves the scene as it is.
    expect(applyCard(board, 1, "item:box", "swap", "shift", 1)).toBe(board);
  });

  it("knows which card is on", () => {
    expect(activeOf(board, undefined, "scene")).toBe("push");
    expect(activeOf(card, undefined, "scene")).toBe("cut");
    expect(activeOf(board, "item:word:text", "in")).toBe("type");
    expect(activeOf(board, "item:box", "out")).toBeUndefined();
  });
});

describe("picking a card", () => {
  it("sets the transition of the scene, and a hard cut takes it away", () => {
    expect(applyCard(card, 1, undefined, "scene", "wipe", 0)["into"]).toBe("wipe");
    expect(applyCard(board, 1, undefined, "scene", "cut", 0)["into"]).toBeUndefined();
    expect(applyCard(card, 0, undefined, "scene", "wipe", 0)).toBe(card);
  });

  it("gives the selected thing a way in or out in the sentence under the playhead", () => {
    const faded = applyCard(board, 1, "item:box", "in", "fade", 1);
    expect(movesOf(faded, 1)).toContainEqual({ on: "box", do: "enter", how: "fade" });
    const gone = applyCard(board, 1, "item:box", "out", "draw", 1);
    expect(movesOf(gone, 1)).toContainEqual({ on: "box", do: "leave", how: "draw" });
    expect(applyCard(board, 1, "item:box", "in", "type", 1)).toBe(board);
  });

  it("swaps a thing with the one after it, and the same card takes the swap away", () => {
    const swapped = applyCard(board, 1, "item:box", "swap", "morph", 1);
    expect(movesOf(swapped, 1)).toContainEqual({
      on: "box",
      do: "swap",
      with: "word",
      how: "morph",
    });
    expect(activeOf(swapped, "item:box", "swap")).toBe("morph");
    expect(applyCard(swapped, 1, "item:box", "swap", "morph", 1)).toEqual(board);
    // The last item gives way to the one before it.
    expect(movesOf(applyCard(board, 1, "item:word", "swap", "push", 0), 0)).toEqual([
      { on: "word", do: "swap", with: "box", how: "push" },
    ]);
  });
});
