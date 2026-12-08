import { describe, expect, it } from "vite-plus/test";

import { canonical, clashesIn, isKey, KEYMAP, shortcutRows } from "./keys.logic";

const press = (
  key: string,
  mods: Partial<Record<"shift" | "ctrl" | "meta" | "alt", boolean>> = {},
) => ({
  key,
  shift: false,
  ctrl: false,
  meta: false,
  alt: false,
  ...mods,
});

describe("the table of keys", () => {
  it.each(Object.keys(KEYMAP) as Array<keyof typeof KEYMAP>)(
    "binds no key twice in the scope %s",
    (scope) => {
      expect(clashesIn(KEYMAP[scope])).toEqual([]);
    },
  );

  it("finds a key bound twice, however it is written", () => {
    expect(clashesIn({ undo: { kbds: ["meta", "z"] }, back: { kbds: ["ctrl", "Z"] } })).toEqual([
      "mod+z: undo and back",
    ]);
    expect(
      clashesIn({ one: { kbds: ["escape"] }, two: { kbds: ["f8"], also: [["Escape"]] } }),
    ).toEqual(["Escape: one and two"]);
  });

  it("writes a key one way: the modifiers in one order, a letter in small", () => {
    expect(canonical(["shift", "meta", "Z"])).toBe(canonical(["meta", "shift", "z"]));
    expect(canonical(["arrowleft"])).toBe("ArrowLeft");
  });

  it("tells a push by a pixel from a push by ten", () => {
    const { nudge, nudgeTen } = KEYMAP.picture;
    expect(isKey(nudge, press("ArrowDown"))).toBe(true);
    expect(isKey(nudge, press("ArrowDown", { shift: true }))).toBe(false);
    expect(isKey(nudgeTen, press("ArrowUp", { shift: true }))).toBe(true);
    expect(isKey(nudge, press("ArrowUp", { meta: true }))).toBe(false);
  });

  it("takes the command key or Ctrl, not both, and a letter in either case", () => {
    const { copy } = KEYMAP.picture;
    expect(isKey(copy, press("c", { meta: true }))).toBe(true);
    expect(isKey(copy, press("C", { ctrl: true }))).toBe(true);
    expect(isKey(copy, press("c", { meta: true, ctrl: true }))).toBe(false);
    expect(isKey(copy, press("c"))).toBe(false);
  });

  it("leaves Shift to the layout on a character such as + or 0", () => {
    expect(isKey(KEYMAP.picture.zoomIn, press("+", { meta: true, shift: true }))).toBe(true);
    expect(isKey(KEYMAP.picture.fit, press("0", { meta: true }))).toBe(true);
  });

  it("makes shortcut rows of every key of a binding", () => {
    expect(shortcutRows(KEYMAP.teleprompter.larger, "larger", { repeat: true })).toEqual([
      { key: "=", mod: false, alt: false, shift: undefined, message: "larger", repeat: true },
      { key: "+", mod: false, alt: false, shift: undefined, message: "larger", repeat: true },
    ]);
    expect(shortcutRows(KEYMAP.teleprompter.playPart, "play").map((row) => row.key)).toEqual([
      "l",
      "L",
    ]);
  });
});
