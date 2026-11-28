import { expect, it } from "vite-plus/test";
import type { Point } from "../sketch/sketch.ts";
import { STEPS, headOf, matched, pathOf, resample, turned } from "./morph.ts";
import { onto } from "./moves.ts";

const square: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];

it("resamples an outline into evenly spaced points, closed ones back to the start", () => {
  const ring = resample({ points: square, closed: true, fixed: false });
  expect(ring).toHaveLength(STEPS + 1);
  expect(ring[0]).toEqual([0, 0]);
  expect(ring.at(-1)).toEqual([0, 0]);
  // Four sides of 100 in 96 steps: each step is 400 / 96 long.
  expect(Math.hypot(ring[1]![0] - ring[0]![0], ring[1]![1] - ring[0]![1])).toBeCloseTo(400 / STEPS);
  const open = resample(
    {
      points: [
        [0, 0],
        [10, 0],
      ],
      closed: false,
      fixed: true,
    },
    2,
  );
  expect(open).toEqual([
    [0, 0],
    [5, 0],
    [10, 0],
  ]);
});

it("starts the second outline where the first one does, so no point crosses the shape", () => {
  // The same square walked from another corner and the other way round.
  const other: Point[] = [
    [100, 100],
    [100, 0],
    [0, 0],
    [0, 100],
  ];
  const [from, to] = matched(
    { points: square, closed: true, fixed: false },
    { points: other, closed: true, fixed: false },
  );
  for (let i = 0; i < from.length; i++) {
    expect(to[i]![0]).toBeCloseTo(from[i]![0]);
    expect(to[i]![1]).toBeCloseTo(from[i]![1]);
  }
});

it("keeps the way a line runs, since the head of an arrow belongs to its end", () => {
  const [from, to] = matched(
    {
      points: [
        [0, 0],
        [100, 0],
      ],
      closed: false,
      fixed: true,
    },
    {
      points: [
        [100, 50],
        [0, 50],
      ],
      closed: false,
      fixed: true,
    },
  );
  expect(from[0]).toEqual([0, 0]);
  expect(to[0]).toEqual([100, 50]);
});

it("writes points as a path of one move and lines, and draws a head only on an arrow", () => {
  expect(
    pathOf([
      [0, 0],
      [1.25, 2],
    ]),
  ).toBe("M0 0L1.3 2");
  expect(
    headOf(
      [
        [0, 0],
        [10, 0],
      ],
      5,
      false,
    ),
  ).toBe("M10 0L10 0L10 0");
  expect(
    headOf(
      [
        [0, 0],
        [10, 0],
      ],
      5,
      true,
    ),
  ).toBe("M5.5 -2.2L10 0L5.5 2.2");
});

it("turns points around the middle of their box", () => {
  const [point] = turned([[10, 0]], 90, [0, 0]);
  expect(point![0]).toBeCloseTo(0);
  expect(point![1]).toBeCloseTo(10);
});

it("lays a thing over another as seen, through the scale and the turn of both wrappers", () => {
  const square = { left: 0, top: 0, width: 100, height: 100 };
  expect(
    onto(
      { box: square, scale: 1, turn: 0 },
      { box: { left: 300, top: 50, width: 50, height: 200 }, scale: 1, turn: 0 },
    ),
  ).toEqual({ x: 300, y: 50, rotation: 0, scaleX: 0.5, scaleY: 2 });
  // Twice as large and a quarter turn around its middle: its top left corner is seen at 150, -50.
  const seen = onto({ box: square, scale: 1, turn: 0 }, { box: square, scale: 2, turn: 90 });
  expect(seen.x).toBeCloseTo(150);
  expect(seen.y).toBeCloseTo(-50);
  expect(seen).toMatchObject({ rotation: 90, scaleX: 2, scaleY: 2 });
  // And back: from inside that wrapper onto the plain square.
  const back = onto({ box: square, scale: 2, turn: 90 }, { box: square, scale: 1, turn: 0 });
  expect(back.x).toBeCloseTo(25);
  expect(back.y).toBeCloseTo(75);
  expect(back).toMatchObject({ rotation: -90, scaleX: 0.5, scaleY: 0.5 });
  // Words keep their shape: they grow by their height alone.
  expect(
    onto(
      { box: square, scale: 1, turn: 0, words: true },
      { box: { left: 0, top: 0, width: 400, height: 50 }, scale: 1, turn: 0 },
    ),
  ).toMatchObject({ scaleX: 0.5, scaleY: 0.5 });
});
