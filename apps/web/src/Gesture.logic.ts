// The route of a drag recorded while moves are: the pointer's way, sampled with the second of the
// sentence each point was at, cut down to the few legs a sentence may hold.
import { LIMITS } from "@sketchcast/core/limits";

// One sample of a recorded drag: seconds since it began, and how far the thing was pushed by then,
// as shares of the picture.
export interface Sample {
  readonly t: number;
  readonly dx: number;
  readonly dy: number;
}

// One leg of the route: it leaves `start` seconds into the drag, arrives at `end`, and ends pushed
// by (dx, dy).
export interface Leg {
  readonly start: number;
  readonly end: number;
  readonly dx: number;
  readonly dy: number;
}

// How far a point may stray from the line between two kept ones before it is kept too, as a share
// of the picture: about twenty pixels of a wide video.
export const TOLERANCE = 0.01;
// Closer than this to a kept point (about four pixels), the hand counts as standing on it: a pause
// there is a wait, not a slow leg.
const STILL = 0.002;

const distance = (a: Sample, b: Sample) => Math.hypot(a.dx - b.dx, a.dy - b.dy);

// How far `p` is from the segment between `a` and `b`.
const offLine = (p: Sample, a: Sample, b: Sample) => {
  const [vx, vy] = [b.dx - a.dx, b.dy - a.dy];
  const length = vx * vx + vy * vy;
  if (length === 0) return distance(p, a);
  const k = Math.min(1, Math.max(0, ((p.dx - a.dx) * vx + (p.dy - a.dy) * vy) / length));
  return Math.hypot(p.dx - (a.dx + k * vx), p.dy - (a.dy + k * vy));
};

// The point between `from` and `to` that strays furthest from the line between them.
const furthest = (points: ReadonlyArray<Sample>, from: number, to: number) => {
  let [index, gap] = [-1, 0];
  for (let i = from + 1; i < to; i++) {
    const each = offLine(points[i]!, points[from]!, points[to]!);
    if (each > gap) [index, gap] = [i, each];
  }
  return { index, gap };
};

/**
 * Ramer–Douglas–Peucker with a budget: the indices of the points kept, first and last always. It
 * splits the leg whose furthest point strays most, as long as that point is further than
 * `tolerance` and there are fewer than `most` legs, so the corners that matter most are kept first.
 */
export const simplify = (
  points: ReadonlyArray<Sample>,
  tolerance: number,
  most: number,
): ReadonlyArray<number> => {
  if (points.length < 2) return points.map((_, i) => i);
  const kept = [0, points.length - 1];
  while (kept.length - 1 < most) {
    let best = { at: -1, index: -1, gap: tolerance };
    for (let leg = 0; leg < kept.length - 1; leg++) {
      const found = furthest(points, kept[leg]!, kept[leg + 1]!);
      if (found.gap > best.gap) best = { at: leg + 1, ...found };
    }
    if (best.index < 0) break;
    kept.splice(best.at, 0, best.index);
  }
  return kept;
};

// The samples in the order of their time, each second once (the last one wins), starting from
// where the thing stood.
const tidy = (samples: ReadonlyArray<Sample>): ReadonlyArray<Sample> => {
  const sorted = samples.toSorted((a, b) => a.t - b.t);
  const once = sorted.filter((each, i) => sorted[i + 1]?.t !== each.t);
  return once[0]?.t === 0 ? once : [{ t: 0, dx: 0, dy: 0 }, ...once];
};

// When the hand reached a kept point and when it left it: the run of samples around it that stay
// within `STILL` of it.
const stay = (points: ReadonlyArray<Sample>, at: number) => {
  let [first, last] = [at, at];
  while (first > 0 && distance(points[first - 1]!, points[at]!) <= STILL) first--;
  while (last < points.length - 1 && distance(points[last + 1]!, points[at]!) <= STILL) last++;
  return { reached: points[first]!.t, left: points[last]!.t };
};

/**
 * The legs of a recorded drag, at most `most` of them. Each leaves when the hand left the point
 * before and arrives when it reached the next, so a pause at a corner is a wait there. A leg takes
 * as long as a move may: one slower than that leaves later and still arrives on time.
 */
export const legsOf = (samples: ReadonlyArray<Sample>, most: number): ReadonlyArray<Leg> => {
  const points = tidy(samples);
  if (most < 1 || points.every((each) => distance(each, points[0]!) <= STILL)) return [];
  const kept = simplify(points, TOLERANCE, most);
  const [shortest, longest] = [LIMITS.moveFor[0]!, LIMITS.moveFor[1]!];
  return kept.slice(1).map((index, n) => {
    const end = stay(points, index).reached;
    const left = stay(points, kept[n]!).left;
    const start = Math.max(Math.min(left, end - shortest), end - longest, 0);
    const point = points[index]!;
    return { start, end: Math.max(end, start + shortest), dx: point.dx, dy: point.dy };
  });
};
