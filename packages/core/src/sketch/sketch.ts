// Hand-drawn SVG paths in the Excalidraw look. Every edge is drawn twice, unless asked once, with
// small offsets. The offsets come from a seed, so the server and the browser
// produce the same path and a shape doesn't change between renders.
export type Point = readonly [number, number];

function random(seed: number): () => number {
  let state = (seed * 2654435761) >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const n = (value: number) => Math.round(value * 10) / 10;

function stroke(rand: () => number, from: Point, to: Point, wobble: number): string {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const offset = Math.min(wobble, length / 10);
  const jitter = () => (rand() - 0.5) * 2 * offset;
  const along = (t: number): Point => [
    from[0] + (to[0] - from[0]) * t + jitter(),
    from[1] + (to[1] - from[1]) * t + jitter(),
  ];
  const [start, first, second, end] = [along(0), along(0.35), along(0.7), along(1)];
  return `M${n(start[0])} ${n(start[1])}C${n(first[0])} ${n(first[1])} ${n(second[0])} ${n(second[1])} ${n(end[0])} ${n(end[1])}`;
}

function edges(rand: () => number, points: Point[], wobble: number, passes = 2): string {
  const parts: string[] = [];
  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < points.length - 1; i++)
      parts.push(stroke(rand, points[i]!, points[i + 1]!, wobble));
  }
  return parts.join("");
}

export function line(from: Point, to: Point, seed: number, wobble = 1.8, passes = 2): string {
  return edges(random(seed), [from, to], wobble, passes);
}

export function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  wobble = 1.8,
  passes = 2,
): string {
  const corners: Point[] = [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
    [x, y],
  ];
  return edges(random(seed), corners, wobble, passes);
}

export function arrow(from: Point, to: Point, seed: number): string {
  const { shaft, head } = arrowParts(from, to, seed);
  return shaft + head;
}

/**
 * An arrow as its shaft and its head, so the two can be drawn differently: a dashed shaft keeps
 * a solid head. `size` is how long the head's strokes are.
 */
export function arrowParts(
  from: Point,
  to: Point,
  seed: number,
  size = 11,
  passes = 2,
  wobble = 1.8,
): { shaft: string; head: string } {
  const rand = random(seed);
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const tip = (turn: number): Point => [
    to[0] - size * Math.cos(angle + turn),
    to[1] - size * Math.sin(angle + turn),
  ];
  const shaft = edges(rand, [from, to], wobble, passes);
  const shaky = wobble * 0.45;
  return {
    shaft,
    head: stroke(rand, tip(0.45), to, shaky) + stroke(rand, tip(-0.45), to, shaky),
  };
}

// Diagonal fill lines, the way Excalidraw fills a shape.
export function hachure(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  gap = 7,
  wobble = 0.8,
  inside?: (point: Point) => boolean,
): string {
  const rand = random(seed);
  const parts: string[] = [];
  for (let sum = x + y + gap; sum < x + width + y + height; sum += gap) {
    const startX = Math.max(x, sum - (y + height));
    const endY = Math.max(y, sum - (x + width));
    const from: Point = [startX, sum - startX];
    const to: Point = [sum - endY, endY];
    const kept: [Point, Point] | null = inside ? within(from, to, inside) : [from, to];
    if (kept) parts.push(stroke(rand, kept[0], kept[1], wobble));
  }
  return parts.join("");
}

/**
 * The part of the line from `from` to `to` inside a convex shape, found by looking along it and
 * closing in on both edges. Nothing when the line misses the shape.
 */
function within(from: Point, to: Point, inside: (point: Point) => boolean): [Point, Point] | null {
  const at = (k: number): Point => [
    from[0] + (to[0] - from[0]) * k,
    from[1] + (to[1] - from[1]) * k,
  ];
  const steps = 48;
  const hits = Array.from({ length: steps + 1 }, (_, i) => i / steps).filter((k) => inside(at(k)));
  if (hits.length < 2) return null;
  const edge = (outside: number, ins: number) => {
    let [a, b] = [outside, ins];
    for (let i = 0; i < 10; i++) {
      const mid = (a + b) / 2;
      if (inside(at(mid))) b = mid;
      else a = mid;
    }
    return b;
  };
  const first = hits[0]!;
  const last = hits.at(-1)!;
  const start = first > 0 ? edge(first - 1 / steps, first) : 0;
  const end = last < 1 ? edge(last + 1 / steps, last) : 1;
  return end - start > 0.02 ? [at(start), at(end)] : null;
}

