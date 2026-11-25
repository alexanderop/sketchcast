// Hand-drawn SVG paths in the Excalidraw look. Every edge is drawn twice with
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

function edges(rand: () => number, points: Point[], wobble: number): string {
  const parts: string[] = [];
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < points.length - 1; i++)
      parts.push(stroke(rand, points[i]!, points[i + 1]!, wobble));
  }
  return parts.join("");
}

export function line(from: Point, to: Point, seed: number, wobble = 1.8): string {
  return edges(random(seed), [from, to], wobble);
}

export function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  wobble = 1.8,
): string {
  const corners: Point[] = [
    [x, y],
    [x + width, y],
    [x + width, y + height],
    [x, y + height],
    [x, y],
  ];
  return edges(random(seed), corners, wobble);
}

export function arrow(from: Point, to: Point, seed: number): string {
  const rand = random(seed);
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const head = (turn: number): Point => [
    to[0] - 11 * Math.cos(angle + turn),
    to[1] - 11 * Math.sin(angle + turn),
  ];
  return (
    edges(rand, [from, to], 1.8) +
    stroke(rand, head(0.45), to, 0.8) +
    stroke(rand, head(-0.45), to, 0.8)
  );
}

// Diagonal fill lines, the way Excalidraw fills a shape.
export function hachure(
  x: number,
  y: number,
  width: number,
  height: number,
  seed: number,
  gap = 7,
): string {
  const rand = random(seed);
  const parts: string[] = [];
  for (let sum = x + y + gap; sum < x + width + y + height; sum += gap) {
    const startX = Math.max(x, sum - (y + height));
    const endY = Math.max(y, sum - (x + width));
    parts.push(stroke(rand, [startX, sum - startX], [sum - endY, endY], 0.8));
  }
  return parts.join("");
}
