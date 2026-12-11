import { describe, expect, it } from "vite-plus/test";

import type { SceneData } from "./domain/Draft.ts";
import {
  moveSentence,
  transcriptTokens,
  mergeSentence,
  splitSentence,
  sentenceAt,
  sentenceEditOf,
  withSentence,
} from "./Outline.logic.ts";

const parts: ReadonlyArray<{ readonly scenes: ReadonlyArray<SceneData> }> = [
  { scenes: [{ type: "statement", text: "A", say: "One." }] },
  {
    scenes: [{ type: "blocks", blocks: [], steps: [{ say: "Try it." }, { say: "So I ship it." }] }],
  },
];

it("maps spoken words through punctuation and playback speed without changing the script", () => {
  const tokens = transcriptTokens(
    "One,  then two!",
    [
      { word: "one", at: 0 },
      { word: "two", at: 1 },
    ],
    4,
    2,
  );
  expect(tokens.map((token) => token.text).join("")).toBe("One,  then two!");
  expect(tokens.map((token) => token.at)).toEqual([4, undefined, undefined, undefined, 4.5]);
});

describe("sentenceAt", () => {
  it("finds a sentence by its scene across the parts", () => {
    expect(sentenceAt(parts, 1, 1)).toBe("So I ship it.");
    expect(sentenceAt(parts, 0, 0)).toBe("One.");
    expect(sentenceAt(parts, 2, 0)).toBeUndefined();
  });
});

describe("sentenceEditOf", () => {
  const editing = (text: string) => ({ scene: 1, sentence: 1, text });

  it("saves a changed sentence, without the spaces around it", () => {
    expect(sentenceEditOf(editing("  So I ship it today. "), parts)).toEqual(
      editing("So I ship it today."),
    );
  });

  it("saves nothing when the sentence is the same, emptied, gone or not being typed", () => {
    expect(sentenceEditOf(editing("So I ship it."), parts)).toBeUndefined();
    expect(sentenceEditOf(editing("   "), parts)).toBeUndefined();
    expect(sentenceEditOf({ scene: 5, sentence: 0, text: "New." }, parts)).toBeUndefined();
    expect(sentenceEditOf(null, parts)).toBeUndefined();
  });
});

describe("withSentence", () => {
  it("changes one step's sentence, or the one sentence of a scene", () => {
    const steps = { type: "blocks", steps: [{ say: "One." }, { say: "Two.", moves: [] }] };
    expect(withSentence(steps, 1, "Second.")).toEqual({
      type: "blocks",
      steps: [{ say: "One." }, { say: "Second.", moves: [] }],
    });
    const single = { type: "statement", text: "A", say: "A." };
    expect(withSentence(single, 0, "B.")).toEqual({ ...single, say: "B." });
    expect(withSentence(single, 1, "B.")).toBe(single);
  });
});

describe("editing beats", () => {
  it("keeps cues on the first beat and refuses to discard them in a merge", () => {
    const sketch = {
      type: "sketch",
      steps: [
        { say: "Intro.", show: [] },
        { say: "A.", show: ["a"] },
      ],
    };
    const split = splitSentence(sketch, 1, "A.\nB.");
    expect(split.steps).toEqual([...sketch.steps, { say: "B.", show: [] }]);
    expect(mergeSentence(split, 1, "A.")).toBe(split);
    expect(mergeSentence(split, 2, "B.").steps?.[1]).toEqual({ say: "A. B.", show: ["a"] });
  });
  it("moves only plain narration between scenes and adapts to diagram steps", () => {
    const draft = {
      title: "Example",
      parts: [
        {
          name: "Part",
          scenes: [
            { type: "canvas", steps: [{ say: "A.", moves: [{ on: "box" }] }, { say: "B." }] },
            { type: "sketch", steps: [{ say: "C.", show: ["c"] }] },
          ],
        },
      ],
    };
    expect(moveSentence(draft, 0, 0, 1, 0)).toBe(draft);
    const moved = moveSentence(draft, 0, 1, 1, 0);
    expect(moved.parts[0]?.scenes.map((scene) => scene.steps)).toEqual([
      [{ say: "A.", moves: [{ on: "box" }] }],
      [
        { say: "B.", show: [] },
        { say: "C.", show: ["c"] },
      ],
    ]);
    expect(moveSentence(moved, 1, 0, 0, 0).parts[0]?.scenes[0]?.steps?.[0]).toEqual({ say: "B." });
  });
});
