import { describe, expect, it } from "vite-plus/test";

import type { DraftVideo } from "./domain/Draft.ts";
import {
  backPage,
  clampView,
  fieldBox,
  FIT,
  gridOf,
  nextGuides,
  snapModeOf,
  pictureBox,
  type FrameState,
  type KeyContext,
  pannedBy,
  pictureKey,
  postsFor,
  type PressedKey,
  preparing,
  readField,
  recordUntil,
  regionBetween,
  sameScene,
  steppedZoom,
  timecode,
  typedEdit,
  wheeled,
  writeField,
  zoomAt,
  zoomPercent,
  nudgeFrom,
} from "./Monitor.logic.ts";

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
  const screen = { width: 800, height: 450 };
  it("stays inside the screen", () => {
    expect(fieldBox({ left: 700, top: 10, width: 50, height: 20 }, 50, screen)).toEqual({
      left: 532,
      top: 8,
      width: 260,
      height: 59,
      size: 34,
    });
    // A line of code near the bottom stays above the screen's lower edge, where the controls are.
    expect(fieldBox({ left: 100, top: 430, width: 300, height: 18 }, 16, screen)).toMatchObject({
      top: 450 - 8 - 36,
      height: 36,
    });
  });

  it("holds words of several lines whole, as large as the text they replace", () => {
    const claim = { left: 120, top: 100, width: 560, height: 210 };
    expect(fieldBox(claim, 60, screen, true)).toEqual({
      left: 106,
      top: 90,
      width: 588,
      height: 230,
      size: 48,
    });
  });
});

describe("a double-click on a shape", () => {
  const shapes = {
    title: "t",
    parts: [
      {
        name: "p",
        scenes: [
          {
            type: "canvas",
            items: [
              { id: "box", is: "rect", x: 0, y: 0, w: 0.2, h: 0.2 },
              { id: "word", is: "text", x: 0, y: 0, w: 0.2, h: 0.1, text: "Hi" },
            ],
          },
        ],
      },
    ],
  } as unknown as DraftVideo;

  it("types the words of a rect or an ellipse, also one that has none yet", () => {
    expect(typedEdit(shapes, 0, "item:box")).toBe("item:box:text");
    expect(typedEdit(shapes, 0, "item:word")).toBe("item:word");
    expect(readField(shapes, 0, "item:box:text")).toEqual({ value: "", mono: false });
    const named = writeField(shapes, 0, "item:box:text", undefined, "Cache");
    expect(readField(named, 0, "item:box:text")?.value).toBe("Cache");
    // Emptied, the shape has no words again.
    const emptied = writeField(named, 0, "item:box:text", undefined, "");
    expect(JSON.stringify(emptied)).toBe(JSON.stringify(shapes));
  });
});

const still: FrameState = {
  front: 1,
  version: 2,
  total: 10,
  time: 4,
  playing: false,
  picked: null,
  also: [],
  tool: "select",
  refused: { count: 0, places: [] },
  nudged: { count: 0, scene: -1, places: [], dx: 0, dy: 0 },
  view: FIT,
  record: null,
  snap: "on",
  flash: null,
};

describe("how far a recorded drag plays the picture on", () => {
  const board: DraftVideo = {
    title: "Board",
    parts: [
      {
        name: "Part",
        scenes: [
          { type: "keyword", say: "One.", text: "ref" },
          { type: "canvas", items: [], steps: [{ say: "Two." }, { say: "Three." }] },
        ],
      },
    ],
  };
  const voice = { kind: "voice", src: "", length: 1, volume: 1, rate: 1 };
  const program = {
    html: "",
    total: 30,
    scenes: [
      { start: 0, duration: 4, type: "keyword" },
      { start: 4, duration: 26, type: "canvas" },
    ],
    clips: [
      { ...voice, start: 4.2, line: 1 },
      { ...voice, start: 7, line: 2 },
    ],
  };

  it("plays on to the end of the sentence under the playhead", () => {
    expect(recordUntil(program, board, 1, 5)).toBe(7);
  });

  it("plays no further than the moves of a sentence may reach", () => {
    // The last sentence runs 23 seconds; a move may wait 10 and take 3.
    expect(recordUntil(program, board, 1, 8)).toBe(20);
  });

  it("plays nothing where a drag places the thing, or in a scene without moves", () => {
    expect(recordUntil(program, board, 1, 4.1)).toBeNull();
    expect(recordUntil(program, board, 0, 2)).toBeNull();
    expect(recordUntil(null, board, 1, 5)).toBeNull();
  });

  it("is told to the front page when it changes, and to a page that loads", () => {
    expect(postsFor(still, { ...still, record: 7 }, [])).toEqual([
      { frame: 1, message: { type: "record", until: 7 } },
    ]);
    expect(preparing(0, { ...still, record: 7 }).map(({ message }) => message.type)).toEqual([
      "seek",
      "record",
      "sync",
    ]);
  });
});

