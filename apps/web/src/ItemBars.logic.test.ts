import { checkVideo } from "@sketchcast/core/rules";
import type { Video } from "@sketchcast/core/types";
import { describe, expect, it } from "vite-plus/test";

import type { SceneData } from "./domain/Draft.ts";
import { barsOf, momentOf, readoutOf, retimeEdge, settle, type Bar } from "./ItemBars.logic.ts";
import { blocks, board, timing } from "./Layers.cases.ts";
import { stage } from "./ItemBars.cases.ts";
import type { HandMove } from "./Place.logic.ts";

// The sentences start at 10, 14 and 18 seconds into the video, and the scene ends at 22.
const barOf = (scene: SceneData, id: string, picked?: string): Bar => {
  const found = barsOf(scene, timing, picked).find((bar) => bar.id === id);
  if (found === undefined) throw new Error(`no bar for ${id}`);
  return found;
};
const movesOf = (scene: SceneData) =>
  (scene.steps ?? []).map((step) => (step["moves"] ?? []) as ReadonlyArray<HandMove>);

// What the check says about a scene, as the only scene of a video.
const problemsOf = (scene: SceneData) =>
  checkVideo({ title: "Bars", parts: [{ name: "Part", scenes: [scene] }] } as unknown as Video);

describe("barsOf", () => {
  it("runs a thing there from the start from the scene's start to its end", () => {
    const bar = barOf(stage, "box");
    expect(bar.spans).toHaveLength(1);
    const [span] = bar.spans;
    expect(span).toMatchObject({
      start: 10,
      in: { says: "from the start", length: 0, step: undefined },
    });
    // It leaves a second into the third sentence, and a plain leave takes 0.3 s.
    expect(span?.out).toMatchObject({ at: 19, length: 0.3, step: 2, index: 1, says: "leave" });
    expect(span?.end).toBeCloseTo(19.3);
    expect(bar.name).toBe("box: on from sentence 1 to sentence 3 at 1.00 s");
  });

  it("starts a thing that enters in a later sentence where its way in begins", () => {
    const [span] = barOf(stage, "word").spans;
    expect(span?.in).toMatchObject({ at: 14.5, length: 0.4, step: 1, index: 0, says: "enter" });
    expect(span?.end).toBe(22);
    expect(span?.out).toMatchObject({ says: "until the end", length: 0, handle: 22 });
    expect(barOf(stage, "word").name).toBe("word: on from sentence 2 at 0.50 s to the end");
  });

  it("starts a pop at its second, with the length of a pop as its cap", () => {
    const [span] = barOf(stage, "dot").spans;
    expect(span?.in).toMatchObject({ at: 18, length: 0.38, says: "pop" });
    const [bad] = barOf(blocks, "bad").spans;
    expect([bad?.start, bad?.in.says, bad?.out.at]).toEqual([10, "pop", 18]);
  });

  it("ends a thing swapped for another where the other one begins", () => {
    const small = barOf(board, "small").spans[0]!;
    const big = barOf(board, "big").spans[0]!;
    expect(small.out).toMatchObject({ at: 14, length: 0.8, says: "swapped for big" });
    expect(big.in).toMatchObject({ at: 14, length: 0.8, says: "swapped in for small" });
    expect(small.end).toBeCloseTo(14.8);
    // The big one goes out drawn, 1.4 s into the last sentence.
    expect(big.out).toMatchObject({ at: 19.4, length: 0.45, says: "draw out" });
  });

  it("marks the moves inside a bar at their seconds, and marks the picked one", () => {
    expect(barOf(stage, "box").marks).toEqual([
      { at: 15, does: "move" },
      { at: 18.5, does: "dim" },
    ]);
    expect(barOf(stage, "box", "item:box:text").picked).toBe(true);
    expect(barOf(stage, "word", "item:box").picked).toBe(false);
  });

  it("lets an end go no further than the thing's other end", () => {
    const big = barOf(board, "big").spans[0]!;
    // Its way out may start once it has come in whole: 14 + 0.8, and its handle is 0.45 later.
    expect(big.out.lo).toBeCloseTo(15.25);
    expect(big.out.hi).toBe(22);
    // The swap waits for the small one to be there and leaves the big one time to come in.
    expect(big.in.lo).toBe(10);
    expect(big.in.hi).toBeCloseTo(19.4 - 0.8);
  });
});

