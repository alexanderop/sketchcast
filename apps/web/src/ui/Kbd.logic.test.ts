import { describe, expect, it } from "vite-plus/test";

import { keyLabel } from "./Kbd.logic";

describe("keyLabel", () => {
  it("shows the command key on a Mac and Ctrl elsewhere", () => {
    expect(keyLabel("meta", true)).toBe("⌘");
    expect(keyLabel("meta", false)).toBe("Ctrl");
    expect(keyLabel("alt", true)).toBe("⌥");
  });

  it("draws named keys as glyphs, whatever their case", () => {
    expect(keyLabel("shift", false)).toBe("⇧");
    expect(keyLabel("ArrowUp", false)).toBe("↑");
    expect(keyLabel("Home", true)).toBe("↖");
  });

  it("keeps any other key as written", () => {
    expect(keyLabel("k", true)).toBe("k");
    expect(keyLabel("?", false)).toBe("?");
  });
});
