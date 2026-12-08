import { describe, expect, it } from "vite-plus/test";

import { nextRegion, regionAttrs, REGIONS } from "./regions.logic.ts";

const all = Object.keys(REGIONS);

describe("nextRegion", () => {
  it("visits the regions in order: top bar, script, program, right panel, timeline", () => {
    expect(all).toEqual(["top", "script", "picture", "panel", "timeline"]);
    expect(nextRegion(all, "top", 1)).toBe("script");
    expect(nextRegion(all, "panel", 1)).toBe("timeline");
  });

  it("goes back with Shift+F6", () => {
    expect(nextRegion(all, "timeline", -1)).toBe("panel");
    expect(nextRegion(all, "script", -1)).toBe("top");
  });

  it("wraps around at both ends", () => {
    expect(nextRegion(all, "timeline", 1)).toBe("top");
    expect(nextRegion(all, "top", -1)).toBe("timeline");
  });

  it("starts at the first region, or the last going back, when the focus is in none", () => {
    expect(nextRegion(all, undefined, 1)).toBe("top");
    expect(nextRegion(all, undefined, -1)).toBe("timeline");
    expect(nextRegion(all, "notifications", 1)).toBe("top");
  });

  it("passes over a region that is not on screen", () => {
    expect(nextRegion(["top", "picture", "timeline"], "top", 1)).toBe("picture");
  });

  it("goes nowhere when no region is on screen", () => {
    expect(nextRegion([], "top", 1)).toBeUndefined();
  });

  it("reaches every region in at most four presses, either way", () => {
    for (const from of all)
      for (const to of all) {
        const presses = (by: 1 | -1) => {
          let at = from;
          let count = 0;
          while (at !== to) {
            at = nextRegion(all, at, by)!;
            count += 1;
          }
          return count;
        };
        expect(Math.min(presses(1), presses(-1))).toBeLessThanOrEqual(4);
        expect(presses(1)).toBeLessThanOrEqual(4);
      }
  });
});

describe("regionAttrs", () => {
  it("names each region for a screen reader", () => {
    expect(regionAttrs("timeline")).toEqual({
      "data-region": "timeline",
      "aria-label": "Timeline",
    });
  });
});
