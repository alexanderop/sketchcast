// Snapping a dragged selection: to the frame's edges and middle, the other things' edges and
// middles, extra lines (the safe areas), and equal gaps from its neighbours. One space of pixels.
// The program monitor's page runs these functions as written (`SNAP_SOURCE`), so each may call
// only the others and the built-ins.

export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A line to snap to, at `at` on its axis, drawn from `from` to `to` across it. */
export interface Line {
  readonly at: number;
  readonly from: number;
  readonly to: number;
}

/** Lines across the x axis (upright ones, at an x) and across the y axis (level ones, at a y). */
export interface Lines {
  readonly xs: ReadonlyArray<Line>;
  readonly ys: ReadonlyArray<Line>;
}

export type Axis = "x" | "y";

/** A line the selection lies on, as it is drawn: upright for "x", level for "y". */
export interface Guide extends Line {
  readonly axis: Axis;
}

/** One of two equal gaps on an axis, from `from` to `to`, drawn at `at` across it. */
export interface Gap {
  readonly axis: Axis;
  readonly from: number;
  readonly to: number;
  readonly at: number;
}

export interface Snapped {
  readonly x: number;
  readonly y: number;
  readonly guides: ReadonlyArray<Guide>;
  readonly gaps: ReadonlyArray<Gap>;
}

/**
 * The lines of a frame: its edges and middle, the edges and middles of the boxes on it, and extra
 * lines given as shares of the frame (the safe areas). Each is drawn across what it belongs to.
 */
export function snapLines(
  frame: Box,
  boxes: ReadonlyArray<Box>,
  extra: { readonly xs: ReadonlyArray<number>; readonly ys: ReadonlyArray<number> },
): Lines {
  const [right, bottom] = [frame.left + frame.width, frame.top + frame.height];
  const xs: Array<Line> = [0, 0.5, 1, ...extra.xs].map((share) => ({
    at: frame.left + share * frame.width,
    from: frame.top,
    to: bottom,
  }));
  const ys: Array<Line> = [0, 0.5, 1, ...extra.ys].map((share) => ({
    at: frame.top + share * frame.height,
    from: frame.left,
    to: right,
  }));
  for (const box of boxes) {
    for (const at of [box.left, box.left + box.width / 2, box.left + box.width])
      xs.push({ at, from: box.top, to: box.top + box.height });
    for (const at of [box.top, box.top + box.height / 2, box.top + box.height])
      ys.push({ at, from: box.left, to: box.left + box.width });
  }
  return { xs, ys };
}

/**
 * The smallest push that puts one of `edges` on a line within `near`. None when nothing is near,
 * or when two lines as near pull opposite ways: the selection then stays where it was dragged.
 */
export function nearestOn(
  edges: ReadonlyArray<number>,
  lines: ReadonlyArray<Line>,
  near: number,
): number | null {
  let best: number | null = null;
  let apart = false;
  for (const edge of edges)
    for (const line of lines) {
      const push = line.at - edge;
      if (Math.abs(push) > near) continue;
      if (best === null || Math.abs(push) < Math.abs(best) - 1e-6) {
        best = push;
        apart = false;
      } else if (Math.abs(Math.abs(push) - Math.abs(best)) <= 1e-6 && push * best < 0) apart = true;
    }
  return apart ? null : best;
}

/** The lines that `edges` lie on, each drawn across them and the span `from`..`to` together. */
export function guidesOn(
  axis: Axis,
  edges: ReadonlyArray<number>,
  from: number,
  to: number,
  lines: ReadonlyArray<Line>,
): Array<Guide> {
  // Lines less than a pixel apart are one guide.
  const found: Array<Guide> = [];
  for (const line of lines) {
    if (!edges.some((edge) => Math.abs(edge - line.at) < 0.5)) continue;
    const n = found.findIndex((guide) => Math.abs(guide.at - line.at) < 1);
    const was = n < 0 ? undefined : found[n];
    const guide = {
      axis,
      at: was?.at ?? line.at,
      from: Math.min(from, line.from, was?.from ?? from),
      to: Math.max(to, line.to, was?.to ?? to),
    };
    if (n < 0) found.push(guide);
    else found[n] = guide;
  }
  return found;
}

