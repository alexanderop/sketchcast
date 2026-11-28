import { expect, it } from "vite-plus/test";
import { dashes, rect } from "./sketch.ts";

it("a path is cut into dashes along its length, and a dot at the end is left out", () => {
  // 0 to 10, 15 to 25, ... 90 to 100: seven dashes on a line a hundred long.
  expect(dashes("M0 0L100 0", 10, 5).join("")).toBe(
    "M0 0L10 0M15 0L25 0M30 0L40 0M45 0L55 0M60 0L70 0M75 0L85 0M90 0L100 0",
  );
  // The last dash would be two long, so the line ends on the one before it.
  expect(dashes("M0 0L92 0", 10, 5).join("")).toBe(
    "M0 0L10 0M15 0L25 0M30 0L40 0M45 0L55 0M60 0L70 0M75 0L85 0",
  );
});

it("a box drawn once around is cut edge by edge, curves and all", () => {
  // Edges of 100 and 60 hold about seven and four dashes each.
  const pieces = dashes(rect(0, 0, 100, 60, 3, 1.8, 1), 10, 5).length;
  expect(pieces).toBeGreaterThanOrEqual(20);
  expect(pieces).toBeLessThanOrEqual(24);
});
