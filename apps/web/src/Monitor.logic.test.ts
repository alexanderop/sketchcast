import { describe, expect, it } from "vite-plus/test";

import type { DraftVideo } from "./domain/Draft.ts";
import { fieldBox, readField, regionBetween, timecode, writeField } from "./Monitor.logic.ts";

const draft: DraftVideo = {
  title: "Fixture",
  parts: [
    {
      name: "Part",
      scenes: [
        { type: "keyword", say: "One.", text: "ref" },
        {
          type: "blocks",
          steps: [{ say: "Two." }],
          blocks: [
            { id: "list", kind: "list", items: ["a", "b"] },
            { id: "chart", kind: "chart", bars: [{ label: "Vue", value: 1 }] },
            { id: "note", kind: "text", text: "hello", style: "mono" },
          ],
        },
        {
          type: "sketch",
          steps: [{ say: "Three." }],
          rows: [[{ id: "a", text: "A", sub: "x" }], { nodes: [{ id: "b", text: "B" }] }],
          lines: [{ from: "a", to: "b", label: "calls" }],
        },
        { type: "code", say: "Four.", code: "one\ntwo", verdict: { text: "ok" } },
      ],
    },
  ],
};

describe("timecode", () => {
  it("counts minutes, seconds and frames", () => {
    expect(timecode(65.5)).toBe("01:05:15");
  });
});

describe("text on the picture", () => {
  it("reads and writes each kind of element", () => {
    expect(readField(draft, 0, "text")).toEqual({ value: "ref", mono: true });
    expect(readField(draft, 1, "block:list:items", 2)).toEqual({ value: "b", mono: true });
    expect(readField(draft, 1, "block:chart:bars", 1)).toEqual({ value: "Vue", mono: true });
    expect(readField(draft, 1, "block:note:text")).toEqual({ value: "hello", mono: true });
    expect(readField(draft, 2, "node:b:text")).toEqual({ value: "B", mono: false });
    expect(readField(draft, 2, "line:a-b:label")).toEqual({ value: "calls", mono: false });
    expect(readField(draft, 3, "code", 2)).toEqual({ value: "two", mono: true });
    expect(readField(draft, 3, "verdict.text")).toEqual({ value: "ok", mono: false });
    expect(readField(draft, 3, "nothing")).toBeUndefined();
  });

  it("returns a new draft and leaves the old one as it was", () => {
    const next = writeField(draft, 3, "code", 2, "three");
    expect(next.parts[0]?.scenes[3]?.code).toBe("one\nthree");
    expect(draft.parts[0]?.scenes[3]?.code).toBe("one\ntwo");
    const bars = writeField(draft, 1, "block:chart:bars", 1, "React");
    expect(readField(bars, 1, "block:chart:bars", 1)?.value).toBe("React");
  });

  it("drops an emptied subtitle or line label instead of keeping an empty one", () => {
    const node = writeField(draft, 2, "node:a:sub", undefined, "");
    expect(node.parts[0]?.scenes[2]?.rows).toEqual([
      [{ id: "a", text: "A" }],
      { nodes: [{ id: "b", text: "B" }] },
    ]);
    const line = writeField(draft, 2, "line:a-b:label", undefined, "");
    expect(line.parts[0]?.scenes[2]?.lines).toEqual([{ from: "a", to: "b" }]);
  });
});

describe("the zoom region", () => {
  it("is the box between the two corners, once it is large enough", () => {
    expect(regionBetween({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.9 })).toBeUndefined();
    expect(regionBetween({ x: 0.6, y: 0.5 }, { x: 0.2, y: 0.9 })).toEqual({
      x: 0.2,
      y: 0.5,
      w: 0.4,
      h: 0.4,
    });
  });
});

describe("the inline field", () => {
  it("stays inside the screen", () => {
    expect(fieldBox({ left: 700, top: 10, width: 50, height: 20 }, 50, 800)).toEqual({
      left: 532,
      top: 20,
      width: 260,
      size: 34,
    });
  });
});
