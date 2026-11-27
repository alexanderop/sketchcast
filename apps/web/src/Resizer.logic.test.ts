import { describe, expect, it } from "vite-plus/test";

import { SCENE_LIST, TIMELINE, clampSize, dragSize, keySize, readSize } from "./Resizer.logic";

describe("readSize", () => {
  it("keeps the timeline height the owner saved before", () => {
    expect(readSize("260", TIMELINE)).toBe(260);
  });
  it("falls back to the panel's own size when nothing is stored", () => {
    expect(readSize(null, SCENE_LIST)).toBe(SCENE_LIST.initial);
    expect(readSize("wide", SCENE_LIST)).toBe(SCENE_LIST.initial);
  });
  it("clamps a stored size that is out of bounds", () => {
    expect(readSize("9000", SCENE_LIST)).toBe(SCENE_LIST.max);
    expect(readSize("10", TIMELINE)).toBe(TIMELINE.min);
  });
});

describe("clampSize", () => {
  it("rounds to whole pixels", () => {
    expect(clampSize(SCENE_LIST, 300.6)).toBe(301);
  });
});

describe("dragSize", () => {
  it("grows a left panel when dragged right", () => {
    expect(dragSize(SCENE_LIST, 330, 40, 1)).toBe(370);
  });
  it("grows a right panel or the timeline when dragged left or up", () => {
    expect(dragSize(TIMELINE, 196, -50, -1)).toBe(246);
  });
  it("stops at the limits", () => {
    expect(dragSize(SCENE_LIST, 330, 900, 1)).toBe(SCENE_LIST.max);
  });
});

describe("keySize", () => {
  it("moves the edge with the arrow key that points the same way", () => {
    expect(keySize(SCENE_LIST, 330, "ArrowRight", "vertical", 1)).toBe(346);
    expect(keySize(SCENE_LIST, 330, "ArrowLeft", "vertical", -1)).toBe(346);
    expect(keySize(TIMELINE, 196, "ArrowUp", "horizontal", -1)).toBe(212);
  });
  it("takes bigger steps with Shift", () => {
    expect(keySize(SCENE_LIST, 330, "ArrowRight", "vertical", 1, true)).toBe(394);
  });
  it("jumps to the ends with Home and End", () => {
    expect(keySize(TIMELINE, 196, "Home", "horizontal", -1)).toBe(TIMELINE.min);
    expect(keySize(TIMELINE, 196, "End", "horizontal", -1)).toBe(TIMELINE.max);
  });
  it("ignores keys across the handle", () => {
    expect(keySize(SCENE_LIST, 330, "ArrowUp", "vertical", 1)).toBeUndefined();
  });
});
