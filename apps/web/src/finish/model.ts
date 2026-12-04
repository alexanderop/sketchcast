export interface Segment {
  from: number;
  to: number;
  hold: number;
  lead?: number;
}
export interface Key {
  time: number;
  value: number;
  a: number;
  b: number;
}
export type Property = "x" | "y" | "size" | "opacity" | "rotation";
export interface Point {
  x: number;
  y: number;
}
export interface Layer {
  kind: "label" | "arrow" | "image" | "video" | "blur" | "camera";
  content: string;
  start: number;
  end: number;
  keys: Record<Property, Key[]>;
  polygon: Point[];
}
export interface Sound {
  kind: string;
  src: string;
  start: number;
  length: number;
  offset: number;
  rate: number;
  volume: number;
  gain: Key[];
}
export interface Cut {
  segments: Segment[];
  layers: Layer[];
  sounds: Sound[];
}
export const frame = 1 / 30;
export const key = (time: number, value: number): Key => ({ time, value, a: 1 / 3, b: 2 / 3 });
export function put(keys: Key[], k: Key) {
  const i = keys.findIndex((old) => Math.abs(old.time - k.time) < frame / 2);
  if (i < 0) keys.push(k);
  else keys[i] = k;
  keys.sort((a, b) => a.time - b.time);
}
export function sample(keys: Key[], t: number, fallback: number) {
  const first = keys[0];
  if (!first) return fallback;
  if (t <= first.time) return first.value;
  for (let i = 1; i < keys.length; i++) {
    const next = keys[i]!,
      prev = keys[i - 1]!;
    if (t <= next.time) {
      const u = (t - prev.time) / (next.time - prev.time),
        v = 1 - u;
      return (
        prev.value +
        (next.value - prev.value) * (3 * v * v * u * prev.a + 3 * v * u * u * prev.b + u * u * u)
      );
    }
  }
  return keys[keys.length - 1]!.value;
}
export const span = (s: Segment) => s.to - s.from + s.hold + (s.lead ?? 0);
const pictureLength = (cut: Cut) => cut.segments.reduce((n, s) => n + span(s), 0);
export const duration = (cut: Cut) =>
  Math.max(
    frame,
    pictureLength(cut),
    ...cut.layers.map((l) => l.end),
    ...cut.sounds.map((s) => s.start + s.length),
  );
export function locate(segments: Segment[], time: number) {
  let at = 0;
  for (const [i, s] of segments.entries()) {
    if (time < at + span(s) - 0.00001 || i === segments.length - 1)
      return {
        i,
        at,
        source: Math.min(
          Math.max(s.from, s.to - frame),
          s.from + Math.max(0, time - at - (s.lead ?? 0)),
        ),
        local: time - at,
      };
    at += span(s);
  }
  throw Error("The picture track is empty.");
}
export function split(cut: Cut, time: number) {
  const { i, local } = locate(cut.segments, time),
    s = cut.segments[i]!;
  const moving = local - (s.lead ?? 0);
  if (moving < frame || moving > s.to - s.from - frame)
    throw Error("Place the playhead inside moving footage to split.");
  const mid = s.from + moving;
  cut.segments.splice(i, 1, { ...s, to: mid, hold: 0 }, { from: mid, to: s.to, hold: s.hold });
}
export const defaults: Record<Property, number> = {
  x: 50,
  y: 50,
  size: 30,
  opacity: 100,
  rotation: 0,
};
export function layerAt(kind: Layer["kind"], content: string, start: number, end: number): Layer {
  const keys: Layer["keys"] = { x: [], y: [], size: [], opacity: [], rotation: [] };
  for (const property of Object.keys(keys) as Property[])
    keys[property].push(
      key(start, property === "size" && kind === "camera" ? 100 : defaults[property]),
    );
  return {
    kind,
    content,
    start,
    end,
    keys,
    polygon: [
      { x: -0.5, y: -0.25 },
      { x: 0.5, y: -0.25 },
      { x: 0.5, y: 0.25 },
      { x: -0.5, y: 0.25 },
    ],
  };
}