describe("retimeEdge", () => {
  it("is checked by the rules, which see a broken scene", () => {
    const broken: SceneData = {
      ...stage,
      steps: [{ say: "One.", moves: [{ on: "nobody", do: "enter" }] }],
    };
    expect(problemsOf(stage)).toEqual([]);
    expect(problemsOf(broken)).not.toEqual([]);
  });

  it("moves a way in later inside its own sentence", () => {
    const next = retimeEdge(stage, timing, "word", "in", 0, 15.25);
    expect(movesOf(next)[1]).toEqual([
      { on: "word", do: "enter", after: 1.25 },
      { on: "box", do: "move", place: { x: 0.3 }, after: 1 },
    ]);
  });

  it("moves a way in across a sentence boundary, with after counted from that sentence", () => {
    const next = retimeEdge(stage, timing, "word", "in", 0, 18.6);
    expect(movesOf(next)[1]).toEqual([{ on: "box", do: "move", place: { x: 0.3 }, after: 1 }]);
    expect(movesOf(next)[2]).toContainEqual({ on: "word", do: "enter", after: 0.6 });
    expect(problemsOf(next)).toEqual([]);
  });

  it("takes a plain way in away when it is dragged to the scene's start", () => {
    const next = retimeEdge(stage, timing, "word", "in", 0, 10);
    expect(
      movesOf(next)
        .flat()
        .some((move) => move.on === "word"),
    ).toBe(false);
    expect(barOf(next, "word").spans[0]?.in.says).toBe("from the start");
    expect(problemsOf(next)).toEqual([]);
  });

  it("keeps a pop or a way of its own at the start of the first sentence", () => {
    const popped = retimeEdge(stage, timing, "dot", "in", 0, 10);
    expect(movesOf(popped)[0]).toEqual([{ on: "dot", do: "pop" }]);
    const zooming: SceneData = {
      ...stage,
      steps: [
        stage.steps![0]!,
        { say: "Two.", moves: [{ on: "word", do: "enter", how: "zoom", after: 0.4 }] },
        stage.steps![2]!,
      ],
    };
    const next = retimeEdge(zooming, timing, "word", "in", 0, 10);
    expect(movesOf(next)[0]).toEqual([{ on: "word", do: "enter", how: "zoom" }]);
    expect(problemsOf(next)).toEqual([]);
  });

  it("takes a way out away when it is dragged to the scene's end", () => {
    const next = retimeEdge(stage, timing, "box", "out", 0, 22);
    expect(movesOf(next)[2]).toEqual([
      { on: "dot", do: "pop" },
      { on: "box", do: "dim", after: 0.5 },
    ]);
    expect(barOf(next, "box").spans[0]?.end).toBe(22);
  });

  it("makes a leave when the end of a thing there until the end is dragged back", () => {
    // The handle is where the way out ends: a plain leave takes 0.3 s, so it starts at 15.7.
    const next = retimeEdge(stage, timing, "word", "out", 0, 16);
    expect(movesOf(next)[1]).toContainEqual({ on: "word", do: "leave", after: 1.7 });
    expect(problemsOf(next)).toEqual([]);
  });

  it("makes an enter when the start of a thing there from the start is dragged later", () => {
    const next = retimeEdge(stage, timing, "box", "in", 0, 12);
    expect(movesOf(next)[0]).toEqual([{ on: "box", do: "enter", after: 2 }]);
    // Its moves stay in their sentences.
    expect(movesOf(next)[1]).toContainEqual({ on: "box", do: "move", place: { x: 0.3 }, after: 1 });
    expect(movesOf(next)[2]).toContainEqual({ on: "box", do: "dim", after: 0.5 });
  });

  it("stops a way in short of the thing's way out, and a way out after its way in", () => {
    const late = retimeEdge(board, timing, "big", "out", 0, 12);
    // Once in whole at 14.8, inside the second sentence.
    expect(movesOf(late)[1]).toContainEqual({ on: "big", do: "leave", how: "draw", after: 0.8 });
    expect(movesOf(late)[2]).toEqual([{ on: "old", do: "swap", with: "new", how: "push" }]);
    const leaving: SceneData = {
      ...stage,
      steps: [
        ...stage.steps!.slice(0, 2),
        { say: "Three.", moves: [{ on: "word", do: "leave", after: 1 }] },
      ],
    };
    const early = retimeEdge(leaving, timing, "word", "in", 0, 21);
    // It has to be in whole before it goes at 19: 19 - 0.4.
    expect(movesOf(early)[2]).toEqual([
      { on: "word", do: "leave", after: 1 },
      { on: "word", do: "enter", after: 0.6 },
    ]);
  });

  it("moves a swap with both of its things when the shared end is dragged", () => {
    const next = retimeEdge(board, timing, "big", "in", 0, 15);
    expect(movesOf(next)[1]).toEqual([
      { on: "small", do: "swap", with: "big", how: "morph", for: 0.8, after: 1 },
    ]);
    expect(barOf(next, "small").spans[0]?.end).toBeCloseTo(15.8);
    expect(barOf(next, "big").spans[0]?.start).toBe(15);
    expect(problemsOf(next)).toEqual([]);
  });

  it("leaves the scene as it was for a drop where the end already is", () => {
    expect(retimeEdge(stage, timing, "word", "in", 0, 14.5)).toBe(stage);
    expect(retimeEdge(stage, timing, "word", "out", 0, 22)).toBe(stage);
    expect(retimeEdge(stage, timing, "nothing", "in", 0, 12)).toBe(stage);
  });
});

describe("momentOf, settle and readoutOf", () => {
  it("puts a second at the end of a sentence into the next one when that is nearer", () => {
    expect(momentOf(timing, 13.9)).toEqual({ step: 1, after: 0 });
    expect(momentOf(timing, 13.65)).toEqual({ step: 0, after: 3.6 });
    expect(momentOf(timing, 9)).toEqual({ step: 0, after: 0 });
  });

  it("lands a handle on a sentence's start within a few pixels, and inside its limits", () => {
    const edge = { side: "in" as const, lo: 10, hi: 21, takes: 0.4 };
    // 22 pixels a second: 0.2 s is 4.4 pixels.
    expect(settle(edge, timing, 22, 14.2)).toBe(14);
    expect(settle(edge, timing, 22, 14.5)).toBe(14.5);
    expect(settle(edge, timing, 22, 30)).toBe(21);
    // A way out lands where its move starts with the sentence.
    expect(settle({ ...edge, side: "out" }, timing, 22, 18.5)).toBe(18.4);
  });

  it("says where the move of a dragged end would be", () => {
    expect(readoutOf({ side: "in", takes: 0.4 }, timing, 15.25)).toBe("S2 +1.25 s");
    expect(readoutOf({ side: "in", takes: 0.4 }, timing, 10)).toBe("scene start");
    expect(readoutOf({ side: "out", takes: 0.3 }, timing, 22)).toBe("scene end");
    expect(readoutOf({ side: "out", takes: 0.3 }, timing, 19.3)).toBe("S3 +1.00 s");
  });
});
