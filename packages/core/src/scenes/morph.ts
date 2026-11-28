// The outline of one drawn shape turning into the outline of another. GSAP core tweens a path's
// `d` number by number when both paths are written the same way, so both outlines are resampled
// here, at build time, into the same number of points, and the second is turned and started so
// that each point travels as short a way as it can.
import type { Point } from "../sketch/sketch.ts";

/** A drawn line as the points it runs through, in the pixels of the board. */
export interface Outline {
  readonly points: ReadonlyArray<Point>;
  /** A rect or an ellipse goes all the way round; a line, an arrow and a pen stroke have two ends. */
  readonly closed: boolean;
  /** A line and an arrow run one way, since the head belongs to the end. A pen stroke may turn round. */
  readonly fixed: boolean;
}

/** How many steps the outline is cut into: fine enough that a corner still reads as one. */
export const STEPS = 96;

/**
 * The outline as `steps + 1` points at even distances along it. A closed outline ends where it
 * starts, so open and closed outlines are written the same way and can turn into each other.
 */
export function resample(outline: Outline, steps = STEPS): Point[] {
  const points = outline.closed ? [...outline.points, outline.points[0]!] : [...outline.points];
  if (points.length < 2) return Array.from({ length: steps + 1 }, () => points[0] ?? [0, 0]);
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    lengths.push(lengths[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = lengths.at(-1)!;
  const out: Point[] = [];
  let at = 1;
  for (let n = 0; n <= steps; n++) {
    const want = (total * n) / steps;
    while (at < points.length - 1 && lengths[at]! < want) at++;
    const [a, b] = [points[at - 1]!, points[at]!];
    const span = lengths[at]! - lengths[at - 1]!;
    const k = span > 0 ? Math.min(1, Math.max(0, (want - lengths[at - 1]!) / span)) : 0;
    out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]);
  }
  return out;
}

const centred = (points: ReadonlyArray<Point>): Point[] => {
  const cx = points.reduce((sum, [x]) => sum + x, 0) / points.length;
  const cy = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
  return points.map(([x, y]) => [x - cx, y - cy]);
};

/** The ways a resampled outline may be walked: from any point and either way round when closed. */
function walks(points: ReadonlyArray<Point>, outline: Outline): Point[][] {
  if (outline.fixed) return [[...points]];
  if (!outline.closed) return [[...points], [...points].reverse()];
  const ring = points.slice(0, -1);
  const out: Point[][] = [];
  for (const way of [ring, [...ring].reverse()])
    for (let start = 0; start < way.length; start++) {
      const walk = [...way.slice(start), ...way.slice(0, start)];
      out.push([...walk, walk[0]!]);
    }
  return out;
}

const distance = (a: ReadonlyArray<Point>, b: ReadonlyArray<Point>) => {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += (a[i]![0] - b[i]![0]) ** 2 + (a[i]![1] - b[i]![1]) ** 2;
  return sum;
};

/**
 * Both outlines as the same number of points, matched so that the shapes line up: each is
 * compared around its own middle, so a shape that also travels still turns the short way.
 * Only one side is turned: the closed one, the one that may run either way, or the second.
 */
export function matched(from: Outline, to: Outline): [Point[], Point[]] {
  const [a, b] = [resample(from), resample(to)];
  const turnFrom = !to.closed && (from.closed || (to.fixed && !from.fixed));
  const [still, turning, outline] = turnFrom ? [b, a, from] : [a, b, to];
  const target = centred(still);
  let best = turning;
  let least = Number.POSITIVE_INFINITY;
  for (const walk of walks(turning, outline)) {
    const cost = distance(centred(walk), target);
    if (cost < least) [best, least] = [walk, cost];
  }
  return turnFrom ? [best, still] : [still, best];
}

const n = (value: number) => Math.round(value * 10) / 10;

/** Points as a path GSAP can tween into another path of the same length: one move, then lines. */
export const pathOf = (points: ReadonlyArray<Point>): string =>
  points.map(([x, y], i) => `${i ? "L" : "M"}${n(x)} ${n(y)}`).join("");

/**
 * The head of an arrow at the end of `points`, `size` pixels long, as one path of three points.
 * A shape without a head gets three points on its end, so a head can grow out of it or shrink into it.
 */
export function headOf(points: ReadonlyArray<Point>, size: number, arrow: boolean): string {
  const end = points.at(-1)!;
  if (!arrow) return pathOf([end, end, end]);
  // The direction of the last stretch, measured over a few steps so a wobble does not turn it.
  const back = points[Math.max(0, points.length - 4)]!;
  const angle = Math.atan2(end[1] - back[1], end[0] - back[0]);
  const tip = (turn: number): Point => [
    end[0] - size * Math.cos(angle + turn),
    end[1] - size * Math.sin(angle + turn),
  ];
  return pathOf([tip(0.45), end, tip(-0.45)]);
}

/** Turns points by `degrees` around `centre`, the way GSAP turns an item around the middle of its box. */
export const turned = (points: ReadonlyArray<Point>, degrees: number, centre: Point): Point[] => {
  if (!degrees) return [...points];
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return points.map(([x, y]) => {
    const [dx, dy] = [x - centre[0], y - centre[1]];
    return [centre[0] + dx * cos - dy * sin, centre[1] + dx * sin + dy * cos];
  });
};
