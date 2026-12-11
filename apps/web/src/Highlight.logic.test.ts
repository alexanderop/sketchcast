import { describe, expect, it } from "vite-plus/test";

import type { AnyMove } from "./BlocksForm.logic.ts";
import { blockScenes } from "./BlocksForm.cases.ts";
import type { SceneData } from "./domain/Draft.ts";
import {
  altClicked,
  cannotHighlightNotice,
  glowTimeOf,
  highlightsLines,
  hintOf,
  moveChoicesFor,
  moveLabelOf,
  toggleHighlight,
  toggledNotice,
} from "./Highlight.logic.ts";
import type { Timed } from "./Place.logic.ts";

describe("highlighting a line from the picture", () => {
  const scene = {
    type: "blocks",
    blocks: [
      { id: "c", block: "code", code: "a\nb\nc" },
      { id: "t", block: "terminal", lines: ["$ ls", "x"] },
    ],
    steps: [{ say: "One." }, { say: "Two.", moves: [{ on: "c", do: "enter" }] }],
  } as unknown as SceneData;
  const movesAt = (next: SceneData, at: number) =>
    (next.steps as ReadonlyArray<{ readonly moves?: ReadonlyArray<AnyMove> }>)[at]?.moves;

  it("adds a highlight of the line to the sentence, then takes and lets go of more lines", () => {
    const once = toggleHighlight(scene, 1, "c", 3);
    expect(movesAt(once, 1)).toEqual([
      { on: "c", do: "enter" },
      { on: "c", do: "highlight", lines: [3] },
    ]);
    const twice = toggleHighlight(once, 1, "c", 1);
    expect(movesAt(twice, 1)?.[1]).toEqual({ on: "c", do: "highlight", lines: [1, 3] });
    expect(movesAt(toggleHighlight(twice, 1, "c", 3), 1)?.[1]?.lines).toEqual([1]);
  });

  it("drops the highlight with its last line", () => {
    const back = toggleHighlight(toggleHighlight(scene, 0, "c", 2), 0, "c", 2);
    expect(back.steps?.[0]).toEqual({ say: "One." });
  });

  it("leaves a block without lines to highlight as it is", () => {
    expect(highlightsLines(scene, "t")).toBe(false);
    expect(highlightsLines(scene, "c")).toBe(true);
    expect(toggleHighlight(scene, 0, "t", 1)).toBe(scene);
  });
});

describe("the list of moves", () => {
  it("names bright undim and says beside each kind what it does", () => {
    const choices = moveChoicesFor(blockScenes.morph!, "c");
    const byName = Object.fromEntries(choices.map((choice) => [choice.value, choice]));
    expect(byName["bright"]).toMatchObject({
      label: "undim",
      hint: expect.stringContaining("dim"),
    });
    expect(byName["highlight"]?.hint).toBe("Code or tree: these lines stay bright, the rest dim.");
    expect(byName["enter"]?.hint).toBe("It comes in.");
    expect(byName["move"]?.hint).toBe("It goes somewhere else while the sentence is spoken");
    expect(moveLabelOf("bright")).toBe("undim");
    expect(moveLabelOf("dim")).toBe("dim");
  });
});

