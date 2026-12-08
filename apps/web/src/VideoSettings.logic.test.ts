import { describe, expect, it } from "vite-plus/test";

import { placeBelow, pronounceWith, targetFrom, thumbnailWith } from "./VideoSettings.logic";

describe("placeBelow", () => {
  it("opens under the gear and covers only the column the gear sits in", () => {
    expect(placeBelow({ bottom: 90, right: 338 }, { width: 1440, height: 900 })).toEqual({
      top: 96,
      left: 8,
      width: 330,
      maxHeight: 796,
    });
  });

  it("lines its right edge up with a gear further in", () => {
    expect(placeBelow({ bottom: 40, right: 800 }, { width: 1440, height: 900 }).left).toBe(440);
  });

  it("gets narrower in a narrow window and never leaves it", () => {
    const box = placeBelow({ bottom: 40, right: 300 }, { width: 280, height: 600 });
    expect(box.width).toBe(264);
    expect(box.left).toBe(8);
  });

  it("scrolls in a short window instead of running past its bottom", () => {
    expect(placeBelow({ bottom: 200, right: 300 }, { width: 1280, height: 400 }).maxHeight).toBe(
      186,
    );
  });
});

describe("thumbnailWith", () => {
  it("starts a thumbnail from its words and removes it when they are emptied", () => {
    expect(thumbnailWith(undefined, "text", "Vapor is here")).toEqual({ text: "Vapor is here" });
    expect(thumbnailWith({ text: "Vapor", kicker: "NEW" }, "text", "  ")).toBeUndefined();
  });

  it("sets or drops the kicker and the picture, but only once there are words", () => {
    expect(thumbnailWith({ text: "Vapor" }, "kicker", "NEW")).toEqual({
      text: "Vapor",
      kicker: "NEW",
    });
    expect(thumbnailWith({ text: "Vapor", image: "shots/a.png" }, "image", "")).toEqual({
      text: "Vapor",
    });
    expect(thumbnailWith(undefined, "kicker", "NEW")).toBeUndefined();
  });
});

describe("pronounceWith", () => {
  it("adds, changes and removes a word", () => {
    expect(pronounceWith(undefined, "WebMCP", "web M C P")).toEqual({ WebMCP: "web M C P" });
    expect(pronounceWith({ Nuxt: "nukst" }, "Nuxt", "nuxt")).toEqual({ Nuxt: "nuxt" });
    expect(pronounceWith({ Nuxt: "nukst", Vue: "view" }, "Nuxt", undefined)).toEqual({
      Vue: "view",
    });
  });
});

describe("targetFrom", () => {
  it("keeps a target of 1 second or more and clears anything else", () => {
    expect(targetFrom("90")).toBe(90);
    for (const typed of ["", "0", "-5", "abc", "0.4"]) expect(targetFrom(typed)).toBeUndefined();
  });
});
