import { expect, it } from "vite-plus/test";

import { totalCost } from "./Chat.logic";

it("adds up the runs of a conversation and ignores messages without a cost", () => {
  expect(totalCost([{ cost: 0.25 }, {}, { cost: 0.5 }])).toBe(0.75);
  expect(totalCost([])).toBe(0);
});