/**
 * A rectangle with round corners, `radius` round, drawn once around in one stroke for each pass:
 * a straight edge and a quarter of a circle in turn. With no wobble its lines are exact.
 */
export function roundRect(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  seed: number,
  wobble = 1.8,
  passes = 2,
): string {
  const rand = random(seed);
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  // How far the handles of a curve lie along its tangents for a quarter of a circle.
  const k = r * 0.5523;
  const offset = Math.min(wobble, Math.min(width, height) / 10);
  const jitter = (point: Point): Point => [
    point[0] + (rand() - 0.5) * 2 * offset,
    point[1] + (rand() - 0.5) * 2 * offset,
  ];
  const [l, t, rt, b] = [x, y, x + width, y + height];
  const parts: string[] = [];
  for (let pass = 0; pass < passes; pass++) {
    // The four corners, each as where its curve starts, its two handles and where it ends.
    const corners: [Point, Point, Point, Point][] = [
      [
        [rt - r, t],
        [rt - r + k, t],
        [rt, t + r - k],
        [rt, t + r],
      ],
      [
        [rt, b - r],
        [rt, b - r + k],
        [rt - r + k, b],
        [rt - r, b],
      ],
      [
        [l + r, b],
        [l + r - k, b],
        [l, b - r + k],
        [l, b - r],
      ],
      [
        [l, t + r],
        [l, t + r - k],
        [l + r - k, t],
        [l + r, t],
      ],
    ];
    const ends = corners.map(([start, , , end]) => [jitter(start), jitter(end)] as const);
    let d = `M${n(ends[3]![1][0])} ${n(ends[3]![1][1])}`;
    let at = ends[3]![1];
    corners.forEach(([, one, two], i) => {
      const [start, end] = ends[i]!;
      // The straight edge up to the corner, unless the corners meet.
      if (Math.hypot(start[0] - at[0], start[1] - at[1]) > 0.5) {
        const along = (share: number): Point =>
          jitter([at[0] + (start[0] - at[0]) * share, at[1] + (start[1] - at[1]) * share]);
        const [c1, c2] = [along(0.35), along(0.7)];
        d += `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(start[0])} ${n(start[1])}`;
      }
      const [h1, h2] = [jitter(one), jitter(two)];
      d += `C${n(h1[0])} ${n(h1[1])} ${n(h2[0])} ${n(h2[1])} ${n(end[0])} ${n(end[1])}`;
      at = end;
    });
    parts.push(d);
  }
  return parts.join("");
}

/** Whether a point lies inside a rectangle with corners `radius` round. */
export function insideRoundRect(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): (point: Point) => boolean {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  return ([px, py]) => {
    if (px < x || px > x + width || py < y || py > y + height) return false;
    const cx = Math.min(Math.max(px, x + r), x + width - r);
    const cy = Math.min(Math.max(py, y + r), y + height - r);
    return Math.hypot(px - cx, py - cy) <= r;
  };
}

/** Whether a point lies inside the ellipse that fills a box. */
export function insideEllipse(
  x: number,
  y: number,
  width: number,
  height: number,
): (point: Point) => boolean {
  const [cx, cy, rx, ry] = [x + width / 2, y + height / 2, width / 2, height / 2];
  return ([px, py]) => ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1;
}

/** An ellipse inside the box, drawn twice around like every other edge. */
export function ellipse(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  wobble = 1.8,
  passes = 2,
): string {
  const rand = random(seed);
  const [cx, cy, rx, ry] = [x + width / 2, y + height / 2, width / 2, height / 2];
  const offset = Math.min(wobble, Math.min(rx, ry) / 8);
  const parts: string[] = [];
  for (let pass = 0; pass < passes; pass++) {
    const turn = rand() * Math.PI * 2;
    const ring: Point[] = Array.from({ length: 12 }, (_, i) => {
      const angle = turn + (i / 12) * Math.PI * 2;
      return [
        cx + Math.cos(angle) * rx + (rand() - 0.5) * 2 * offset,
        cy + Math.sin(angle) * ry + (rand() - 0.5) * 2 * offset,
      ];
    });
    parts.push(through(ring, true));
  }
  return parts.join("");
}

