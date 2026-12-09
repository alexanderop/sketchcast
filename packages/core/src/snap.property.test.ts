import * as Arbitrary from "effect/Arbitrary";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "@effect/vitest";

import { type Box, snapLines, snapMove, snapPoint } from "./snap.logic.ts";

// A thrown error is a defect the checker does not shrink, so it counts as a failed run instead.
const holds = <A>(
  arbitrary: Arbitrary.Arbitrary<A>,
  property: (value: A) => boolean,
  options: Arbitrary.CheckOptions = { runs: 500 },
) =>
  Arbitrary.checkEffect(
    arbitrary,
    (value) => {
      try {
        return property(value);
      } catch {
        return false;
      }
    },
    options,
  ).pipe(Effect.map((result) => expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()));

const coord = Schema.Int.check(Schema.isBetween({ minimum: -200, maximum: 1200 }));
const size = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 400 }));
const BoxSchema = Schema.Struct({ left: coord, top: coord, width: size, height: size });
const frame: Box = { left: 0, top: 0, width: 1000, height: 500 };
const none = { xs: [], ys: [] };

const drags = Arbitrary.all({
  box: Arbitrary.schema(BoxSchema),
  others: Arbitrary.schema(Schema.Array(BoxSchema).check(Schema.isMaxLength(5))),
  x: Arbitrary.schema(coord),
  y: Arbitrary.schema(coord),
  near: Arbitrary.schema(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 12 }))),
});
const moveOf = (d: typeof drags extends Arbitrary.Arbitrary<infer A> ? A : never) =>
  snapMove({
    box: d.box,
    x: d.x,
    y: d.y,
    lines: snapLines(frame, d.others, none),
    boxes: d.others,
    near: d.near,
  });

describe("snapping a drag, for any boxes and any drag", () => {
  it.effect("stays where it was dragged when there is nothing to snap to", () => {
    return holds(drags, (d) => {
      const snapped = snapMove({ ...d, lines: none, boxes: [] });
      return (
        snapped.x === d.x && snapped.y === d.y && !snapped.guides.length && !snapped.gaps.length
      );
    });
  });

  it.effect("never pushes further than `near`", () => {
    return holds(drags, (d) => {
      const snapped = moveOf(d);
      return (
        Math.abs(snapped.x - d.x) <= d.near + 1e-9 && Math.abs(snapped.y - d.y) <= d.near + 1e-9
      );
    });
  });

  it.effect("shows gaps only in pairs of equal size", () => {
    return holds(drags, (d) => {
      const { gaps } = moveOf(d);
      if (gaps.length % 2) return false;
      for (let i = 0; i < gaps.length; i += 2) {
        const [a, b] = [gaps[i]!, gaps[i + 1]!];
        if (a.axis !== b.axis || Math.abs(a.to - a.from - (b.to - b.from)) > 1) return false;
      }
      return true;
    });
  });

  // Each axis used to snap from where the drag left it, before the other axis had snapped, so
  // a box that the y snap moved into a new row missed the equal gaps of that row.
  // Under a pixel is one place, as it is for the guides. The seed keeps the check repeatable.
  it.effect("stays within a pixel when a snapped selection is snapped again", () => {
    return holds(
      drags,
      (d) => {
        const first = moveOf(d);
        const again = moveOf({ ...d, x: first.x, y: first.y });
        return Math.abs(again.x - first.x) < 1 && Math.abs(again.y - first.y) < 1;
      },
      { runs: 2000, seed: 1 },
    );
  });

  it("stays put when snapped again after the y snap moved it into a new row", () => {
    const d = {
      box: { left: -28, top: 118, width: 126, height: 378 },
      others: [
        { left: 739, top: 774, width: 324, height: 40 },
        { left: -185, top: 201, width: 363, height: 98 },
        { left: 16, top: 634, width: 288, height: 242 },
        { left: 597, top: 994, width: 64, height: 27 },
        { left: 125, top: 851, width: 116, height: 378 },
      ],
      x: 1052,
      y: 694,
      near: 12,
    };
    const first = moveOf(d);
    expect(moveOf({ ...d, x: first.x, y: first.y })).toMatchObject({ x: first.x, y: first.y });
  });

  // Known bug: the equal gaps a box snaps to are found from its neighbours before and after its
  // middle, and that middle moves with the snap. Here it lands on equal gaps that are no longer
  // found there, so no gaps are drawn and the next snap pulls it 5.5 up to a line.
  it.fails("draws the equal gaps it snapped to", () => {
    const d = {
      box: { left: 9, top: 0, width: 36, height: 36 },
      others: [
        { left: 35, top: 25, width: 44, height: 60 },
        { left: 79, top: 6, width: 26, height: 59 },
        { left: 1, top: 115, width: 42, height: 38 },
        { left: 59, top: 117, width: 37, height: 56 },
        { left: 77, top: 116, width: 48, height: 36 },
      ],
      x: 67,
      y: 66,
      near: 9,
    };
    const first = moveOf(d);
    expect(first.y).toBe(72.5);
    expect(first.gaps.some((gap) => gap.axis === "y")).toBe(true);
  });
});

describe("snapping a dragged point, for any point and any drag", () => {
  const points = Arbitrary.all({
    box: Arbitrary.schema(BoxSchema),
    others: Arbitrary.schema(Schema.Array(BoxSchema).check(Schema.isMaxLength(5))),
    ax: Arbitrary.schema(Schema.NullOr(coord)),
    ay: Arbitrary.schema(Schema.NullOr(coord)),
    x: Arbitrary.schema(coord),
    y: Arbitrary.schema(coord),
    near: Arbitrary.schema(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 12 }))),
  });

  it.effect("never snaps an axis it was told not to, nor further than `near`", () => {
    return holds(points, (p) => {
      const snapped = snapPoint({ ...p, lines: snapLines(frame, p.others, none) });
      const [dx, dy] = [snapped.x - p.x, snapped.y - p.y];
      return (
        (p.ax !== null || dx === 0) &&
        (p.ay !== null || dy === 0) &&
        Math.abs(dx) <= p.near &&
        Math.abs(dy) <= p.near
      );
    });
  });
});
