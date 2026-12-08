import { expect, it } from "vite-plus/test";
import { SCENES } from "./catalog.ts";
import { estimateSeconds, hasSteps, spokenOf, wordsIn } from "./sentence.ts";

const wordsOf = (count: number) => Array.from({ length: count }, () => "word").join(" ");

it("counts the words of a sentence", () => {
  expect(wordsIn("")).toBe(0);
  expect(wordsIn("   ")).toBe(0);
  expect(wordsIn("  two   words ")).toBe(2);
  expect(wordsIn("one two\tthree\nfour")).toBe(4);
});

it("gives a short sentence the floor and a long one 2.7 words a second", () => {
  expect(estimateSeconds("")).toBe(1.2);
  expect(estimateSeconds("Hi")).toBe(1.2);
  expect(estimateSeconds(wordsOf(27))).toBeCloseTo(10);
  expect(estimateSeconds(wordsOf(6))).toBe(6 / 2.7);
});

it("speaks one sentence per step in sketch, diagram, blocks and canvas scenes", () => {
  const stepped = SCENES.filter(({ example }) => {
    const spoken = spokenOf(example);
    return !(spoken.length === 1 && spoken[0] === example);
  });

  expect(new Set(stepped.map(({ example }) => example.type))).toEqual(
    new Set(["sketch", "diagram", "blocks", "canvas"]),
  );
  for (const { example } of stepped) {
    expect(spokenOf(example)).toBe("steps" in example ? example.steps : undefined);
  }
  expect(["sketch", "diagram", "blocks", "canvas"].every(hasSteps)).toBe(true);
  expect(["statement", "code"].some(hasSteps)).toBe(false);
});