describe("the outline of the agent's change", () => {
  const flash = { id: 1, scene: 2, marks: ["item:a"] };

  it("is told to the front frame once, when it is new", () => {
    expect(postsFor(still, { ...still, flash }, [])).toEqual([
      { frame: 1, message: { type: "flash", scene: 2, marks: ["item:a"] } },
    ]);
    expect(postsFor({ ...still, flash }, { ...still, flash, time: 5 }, [5])).toEqual([]);
  });

  it("is drawn by the page that takes over with the change, after the playhead is set", () => {
    const next = { ...still, version: 3, front: 0 as const, flash };
    expect(postsFor(still, next, []).map(({ frame, message }) => [frame, message.type])).toEqual([
      [1, "pause"],
      [0, "seek"],
      [0, "flash"],
    ]);
    // The next version, of a later edit, does not outline it again.
    expect(postsFor(next, { ...next, version: 4 }, []).map(({ message }) => message.type)).toEqual([
      "seek",
    ]);
  });
});

describe("a page that loaded behind the front one", () => {
  it("is set to the playhead and the pick before it is asked to answer", () => {
    // The new version may be longer than the one shown, so the playhead is not cut to the old length.
    expect(
      preparing(0, { ...still, time: 12, picked: { scene: 2, edit: "item:box" }, tool: "rect" }),
    ).toEqual([
      { frame: 0, message: { type: "seek", time: 12 } },
      { frame: 0, message: { type: "pick", scene: 2, edit: "item:box", also: [] } },
      { frame: 0, message: { type: "tool", tool: "rect" } },
      { frame: 0, message: { type: "sync" } },
    ]);
  });

  it("is not started while the front one plays, so the two never sound together", () => {
    expect(preparing(0, { ...still, playing: true }).map(({ message }) => message.type)).toEqual([
      "seek",
      "sync",
    ]);
  });

  it("only answers when the frames have not been told anything yet", () => {
    expect(preparing(1, undefined)).toEqual([{ frame: 1, message: { type: "sync" } }]);
  });

  it("is loaded again when the back frame already holds it, and not while it loads", () => {
    expect(backPage("<p>a</p>", "<p>b</p>", false)).toBe("<p>b</p>");
    const again = backPage("<p>a</p>", "<p>a</p>", false);
    expect(again).not.toBe("<p>a</p>");
    expect(backPage(again, "<p>a</p>", false)).toBe("<p>a</p>");
    expect(backPage("<p>a</p>", "<p>a</p>", true)).toBe("<p>a</p>");
  });
});

describe("a drag on the picture", () => {
  it("is undone on the front frame when the editor did not take it up", () => {
    expect(postsFor(still, { ...still, refused: { count: 1, places: ["item:box"] } }, [])).toEqual([
      { frame: 1, message: { type: "undo", places: ["item:box"] } },
    ]);
  });

  it("changes a scene only when the scene holds something else afterwards", () => {
    const copy: DraftVideo = JSON.parse(JSON.stringify(draft));
    expect(sameScene(draft, copy, 1)).toBe(true);
    expect(sameScene(draft, writeField(draft, 1, "block:note:text", undefined, "bye"), 1)).toBe(
      false,
    );
  });
});