/** A box along an axis: its start and end, then its start and end across the axis. */
export function spanOf(box: Box, axis: Axis): readonly [number, number, number, number] {
  return axis === "x"
    ? [box.left, box.left + box.width, box.top, box.top + box.height]
    : [box.top, box.top + box.height, box.left, box.left + box.width];
}

/**
 * Where `box` would start on an axis to stand at equal gaps between its nearest neighbours, or
 * beyond one at the gap it keeps from the next, with the two gaps. Only boxes beside it across the
 * axis count, and a place only if the box, moved there, finds it again and so draws its gaps.
 */
export function spacingsOn(
  axis: Axis,
  box: Box,
  boxes: ReadonlyArray<Box>,
  settled = false,
): Array<{ readonly start: number; readonly gaps: ReadonlyArray<Gap> }> {
  const [lo, hi, c0, c1] = spanOf(box, axis);
  const size = hi - lo;
  const beside = (other: Box, a: number, z: number) => {
    const [, , o0, o1] = spanOf(other, axis);
    return o0 < z && o1 > a;
  };
  // Across the axis, the middle of what two boxes share: where their gap is drawn.
  const across = (one: Box, two: Box) => {
    const [, , a0, a1] = spanOf(one, axis);
    const [, , b0, b1] = spanOf(two, axis);
    return (Math.max(a0, b0) + Math.min(a1, b1)) / 2;
  };
  const middle = (lo + hi) / 2;
  const row = boxes.filter((other) => beside(other, c0, c1));
  const nearestBefore = (of: Box, pool: ReadonlyArray<Box>, edge: number) => {
    let found: Box | null = null;
    for (const other of pool) {
      const end = spanOf(other, axis)[1];
      if (other !== of && end <= edge && (found === null || end > spanOf(found, axis)[1]))
        found = other;
    }
    return found;
  };
  const nearestAfter = (of: Box, pool: ReadonlyArray<Box>, edge: number) => {
    let found: Box | null = null;
    for (const other of pool) {
      const start = spanOf(other, axis)[0];
      if (other !== of && start >= edge && (found === null || start < spanOf(found, axis)[0]))
        found = other;
    }
    return found;
  };
  const gap = (from: number, to: number, at: number): Gap => ({ axis, from, to, at });
  const places: Array<{ start: number; gaps: ReadonlyArray<Gap> }> = [];
  const before = nearestBefore(box, row, middle);
  const after = nearestAfter(box, row, middle);
  if (before && after) {
    const [a, c] = [spanOf(before, axis)[1], spanOf(after, axis)[0]];
    const start = (a + c - size) / 2;
    if (start >= a)
      places.push({
        start,
        gaps: [gap(a, start, across(box, before)), gap(start + size, c, across(box, after))],
      });
  }
  if (before) {
    const [b0, b1] = spanOf(before, axis);
    const [, , o0, o1] = spanOf(before, axis);
    const next = nearestBefore(
      before,
      boxes.filter((other) => beside(other, o0, o1)),
      b0,
    );
    if (next) {
      const end = spanOf(next, axis)[1];
      places.push({
        start: b1 + (b0 - end),
        gaps: [gap(end, b0, across(before, next)), gap(b1, b1 + (b0 - end), across(box, before))],
      });
    }
  }
  if (after) {
    const [a0, a1] = spanOf(after, axis);
    const [, , o0, o1] = spanOf(after, axis);
    const next = nearestAfter(
      after,
      boxes.filter((other) => beside(other, o0, o1)),
      a1,
    );
    if (next) {
      const start = spanOf(next, axis)[0];
      places.push({
        start: a0 - (start - a1) - size,
        gaps: [gap(a0 - (start - a1), a0, across(box, after)), gap(a1, start, across(after, next))],
      });
    }
  }
  if (settled) return places;
  return places.filter((place) => {
    const there = axis === "x" ? { ...box, left: place.start } : { ...box, top: place.start };
    return spacingsOn(axis, there, boxes, true).some(
      (again) => Math.abs(again.start - place.start) < 0.5,
    );
  });
}

