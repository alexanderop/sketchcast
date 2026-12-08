import { describe, expect, it } from "vite-plus/test";
import {
  type Box,
  nearestOn,
  SNAP_SOURCE,
  snapLines,
  snapMove,
  snapPoint,
  spacingsOn,
} from "./snap.logic.ts";

const frame: Box = { left: 0, top: 0, width: 1000, height: 500 };
const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
});
const none = { xs: [], ys: [] };

describe("snapping a dragged selection", () => {
  it("lands its middle on the frame's middle when it comes near", () => {
    const moving = box(100, 100, 100, 50);
    // Dragged so its middle is at x 497 and y 223: both within 6 of the frame's middle.
    const snapped = snapMove({
      box: moving,
      x: 347,
      y: 98,
      lines: snapLines(frame, [], none),
      boxes: [],
      near: 6,
    });
    expect([snapped.x, snapped.y]).toEqual([350, 100]);
    expect(snapped.guides).toContainEqual({ axis: "x", at: 500, from: 0, to: 500 });
    expect(snapped.guides).toContainEqual({ axis: "y", at: 250, from: 0, to: 1000 });
  });

  it("does not snap what is farther than the reach", () => {
    const snapped = snapMove({
      box: box(100, 100, 100, 50),
      x: 340,
      y: 30,
      lines: snapLines(frame, [], none),
      boxes: [],
      near: 6,
    });
    expect([snapped.x, snapped.y]).toEqual([340, 30]);
    expect(snapped.guides).toEqual([]);
  });

  it("lines its left edge up with another box's right edge, the guide spanning both", () => {
    const other = box(600, 300, 100, 100);
    const snapped = snapMove({
      box: box(100, 40, 80, 40),
      x: 603,
      y: 0,
      lines: snapLines(frame, [other], none),
      boxes: [other],
      near: 6,
    });
    expect(snapped.x).toBe(600);
    expect(snapped.guides).toContainEqual({ axis: "x", at: 700, from: 40, to: 400 });
  });

  it("snaps to the extra lines, given as shares of the frame", () => {
    const snapped = snapMove({
      box: box(0, 0, 10, 10),
      x: 52,
      y: 200,
      lines: snapLines(frame, [], { xs: [0.05], ys: [] }),
      boxes: [],
      near: 6,
    });
    expect(snapped.x).toBe(50);
  });

  it("holds still when two lines as near pull opposite ways", () => {
    expect(
      nearestOn(
        [100],
        [
          { at: 103, from: 0, to: 1 },
          { at: 97, from: 0, to: 1 },
        ],
        6,
      ),
    ).toBe(null);
    expect(
      nearestOn(
        [100],
        [
          { at: 104, from: 0, to: 1 },
          { at: 97, from: 0, to: 1 },
        ],
        6,
      ),
    ).toBe(-3);
  });

  it("stands at equal gaps between two neighbours, and shows both gaps", () => {
    const [a, c] = [box(100, 200, 100, 50), box(500, 200, 100, 50)];
    // Room between them is 200..500; a box 100 wide stands evenly at 300.
    const snapped = snapMove({
      box: box(0, 210, 100, 20),
      x: 296,
      y: 0,
      lines: { xs: [], ys: [] },
      boxes: [a, c],
      near: 6,
    });
    expect(snapped.x).toBe(300);
    expect(snapped.gaps).toEqual([
      { axis: "x", from: 200, to: 300, at: 220 },
      { axis: "x", from: 400, to: 500, at: 220 },
    ]);
  });

  it("continues a row at the gap its neighbours keep", () => {
    const [a, b] = [box(100, 0, 100, 50), box(300, 0, 100, 50)];
    const places = spacingsOn("x", box(530, 0, 100, 50), [a, b]);
    expect(places.map((place) => place.start)).toContain(500);
  });

  it("ignores neighbours that are not beside it across the axis", () => {
    const [a, c] = [box(100, 0, 100, 50), box(500, 0, 100, 50)];
    expect(spacingsOn("x", box(298, 300, 100, 50), [a, c])).toEqual([]);
  });
});

describe("snapping a corner or the end of a line", () => {
  it("lands the corner on the nearest line on each axis", () => {
    const other = box(600, 300, 100, 100);
    const snapped = snapPoint({
      ax: 500,
      ay: 200,
      x: 96,
      y: 104,
      box: box(400, 100, 100, 100),
      lines: snapLines(frame, [other], none),
      near: 6,
    });
    expect([snapped.x, snapped.y]).toEqual([100, 100]);
    expect(snapped.guides.map((guide) => [guide.axis, guide.at])).toEqual([
      ["x", 600],
      ["y", 300],
    ]);
  });

  it("leaves an axis alone when its edge does not move", () => {
    const snapped = snapPoint({
      ax: null,
      ay: 200,
      x: 3,
      y: 48,
      box: box(0, 0, 100, 200),
      lines: snapLines(frame, [], none),
      near: 6,
    });
    expect([snapped.x, snapped.y]).toEqual([3, 50]);
  });
});

it("runs as source in the page, where every function finds the others", () => {
  const kit = new Function(`${SNAP_SOURCE}\nreturn { snapLines, snapMove };`)() as {
    snapLines: typeof snapLines;
    snapMove: typeof snapMove;
  };
  const snapped = kit.snapMove({
    box: box(100, 100, 100, 50),
    x: 347,
    y: 98,
    lines: kit.snapLines(frame, [], none),
    boxes: [],
    near: 6,
  });
  expect([snapped.x, snapped.y]).toEqual([350, 100]);
});

it("draws lines less than a pixel apart as one guide", () => {
  const snapped = snapMove({
    box: box(0, 0, 100, 10),
    x: 448,
    y: 200,
    lines: {
      xs: [
        { at: 500, from: 100, to: 120 },
        { at: 500.4, from: 300, to: 400 },
      ],
      ys: [],
    },
    boxes: [],
    near: 6,
  });
  expect(snapped.guides).toEqual([{ axis: "x", at: 500, from: 100, to: 400 }]);
});
