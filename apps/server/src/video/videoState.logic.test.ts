import { describe, expect, it } from "vite-plus/test";

import { estimateSeconds, isStale, takesPerPart } from "./videoState.logic.ts";

describe("video state", () => {
  it.each([
    { rendered: 0, sources: [5], stale: false },
    { rendered: 10, sources: [5, 10], stale: false },
    { rendered: 10, sources: [5, 11], stale: true },
  ])(
    "rendered at $rendered with sources $sources is stale: $stale",
    ({ rendered, sources, stale }) => {
      expect(isStale(rendered, sources)).toBe(stale);
    },
  );

  it("counts takes per part and ignores undo folders", () => {
    expect(
      takesPerPart(3, ["part-1-10.webm", "part-1-11.webm", "part-3-12.wav", ".undo-1"]),
    ).toEqual([2, 0, 1]);
  });

  it("gives a short sentence a floor and a long one about 2.7 words a second", () => {
    expect(estimateSeconds("Hi")).toBe(1.2);
    expect(estimateSeconds(Array(27).fill("word").join(" "))).toBe(10);
  });
});
