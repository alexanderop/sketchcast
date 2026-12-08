import { LIMITS } from "@sketchcast/core/limits";
import { describe, expect, it } from "vite-plus/test";

import { legsOf, type Sample, simplify, TOLERANCE } from "./Gesture.logic.ts";

// A hand that goes along straight lines between corners, at a steady pace: `per` seconds a leg,
// sampled sixty times a second.
const walk = (corners: ReadonlyArray<readonly [number, number]>, per = 1): Array<Sample> => {
  const samples: Array<Sample> = [{ t: 0, dx: corners[0]![0], dy: corners[0]![1] }];
  corners.slice(1).forEach(([x, y], leg) => {
    const [x0, y0] = corners[leg]!;
    for (let f = 1; f <= 60; f++) {
      const k = f / 60;
      samples.push({ t: leg * per + k * per, dx: x0 + (x - x0) * k, dy: y0 + (y - y0) * k });
    }
  });
  return samples;
};
const L: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.3, 0],
  [0.3, 0.2],
];

describe("simplify", () => {
  it("keeps the corners of an L and drops the points along its legs", () => {
    const points = walk(L);
    expect(simplify(points, TOLERANCE, 4)).toEqual([0, 60, 120]);
  });

  it("keeps only the ends of a straight line, however many points it has", () => {
    expect(
      simplify(
        walk([
          [0, 0],
          [0.5, 0.25],
        ]),
        TOLERANCE,
        4,
      ),
    ).toEqual([0, 60]);
  });

  it("keeps at most the legs it is allowed, the corners that matter most first", () => {
    // A zigzag of six legs, the third corner the furthest out.
    const zigzag = walk([
      [0, 0],
      [0.1, 0.1],
      [0.2, 0],
      [0.3, 0.3],
      [0.4, 0],
      [0.5, 0.1],
      [0.6, 0],
    ]);
    const kept = simplify(zigzag, TOLERANCE, 4);
    expect(kept).toHaveLength(5);
    expect(kept[0]).toBe(0);
    expect(kept.at(-1)).toBe(360);
    expect(kept).toContain(180);
    expect(simplify(zigzag, TOLERANCE, 1)).toEqual([0, 360]);
  });

  it("leaves one or no point as it is", () => {
    expect(simplify([], TOLERANCE, 4)).toEqual([]);
    expect(simplify([{ t: 0, dx: 0, dy: 0 }], TOLERANCE, 4)).toEqual([0]);
  });
});

describe("legsOf", () => {
  it("turns an L into two legs that leave and arrive when the hand did", () => {
    expect(legsOf(walk(L), 4)).toEqual([
      { start: 0, end: 1, dx: 0.3, dy: 0 },
      { start: 1, end: 2, dx: 0.3, dy: 0.2 },
    ]);
  });

  it("waits at a corner the hand rested on, so the next leg is not slow", () => {
    const first = walk(L.slice(0, 2));
    const rest = [
      { t: 1.5, dx: 0.3, dy: 0 },
      ...walk(L.slice(1)).map((s) => ({ ...s, t: s.t + 1.5 })),
    ];
    expect(legsOf([...first, ...rest], 4)).toEqual([
      { start: 0, end: 1, dx: 0.3, dy: 0 },
      { start: 1.5, end: 2.5, dx: 0.3, dy: 0.2 },
    ]);
  });

  it("starts the first leg when the hand set off, not when it pressed", () => {
    const late = [{ t: 0, dx: 0, dy: 0 }, ...walk(L).map((s) => ({ ...s, t: s.t + 0.8 }))];
    expect(legsOf(late, 4)[0]).toEqual({ start: 0.8, end: 1.8, dx: 0.3, dy: 0 });
  });

  it("keeps every leg inside the length a move may take", () => {
    const [shortest, longest] = LIMITS.moveFor as [number, number];
    // A slow leg of five seconds leaves later and still arrives on time.
    expect(legsOf(walk(L.slice(0, 2), 5), 4)).toEqual([
      { start: 5 - longest, end: 5, dx: 0.3, dy: 0 },
    ]);
    // A flick of a hundredth of a second still takes the shortest move.
    const flick = [
      { t: 0, dx: 0, dy: 0 },
      { t: 0.01, dx: 0.2, dy: 0 },
    ];
    expect(legsOf(flick, 4)).toEqual([{ start: 0, end: shortest, dx: 0.2, dy: 0 }]);
  });

  it("gives no more legs than the sentence has room for, and none for a hand that stood still", () => {
    expect(legsOf(walk(L), 1)).toEqual([{ start: 0, end: 2, dx: 0.3, dy: 0.2 }]);
    expect(legsOf(walk(L), 0)).toEqual([]);
    expect(
      legsOf(
        walk([
          [0, 0],
          [0.001, 0.001],
        ]),
        4,
      ),
    ).toEqual([]);
  });

  it("starts from where the thing stood when the samples miss the first moment", () => {
    expect(legsOf([{ t: 0.5, dx: 0.2, dy: 0 }], 4)).toEqual([
      { start: 0, end: 0.5, dx: 0.2, dy: 0 },
    ]);
  });
});
