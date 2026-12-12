import { NothingToRestore, PipelineFailed } from "@sketchcast/contracts/errors";
import { describe, expect, it } from "vite-plus/test";

import {
  protectedChange,
  editReceipt,
  failedReceipt,
  fileReceipt,
  replaced,
} from "./editorTools.logic.ts";

describe("receipts", () => {
  it("a change to the script names its scenes, its things and each field before and after", () => {
    expect(
      editReceipt("Undone.", [
        { scene: 1, path: "items[a].text", mark: "item:a", before: '"Old"', after: '"New"' },
        { scene: 1, path: "say", before: '"One."', after: '"Two."' },
        { scene: 3, path: "text", mark: "text", before: '"A"', after: '"B"' },
      ]),
    ).toEqual({
      status: "saved",
      note: "Undone.",
      scenes: [2, 4],
      ids: ["item:a"],
      changes: [
        'scene 2 items[a].text: "Old" → "New"',
        'scene 2 say: "One." → "Two."',
        'scene 4 text: "A" → "B"',
      ],
    });
  });

  it("says when nothing changed, and keeps a long list short", () => {
    expect(editReceipt("Applied again.", [])).toEqual({
      status: "saved",
      note: "Applied again. Nothing in the script changed.",
    });
    const many = Array.from({ length: 20 }, (_, n) => ({ scene: n, path: "text", after: "1" }));
    const changes = editReceipt("Undone.", many).changes ?? [];
    expect(changes).toHaveLength(13);
    expect(changes.at(-1)).toBe("…and 8 more");
  });

  it("an undo with nothing to undo is refused; a step that broke failed", () => {
    expect(failedReceipt(new NothingToRestore({ direction: "undo" }))).toEqual({
      status: "refused",
      note: "There is nothing to undo.",
    });
    expect(
      failedReceipt(new PipelineFailed({ operation: "render", detail: "No ffmpeg." })),
    ).toEqual({
      status: "failed",
      note: "No ffmpeg.",
    });
    expect(fileReceipt("Made the Short.", ["out/a.mp4"])).toEqual({
      status: "saved",
      note: "Made the Short.",
      files: ["out/a.mp4"],
    });
  });
});

describe("replaced", () => {
  it("swaps text that is in the script once", () => {
    expect(replaced('{"title": "A"}', '"A"', '"B"', false)).toEqual({ text: '{"title": "B"}' });
  });

  it("refuses text that is nowhere, or in two places unless all are meant", () => {
    expect(replaced("a b", "c", "d", false)).toEqual({ found: 0 });
    expect(replaced("a a", "a", "b", false)).toEqual({ found: 2 });
    expect(replaced("a a", "a", "b", true)).toEqual({ text: "b b" });
  });

  it("takes the new text as it is, even with $ in it", () => {
    expect(replaced("x", "x", "$&$1", false)).toEqual({ text: "$&$1" });
  });
});

it("blocks changes to approved scenes and locked items during an agent edit", () => {
  const script = (text: string, approved = false, locked = false) =>
    JSON.stringify({
      title: "A",
      parts: [
        {
          name: "One",
          scenes: [
            {
              type: "canvas",
              sceneId: "example",
              approved,
              items: [{ id: "a", is: "rect", text, locked, x: 0, y: 0, w: 0.5, h: 0.3 }],
              steps: [{ say: "Hello." }],
            },
          ],
        },
      ],
    });
  expect(protectedChange(script("A", true), script("B"))).toBe(1);
  expect(protectedChange(script("A", false, true), script("B"))).toBe(1);
  expect(protectedChange(script("A"), script("B"))).toBeUndefined();
  expect(protectedChange(script("A", true), script("A", true))).toBeUndefined();
});
