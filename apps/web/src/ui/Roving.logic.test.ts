import { describe, expect, it } from "vite-plus/test";

import { KEYMAP, type Pressed } from "../keys.logic.ts";
import { rovedTo } from "./Roving.logic.ts";

const press = (key: string, extra: Partial<Pressed> = {}): Pressed => ({
  key,
  shift: false,
  ctrl: false,
  meta: false,
  alt: false,
  ...extra,
});

describe("rovedTo, on the tabs", () => {
  const tabs = KEYMAP.tabs;

  it("moves right and left, round from one end to the other", () => {
    expect(rovedTo(tabs, press("ArrowRight"), 0, 4)).toBe(1);
    expect(rovedTo(tabs, press("ArrowRight"), 3, 4)).toBe(0);
    expect(rovedTo(tabs, press("ArrowLeft"), 0, 4)).toBe(3);
  });

  it("jumps to the ends with Home and End", () => {
    expect(rovedTo(tabs, press("Home"), 2, 4)).toBe(0);
    expect(rovedTo(tabs, press("End"), 0, 4)).toBe(3);
  });

  it("leaves Up, Down and a held modifier to the editor", () => {
    expect(rovedTo(tabs, press("ArrowDown"), 0, 4)).toBeUndefined();
    expect(rovedTo(tabs, press("ArrowRight", { shift: true }), 0, 4)).toBeUndefined();
    expect(rovedTo(tabs, press("ArrowRight", { alt: true }), 0, 4)).toBeUndefined();
  });
});

describe("rovedTo, in the drawing tools", () => {
  const tools = KEYMAP.tools;

  it("moves down and up a strip that stands upright", () => {
    expect(rovedTo(tools, press("ArrowDown"), 0, 9)).toBe(1);
    expect(rovedTo(tools, press("ArrowUp"), 0, 9)).toBe(8);
    expect(rovedTo(tools, press("ArrowRight"), 0, 9)).toBeUndefined();
  });

  it("starts at an end when no button has the focus", () => {
    expect(rovedTo(tools, press("ArrowDown"), -1, 9)).toBe(0);
    expect(rovedTo(tools, press("ArrowUp"), -1, 9)).toBe(8);
  });

  it("takes no key in an empty strip", () => {
    expect(rovedTo(tools, press("ArrowDown"), 0, 0)).toBeUndefined();
  });
});