/**
 * A selection whose box was `box` when the drag began, dragged by (x, y): the push that lands its
 * edges or middle on the nearest line within `near` on each axis, or at equal gaps between the
 * other boxes, and what to draw for it.
 */
export function snapMove(input: {
  readonly box: Box;
  readonly x: number;
  readonly y: number;
  readonly lines: Lines;
  readonly boxes: ReadonlyArray<Box>;
  readonly near: number;
}): Snapped {
  const { box, lines, boxes, near } = input;
  const moved = { ...box, left: box.left + input.x, top: box.top + input.y };
  // Equal gaps on one axis count only the boxes beside it across the axis, so each axis snaps
  // from where the other one has already put it.
  const pick = (axis: Axis, from: Box) => {
    const [lo, hi] = spanOf(from, axis);
    let best = nearestOn([lo, (lo + hi) / 2, hi], axis === "x" ? lines.xs : lines.ys, near);
    for (const place of spacingsOn(axis, from, boxes)) {
      const push = place.start - lo;
      if (Math.abs(push) <= near && (best === null || Math.abs(push) < Math.abs(best) - 1e-6))
        best = push;
    }
    return best ?? 0;
  };
  // Until both agree: a y snap can bring the x snap's neighbours, and that x snap can take the
  // y snap away again.
  let [dx, dy] = [Number.NaN, pick("y", moved)];
  for (let round = 0; round < 3; round++) {
    const x = pick("x", { ...moved, top: moved.top + dy });
    const y = pick("y", { ...moved, left: moved.left + x });
    const agreed = x === dx && y === dy;
    [dx, dy] = [x, y];
    if (agreed) break;
  }
  const at = { ...moved, left: moved.left + dx, top: moved.top + dy };
  const guides: Array<Guide> = [];
  const gaps: Array<Gap> = [];
  for (const axis of ["x", "y"] as const) {
    const [lo, hi, c0, c1] = spanOf(at, axis);
    guides.push(
      ...guidesOn(axis, [lo, (lo + hi) / 2, hi], c0, c1, axis === "x" ? lines.xs : lines.ys),
    );
    const equal = spacingsOn(axis, at, boxes).find((place) => Math.abs(place.start - lo) < 0.5);
    if (equal) gaps.push(...equal.gaps);
  }
  return { x: input.x + dx, y: input.y + dy, guides, gaps };
}

/**
 * An edge or an end dragged by (x, y) from (ax, ay), as a corner or the end of a line is: the push
 * that lands it on the nearest line within `near` on each axis. `box` is what it belongs to, which
 * a guide is drawn across. An axis whose `a` is null does not snap.
 */
export function snapPoint(input: {
  readonly ax: number | null;
  readonly ay: number | null;
  readonly x: number;
  readonly y: number;
  readonly box: Box;
  readonly lines: Lines;
  readonly near: number;
}): Snapped {
  const { ax, ay, box, lines, near } = input;
  const dx = ax === null ? 0 : (nearestOn([ax + input.x], lines.xs, near) ?? 0);
  const dy = ay === null ? 0 : (nearestOn([ay + input.y], lines.ys, near) ?? 0);
  const [px, py] = [(ax ?? 0) + input.x + dx, (ay ?? 0) + input.y + dy];
  const guides = [
    ...(ax === null
      ? []
      : guidesOn("x", [px], Math.min(box.top, py), Math.max(box.top + box.height, py), lines.xs)),
    ...(ay === null
      ? []
      : guidesOn("y", [py], Math.min(box.left, px), Math.max(box.left + box.width, px), lines.ys)),
  ];
  return { x: input.x + dx, y: input.y + dy, guides, gaps: [] };
}

/** The functions above as source, for the page of the program monitor. */
export const SNAP_SOURCE = [snapLines, nearestOn, guidesOn, spanOf, spacingsOn, snapMove, snapPoint]
  .map(String)
  .join("\n");