/** The points of a stroke, each pushed up to `wobble` aside, the same way for the same seed. */
export function shaken(points: ReadonlyArray<Point>, seed: number, wobble: number): Point[] {
  const rand = random(seed);
  return points.map(([x, y]) => [x + (rand() - 0.5) * 2 * wobble, y + (rand() - 0.5) * 2 * wobble]);
}

/** A smooth path through the points: each point steers the curve between its two neighbours. */
export function through(points: ReadonlyArray<Point>, closed = false): string {
  if (points.length < 2) return "";
  const mid = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (closed) {
    const start = mid(points.at(-1)!, points[0]!);
    const curves = points.map((point, i) => {
      const to = mid(point, points[(i + 1) % points.length]!);
      return `Q${n(point[0])} ${n(point[1])} ${n(to[0])} ${n(to[1])}`;
    });
    return `M${n(start[0])} ${n(start[1])}${curves.join("")}`;
  }
  const [first, ...rest] = points;
  let d = `M${n(first![0])} ${n(first![1])}`;
  rest.forEach((point, i) => {
    const next = rest[i + 1];
    if (!next) d += `L${n(point[0])} ${n(point[1])}`;
    else {
      const to = mid(point, next);
      d += `Q${n(point[0])} ${n(point[1])} ${n(to[0])} ${n(to[1])}`;
    }
  });
  return d;
}

/**
 * A path of this file as the points it runs through, one list for each piece that starts with
 * "M". A curve becomes sixteen short straight steps, which is finer than the eye can tell.
 */
export function polylines(d: string): Point[][] {
  const pieces: Point[][] = [];
  let piece: Point[] = [];
  for (const [, command, args] of d.matchAll(/([MLCQ])([^MLCQ]*)/g)) {
    const v = args!
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const at = piece.at(-1) ?? [0, 0];
    if (command === "M") {
      if (piece.length > 1) pieces.push(piece);
      piece = [[v[0]!, v[1]!]];
    } else if (command === "L") piece.push([v[0]!, v[1]!]);
    else
      for (let i = 1; i <= 16; i++) {
        const t = i / 16;
        const s = 1 - t;
        piece.push(
          command === "Q"
            ? [
                s * s * at[0] + 2 * s * t * v[0]! + t * t * v[2]!,
                s * s * at[1] + 2 * s * t * v[1]! + t * t * v[3]!,
              ]
            : [
                s ** 3 * at[0] + 3 * s * s * t * v[0]! + 3 * s * t * t * v[2]! + t ** 3 * v[4]!,
                s ** 3 * at[1] + 3 * s * s * t * v[1]! + 3 * s * t * t * v[3]! + t ** 3 * v[5]!,
              ],
        );
      }
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

/**
 * The same path cut into dashes `dash` long with `gap` between them, one path each, in the order
 * the line runs. Each piece of the path, such as the edge of a box, starts with a dash.
 */
export function dashes(d: string, dash: number, gap: number): string[] {
  const out: Point[][] = [];
  for (const points of polylines(d)) {
    let on = true;
    let left = dash;
    let piece: Point[] = [points[0]!];
    for (let i = 1; i < points.length; i++) {
      let from = points[i - 1]!;
      const to = points[i]!;
      let length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      while (length >= left) {
        const k = left / length;
        const cut: Point = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
        if (on) out.push([...piece, cut]);
        piece = [cut];
        on = !on;
        length -= left;
        from = cut;
        left = on ? dash : gap;
      }
      left -= length;
      if (on) piece.push(to);
    }
    // A last dash much shorter than the others would read as a dot.
    if (on && dash - left > dash / 3) out.push(piece);
  }
  return out.map((piece) => piece.map(([x, y], i) => `${i ? "L" : "M"}${n(x)} ${n(y)}`).join(""));
}