describe("an ⌥-click on the picture", () => {
  const blocks = {
    type: "blocks",
    blocks: [
      { id: "c", block: "code", code: "a\nb\nc" },
      { id: "t", block: "terminal", lines: ["$ ls"] },
    ],
    steps: [{ say: "One." }, { say: "Two." }],
  };

  it("highlights a line of a code block in the sentence under the playhead", () => {
    expect(altClicked(blocks, { edit: "block:c:code", line: 3 }, 1)).toEqual({
      _tag: "Toggled",
      scene: {
        ...blocks,
        steps: [
          { say: "One." },
          { say: "Two.", moves: [{ on: "c", do: "highlight", lines: [3] }] },
        ],
      },
      line: 3,
      lit: true,
      id: "c",
      step: 1,
    });
  });

  it("says which sentence the line is highlighted in, or that it no longer is", () => {
    const lit = altClicked(blocks, { edit: "block:c:code", line: 3 }, 1);
    if (lit._tag !== "Toggled") throw new Error("expected a toggle");
    expect(toggledNotice(lit, 4)).toEqual({
      tone: "done",
      title: "Line 3 highlighted while sentence 2 plays",
      inTab: false,
      scene: 4,
    });
    const off = altClicked(lit.scene, { edit: "block:c:code", line: 3 }, 1);
    if (off._tag !== "Toggled") throw new Error("expected a toggle");
    expect(off.lit).toBe(false);
    expect(toggledNotice(off, 4).title).toBe("Line 3 no longer highlighted while sentence 2 plays");
  });

  it("keeps a line of a code scene bright", () => {
    const code = { type: "code", code: "a\nb" };
    expect(altClicked(code, { edit: "code", line: 2 }, 0)).toEqual({
      _tag: "Toggled",
      scene: { ...code, focus: [2] },
      line: 2,
      lit: true,
    });
  });

  it("says a terminal has no lines to highlight, and does nothing off a block", () => {
    expect(altClicked(blocks, { edit: "block:t:lines", line: 1 }, 0)).toEqual({
      _tag: "CannotHighlight",
      kind: "terminal",
    });
    expect(cannotHighlightNotice("terminal", 1)).toEqual({
      tone: "tip",
      title: "A terminal has no lines to highlight",
      description:
        "Terminal rows appear one by one with reveal. Highlight works on code and file trees.",
      inTab: false,
      scene: 1,
    });
    expect(altClicked(blocks, {}, 0)).toEqual({ _tag: "Nothing" });
    expect(altClicked(blocks, { edit: "block:c:code" }, 0)).toEqual({ _tag: "Nothing" });
  });
});

describe("glowTimeOf", () => {
  // One scene of two sentences: the first from 0 s, the second from 4 s, until 10 s.
  const program = {
    scenes: [{ start: 0, duration: 10 }],
    clips: [
      { kind: "voice", line: 0, start: 0 },
      { kind: "voice", line: 1, start: 4 },
    ],
  } as unknown as Timed;
  const scene = (moves: ReadonlyArray<object>, step = 1): SceneData =>
    ({
      type: "blocks",
      blocks: [{ id: "c", block: "code", code: "a\nb" }],
      steps: [{ say: "One." }, { say: "Two." }].map((each, i) =>
        i === step ? { ...each, moves } : each,
      ),
    }) as unknown as SceneData;

  it("goes just past the highlight, after the moves before it on the block", () => {
    const glow = [{ on: "c", do: "highlight", lines: [1] }];
    expect(glowTimeOf(program, [scene(glow)], 0, 1, "c")).toBeCloseTo(4.3 + 1 / 30);
    const late = [{ on: "c", do: "enter", after: 1 }, ...glow];
    expect(glowTimeOf(program, [scene(late)], 0, 1, "c")).toBeGreaterThan(5);
    // In the first sentence a move waits for the scene to come in.
    expect(glowTimeOf(program, [scene(glow, 0)], 0, 0, "c")).toBeCloseTo(0.9 + 1 / 30);
  });

  it("has no time without a highlight or a picture", () => {
    expect(glowTimeOf(program, [scene([])], 0, 1, "c")).toBeUndefined();
    expect(glowTimeOf(null, [scene([])], 0, 1, "c")).toBeUndefined();
  });
});

describe("hintOf", () => {
  const blocks = {
    type: "blocks",
    blocks: [
      { id: "c", block: "code", code: "a" },
      { id: "t", block: "terminal", lines: ["$ ls"] },
    ],
    steps: [{ say: "One." }],
  };

  it("says a selected code block's lines can be highlighted", () => {
    expect(hintOf(blocks, "c", 1)).toBe("c: ⌥-click a line to highlight it");
    expect(hintOf({ type: "code", code: "a" }, undefined, 0)).toContain("⌥-click a line");
  });

  it("keeps the usual line for the rest", () => {
    expect(hintOf(blocks, "t", 1)).toBe("t: its ways in and out are under Transitions");
    expect(hintOf(blocks, undefined, 0)).toBe("Click something on the picture, then drag it");
    expect(hintOf(blocks, "c", 2)).toBe("2 selected: drag one to move them all");
  });
});