describe("several things selected", () => {
  it("are marked on the front frame, also when only the others changed", () => {
    const picked = { scene: 2, edit: "item:box" };
    expect(postsFor({ ...still, picked }, { ...still, picked, also: ["item:word"] }, [])).toEqual([
      { frame: 1, message: { type: "pick", scene: 2, edit: "item:box", also: ["item:word"] } },
    ]);
  });

  it("are pushed on the front frame once for each key", () => {
    const nudged = { count: 1, scene: 2, places: ["item:box"], dx: 0.001, dy: 0 };
    expect(postsFor(still, { ...still, nudged }, [])).toEqual([
      { frame: 1, message: { type: "nudge", scene: 2, places: ["item:box"], dx: 0.001, dy: 0 } },
    ]);
    // A new version shows the push itself.
    expect(
      postsFor(still, { ...still, version: 3, nudged }, []).map(({ message }) => message.type),
    ).not.toContain("nudge");
  });
});

describe("a key on the picture", () => {
  const key = (pressed: Partial<PressedKey>): PressedKey => ({
    key: "",
    shift: false,
    ctrl: false,
    meta: false,
    alt: false,
    composing: false,
    editable: false,
    ...pressed,
  });
  const canvas: KeyContext = {
    canvas: true,
    selected: true,
    movable: true,
    canPaste: true,
    tool: "select",
  };

  it("pushes the selection by a pixel, or ten with Shift", () => {
    expect(pictureKey(key({ key: "ArrowLeft" }), canvas)).toEqual({ do: "nudge", dx: -1, dy: 0 });
    expect(pictureKey(key({ key: "ArrowDown", shift: true }), canvas)).toEqual({
      do: "nudge",
      dx: 0,
      dy: 10,
    });
  });

  it("leaves the arrows to the editor when nothing is selected", () => {
    expect(pictureKey(key({ key: "ArrowLeft" }), { ...canvas, selected: false })).toBeUndefined();
    expect(pictureKey(key({ key: "ArrowUp", alt: true }), canvas)).toBeUndefined();
    expect(pictureKey(key({ key: "ArrowUp" }), { ...canvas, movable: false })).toBeUndefined();
  });

  it("steps the guides with G on any scene, but not while typing or with a modifier", () => {
    const still = { ...canvas, canvas: false, selected: false, hand: false };
    expect(pictureKey(key({ key: "g" }), still)).toEqual({ do: "guides" });
    expect(pictureKey(key({ key: "g", editable: true }), still)).toBeUndefined();
    expect(pictureKey(key({ key: "g", meta: true }), still)).toBeUndefined();
    expect(pictureKey(key({ key: "G", shift: true }), still)).toBeUndefined();
  });

  it("picks a tool of a canvas by its number", () => {
    expect(pictureKey(key({ key: "1" }), canvas)).toEqual({ do: "tool", tool: "select" });
    expect(pictureKey(key({ key: "5" }), canvas)).toEqual({ do: "tool", tool: "arrow" });
    expect(pictureKey(key({ key: "8" }), canvas)).toEqual({ do: "tool", tool: "code" });
    expect(pictureKey(key({ key: "9" }), canvas)).toEqual({ do: "tool", tool: "image" });
    expect(pictureKey(key({ key: "2" }), { ...canvas, canvas: false })).toBeUndefined();
  });

  it("copies, pastes and duplicates with the command key or Ctrl", () => {
    expect(pictureKey(key({ key: "c", meta: true }), canvas)).toEqual({ do: "copy" });
    expect(pictureKey(key({ key: "v", ctrl: true }), canvas)).toEqual({ do: "paste" });
    expect(pictureKey(key({ key: "d", meta: true }), canvas)).toEqual({ do: "duplicate" });
    expect(
      pictureKey(key({ key: "v", meta: true }), { ...canvas, canPaste: false }),
    ).toBeUndefined();
    // Without a selection, the command key and D duplicate the scene, as the editor knows it.
    expect(
      pictureKey(key({ key: "d", meta: true }), { ...canvas, selected: false }),
    ).toBeUndefined();
  });

  it("lets go of the tool and the selection with Escape, and only then", () => {
    expect(pictureKey(key({ key: "Escape" }), canvas)).toEqual({ do: "escape" });
    expect(
      pictureKey(key({ key: "Escape" }), { ...canvas, selected: false, tool: "rect" }),
    ).toEqual({ do: "escape" });
    expect(pictureKey(key({ key: "Escape" }), { ...canvas, selected: false })).toBeUndefined();
  });

  it("brings the selection forward and back with the brackets, all the way with Shift", () => {
    expect(pictureKey(key({ key: "]", meta: true }), canvas)).toEqual({
      do: "order",
      order: "forward",
    });
    expect(pictureKey(key({ key: "[", ctrl: true }), canvas)).toEqual({
      do: "order",
      order: "backward",
    });
    // Shift types a brace on most keyboards.
    expect(pictureKey(key({ key: "}", meta: true, shift: true }), canvas)).toEqual({
      do: "order",
      order: "front",
    });
    expect(pictureKey(key({ key: "[", meta: true, shift: true }), canvas)).toEqual({
      do: "order",
      order: "back",
    });
    expect(
      pictureKey(key({ key: "]", meta: true }), { ...canvas, selected: false }),
    ).toBeUndefined();
    expect(pictureKey(key({ key: "]", meta: true }), { ...canvas, canvas: false })).toBeUndefined();
    expect(pictureKey(key({ key: "a", meta: true }), canvas)).toEqual({ do: "selectAll" });
  });

  it("zooms on every picture, also one that is not worked on by hand", () => {
    const still = { ...canvas, canvas: false, selected: false, hand: false };
    expect(pictureKey(key({ key: "=", meta: true }), still)).toEqual({ do: "zoom", by: 1 });
    expect(pictureKey(key({ key: "+", ctrl: true, shift: true }), still)).toEqual({
      do: "zoom",
      by: 1,
    });
    expect(pictureKey(key({ key: "-", meta: true }), still)).toEqual({ do: "zoom", by: -1 });
    expect(pictureKey(key({ key: "0", meta: true }), still)).toEqual({ do: "zoom", by: 0 });
    // The rest waits for a picture that is worked on by hand.
    expect(pictureKey(key({ key: "ArrowLeft" }), { ...canvas, hand: false })).toBeUndefined();
    expect(pictureKey(key({ key: "0" }), still)).toBeUndefined();
  });

  it("is never one typed into a field, or one a dialog or another listener took", () => {
    expect(pictureKey(key({ key: "c", meta: true, editable: true }), canvas)).toBeUndefined();
    expect(pictureKey(key({ key: "ArrowLeft", editable: true }), canvas)).toBeUndefined();
    expect(pictureKey(key({ key: "1", modal: true }), canvas)).toBeUndefined();
    expect(pictureKey(key({ key: "1", defaultPrevented: true }), canvas)).toBeUndefined();
  });
});

