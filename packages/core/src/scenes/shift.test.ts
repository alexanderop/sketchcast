import { expect, it } from "vite-plus/test";
import { matchUnits, shiftPlan, wordsHtml, wordsOf } from "./shift.ts";

const unit = (n: number) => `u${n}`;

it("splits a text into words that keep their punctuation", () => {
  expect(wordsOf("Hello,  world!\nAgain")).toEqual(["Hello,", "world!", "Again"]);
});

it("wraps every word and keeps the spaces and line breaks between them", () => {
  expect(wordsHtml("a b\nc", unit, "w")).toBe(
    '<span class="w" id="u0">a</span> <span class="w" id="u1">b</span>\n<span class="w" id="u2">c</span>',
  );
  expect(wordsHtml("<b>", unit, "w")).toBe('<span class="w" id="u0">&lt;b&gt;</span>');
});

it("matches the words both texts share, in order", () => {
  expect(matchUnits(wordsOf("Hello world"), wordsOf("Hello there world"))).toEqual([
    [0, 0],
    [1, 2],
  ]);
  // A word that moves past another cannot keep both: the longest run in order wins.
  expect(matchUnits(["a", "b"], ["b", "a"])).toHaveLength(1);
});

it("matches a word with another form of it between two shared words", () => {
  expect(matchUnits(wordsOf("one take"), wordsOf("ten takes"))).toEqual([[1, 1]]);
  expect(matchUnits(wordsOf("Draft, then"), wordsOf("draft now"))).toEqual([[0, 0]]);
  expect(matchUnits(wordsOf("contain"), wordsOf("context"))).toEqual([]);
  // Lines of code only match when they are the same.
  expect(matchUnits(["take"], ["takes"], false)).toEqual([]);
});

it("fades the words that go before the new ones come, one after another when none is shared", () => {
  const shared = shiftPlan(wordsOf("one take"), wordsOf("ten takes"), unit, unit);
  expect(shared.pairs).toEqual([["u1", "u1"]]);
  expect(shared.gone).toEqual([["u0", 0, 0.4]]);
  expect(shared.come).toEqual([["u0", 0.6, 0.4]]);
  const none = shiftPlan(["a", "b"], ["c", "d"], unit, unit);
  expect(none.pairs).toEqual([]);
  expect(none.gone.map(([, from]) => from)).toEqual([0, 0.3]);
  expect(none.come.map(([, from]) => from)).toEqual([0.45, 0.65]);
});

it("gives the painter where each wrapper stands, when the moves before the shift are known", () => {
  const stand = { wrap: "#w", x: 10, y: -4, scale: 1.2, turn: 8 };
  const plan = shiftPlan(["a"], ["a"], unit, unit, true, [stand, { ...stand, x: 0, y: 0 }]);
  expect(plan.stances?.[0]).toEqual(stand);
  expect(shiftPlan(["a"], ["a"], unit, unit).stances).toBeUndefined();
});
