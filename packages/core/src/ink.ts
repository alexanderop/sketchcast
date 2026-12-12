import type { Illustration } from "@sketchcast/contracts/director";
import type { CanvasColor } from "@sketchcast/contracts/video";
import type { CanvasItem, Move } from "./types.ts";
import { delay, enter, label, tween } from "./motion.ts";

type Point = readonly [number, number];
export function art(
  id: string,
  kind: Illustration["kind"],
  [cx, cy]: Point,
  height: number,
  color: CanvasColor = "accent",
  state: NonNullable<Illustration["state"]> = "idle",
): CanvasItem {
  const width =
    ((height * 9) / 16) * (kind === "orbit" ? 16 / 9 : kind === "underline" ? 200 / 28 : 1);
  return {
    id,
    is: "rect",
    art: { kind, state },
    color,
    x: cx - width / 2,
    y: cy - height / 2,
    w: width,
    h: height,
  };
}
export function note(
  id: string,
  text: string,
  center: Point,
  height: number,
  color: CanvasColor = "ink",
  turn = -4,
): CanvasItem {
  const width = Math.min(2 * Math.min(center[0], 1 - center[0]), height * text.length * 0.39);
  return {
    ...label(id, text, [center[0] - width / 2, center[1] - height / 2, width, height], color),
    font: "hand",
    turn,
  };
}
// A gently curved stroke and its courier share one curve. All keyframes stay editable.
export function relay(
  id: string,
  from: Point,
  to: Point,
  color: CanvasColor,
  bend = 0.08,
  seconds = 0.8,
) {
  const point = (u: number): Point => [
    from[0] + u * (to[0] - from[0]),
    from[1] + u * (to[1] - from[1]) + 4 * bend * u * (1 - u),
  ];
  const points = Array.from({ length: 25 }, (_, i) => point(i / 24));
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x || 0.001,
    h = Math.max(...ys) - y || 0.001;
  const wire: CanvasItem = {
    id,
    is: "pen",
    x,
    y,
    w,
    h,
    points: points.flatMap(([a, b]) => [(a - x) / w, (b - y) / h]),
    color,
    stroke: "thin",
    dash: true,
  };
  const packet = art(id + "-mail", "envelope", from, 0.091, color);
  const moves: Move[] = [enter(id, "draw", seconds * 0.7), enter(packet.id, "zoom", 0.15)];
  for (let i = 1; i <= 4; i++) {
    const [cx, cy] = point(i / 4);
    moves.push(
      ...delay(
        ((i - 1) * seconds) / 4,
        tween(packet.id, { x: cx - packet.w / 2, y: cy - packet.h / 2 }, seconds / 4, "even"),
      ),
    );
  }
  moves.push(...delay(seconds, { on: packet.id, do: "leave", how: "fade", for: 0.16 }));
  return { items: [wire, packet], moves };
}