describe("the view of the picture", () => {
  it("zooms around a point and keeps that point under it", () => {
    const zoomed = zoomAt(FIT, 2, { x: 0.25, y: 0.25 });
    expect(zoomed).toEqual({ zoom: 2, x: 0.375, y: 0.375 });
    // The point a quarter in still shows a quarter in: 0.375 + (0.25 - 0.5) / 2.
    expect(zoomed.x + (0.25 - 0.5) / zoomed.zoom).toBeCloseTo(0.25);
    expect(zoomPercent(zoomed)).toBe("200%");
  });

  it("keeps the zoom between a quarter and four times, and a small picture in the middle", () => {
    expect(clampView({ zoom: 9, x: 0.5, y: 0.5 }).zoom).toBe(4);
    expect(clampView({ zoom: 0.1, x: 0.1, y: 0.9 })).toEqual({ zoom: 0.25, x: 0.5, y: 0.5 });
    // At twice the size a quarter of the picture is the farthest the middle may go.
    expect(clampView({ zoom: 2, x: 0, y: 1 })).toEqual({ zoom: 2, x: 0.25, y: 0.75 });
  });

  it("steps through the zoom levels and stops at the ends", () => {
    expect(steppedZoom(FIT, 1).zoom).toBe(1.25);
    expect(steppedZoom(FIT, -1).zoom).toBe(0.75);
    expect(steppedZoom({ zoom: 4, x: 0.5, y: 0.5 }, 1).zoom).toBe(4);
    expect(steppedZoom({ zoom: 1.1, x: 0.5, y: 0.5 }, -1).zoom).toBe(1);
  });

  it("pans a zoomed-in picture by a share of the screen, and never a fitted one", () => {
    expect(pannedBy({ zoom: 2, x: 0.5, y: 0.5 }, 0.1, -0.2)).toEqual({ zoom: 2, x: 0.45, y: 0.6 });
    expect(pannedBy(FIT, 0.1, 0.1)).toEqual(FIT);
  });

  it("zooms with the wheel and Cmd held, and pans with it otherwise", () => {
    const wheel = { zoom: true, x: 0.5, y: 0.5, dx: 0, dy: -200, width: 800, height: 450 };
    expect(wheeled(FIT, wheel).zoom).toBeCloseTo(Math.E);
    expect(wheeled(FIT, { ...wheel, dy: 200 }).zoom).toBeCloseTo(1 / Math.E);
    const panned = wheeled({ zoom: 2, x: 0.5, y: 0.5 }, { ...wheel, zoom: false, dx: 80, dy: 0 });
    expect(panned.x).toBeCloseTo(0.55);
  });

  it("tells a page that loads behind the front one how it is looked at", () => {
    const zoomed = { ...still, view: { zoom: 2, x: 0.3, y: 0.4 } };
    expect(preparing(1, zoomed).map(({ message }) => message)).toContainEqual({
      type: "view",
      zoom: 2,
      x: 0.3,
      y: 0.4,
    });
    expect(postsFor(still, zoomed, [])).toEqual([
      { frame: 1, message: { type: "view", zoom: 2, x: 0.3, y: 0.4 } },
    ]);
    expect(preparing(1, still).map(({ message }) => message.type)).not.toContain("view");
  });
});

describe("snapping a drag on the picture", () => {
  it("snaps to the safe areas only while their guides are shown", () => {
    expect(snapModeOf(true, "off")).toBe("on");
    expect(snapModeOf(true, "safe")).toBe("safe");
    expect(snapModeOf(true, "grid")).toBe("safe");
    expect(snapModeOf(false, "grid")).toBe("off");
  });

  it("is told to the front page when it changes, and to a page that loads unless it is the usual", () => {
    expect(postsFor(still, { ...still, snap: "off" }, [])).toEqual([
      { frame: 1, message: { type: "snap", mode: "off" } },
    ]);
    expect(preparing(0, { ...still, snap: "safe" }).map(({ message }) => message.type)).toEqual([
      "seek",
      "snap",
      "sync",
    ]);
    expect(preparing(0, still).map(({ message }) => message.type)).not.toContain("snap");
  });
});

describe("the guides over the picture", () => {
  it("steps from none to the safe boxes, to those with a grid, and back", () => {
    expect(nextGuides("off")).toBe("safe");
    expect(nextGuides("safe")).toBe("grid");
    expect(nextGuides("grid")).toBe("off");
  });

  it("lies on the whole screen at Fit, and follows a zoomed-in view", () => {
    expect(pictureBox(FIT)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
    expect(pictureBox({ zoom: 2, x: 0.25, y: 0.75 })).toEqual({ x: 0, y: -1, w: 2, h: 2 });
    expect(pictureBox({ zoom: 0.5, x: 0.5, y: 0.5 })).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  });

  it("draws square cells in both shapes", () => {
    expect(gridOf(false)).toEqual({ columns: 16, rows: 9 });
    expect(gridOf(true)).toEqual({ columns: 9, rows: 16 });
  });
});

describe("a run of pushes by the arrows", () => {
  const scene = { type: "canvas", say: "", items: [{ id: "box", x: 0.1 }] } as never;
  const moved = { type: "canvas", say: "", items: [{ id: "box", x: 0.2 }] } as never;
  const at = { scene: 2, places: ["item:box"], time: 3, current: moved };
  const run = { scene: 2, places: ["item:box"], time: 3, base: scene, last: moved, dx: 4, dy: 0 };

  it("goes on from where it started, with the pixels added", () => {
    expect(nudgeFrom(run, at, 1, 10)).toEqual({ base: scene, dx: 5, dy: 10 });
  });

  it("starts again when anything else changed: the scene, the things, the moment", () => {
    const fresh = { base: moved, dx: 1, dy: 0 };
    expect(nudgeFrom(null, at, 1, 0)).toEqual(fresh);
    expect(nudgeFrom({ ...run, last: scene }, at, 1, 0)).toEqual(fresh);
    expect(nudgeFrom(run, { ...at, places: ["item:dot"] }, 1, 0)).toEqual(fresh);
    expect(nudgeFrom(run, { ...at, time: 4 }, 1, 0)).toEqual(fresh);
    expect(nudgeFrom(run, { ...at, scene: 1 }, 1, 0)).toEqual(fresh);
  });
});
