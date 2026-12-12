// Author native scenes with plain TypeScript. No closures or custom player in the saved project.
import type { CanvasColor } from "@sketchcast/contracts/video";
import { lengthOf } from "./pace.ts";
import type { CanvasItem, CanvasScene, Move } from "./types.ts";

type Action = Move | readonly Move[];
type Color = CanvasColor;
type Step = CanvasScene["steps"][number];

export const parallel = (...actions: Action[]): Move[] => actions.flat();
export const onWord = (cue: string, ...actions: Action[]): Move[] =>
  parallel(...actions).map((move) => ({ ...move, cue }));
export const delay = (seconds: number, ...actions: Action[]): Move[] =>
  parallel(...actions).map((move) => ({
    ...move,
    after: Math.round(((move.after ?? 0) + seconds) * 1000) / 1000,
  }));
export const stagger = (gap: number, ...actions: Action[]) =>
  actions.flatMap((action, i) => delay(i * gap, action));
export function sequence(...actions: Action[]) {
  let at = 0;
  return actions.flatMap((action) => {
    const moves = delay(at, action);
    at = Math.max(at, ...moves.map((m) => (m.after ?? 0) + lengthOf(m)));
    return moves;
  });
}
export const enter = (on: string, how: Move["how"] = "rise", duration = 0.4): Move => ({
  on,
  do: "enter",
  how,
  for: duration,
  ease: how === "zoom" ? "back" : "out",
});
export const tween = (
  on: string,
  place: NonNullable<Move["place"]>,
  duration = 0.55,
  ease: Move["ease"] = "inOut",
): Move => ({ on, do: "move", place, for: duration, ease });
export const say = (text: string, ...actions: Action[]): Step => ({
  say: text,
  moves: parallel(...actions),
});
export const canvas = (items: readonly CanvasItem[], ...steps: Step[]): CanvasScene => ({
  type: "canvas",
  items,
  steps,
});

// Share a coordinate space with the editor. Boxes use left, top, width, height in frame fractions.
type Box = readonly [number, number, number, number];
export function label(
  id: string,
  text: string,
  [x, y, w, h]: Box,
  color: Color = "ink",
  font: "mono" | "sans" = "sans",
): CanvasItem {
  return {
    id,
    is: "text",
    text,
    x,
    y,
    w,
    h,
    font,
    color,
    align: "center",
    weight: "bold",
    framed: true,
  };
}
export function card(
  id: string,
  text: string,
  [x, y, w, h]: Box,
  color: Color = "blue",
): CanvasItem {
  return {
    id,
    is: "rect",
    text,
    x,
    y,
    w,
    h,
    color,
    corner: "round",
    rough: "clean",
    font: "sans",
    shadow: true,
  };
}
export function panel(id: string, [x, y, w, h]: Box, color: Color): CanvasItem {
  return { id, is: "rect", x, y, w, h, color, corner: "round", rough: "clean", fill: "solid" };
}
export function picture(id: string, image: string, [x, y, w, h]: Box): CanvasItem {
  return { id, is: "image", image, x, y, w, h, shadow: true };
}

// The packet and the arrow stay separate layers, so either can be edited in the monitor.
export function send(
  id: string,
  from: readonly [number, number],
  to: readonly [number, number],
  color: Color = "good",
  duration = 0.65,
) {
  const [x, y] = from,
    [tx, ty] = to,
    dot = id + "-dot";
  const items: CanvasItem[] = [
    { id, is: "arrow", x, y, w: tx - x, h: ty - y, rough: "clean", color, stroke: "bold" },
    {
      id: dot,
      is: "ellipse",
      x: x - 0.009,
      y: y - 0.016,
      w: 0.018,
      h: 0.032,
      color,
      fill: "solid",
      rough: "clean",
      shadow: true,
    },
  ];
  const moves = parallel(
    enter(id, "draw", duration),
    enter(dot, "zoom", 0.18),
    tween(dot, { x: tx - 0.009, y: ty - 0.016 }, duration, "out"),
    delay(duration, { on: dot, do: "leave", how: "fade", for: 0.2 }),
  );
  return { items, moves };
}

// A horizontal flow fits two to four stages in the same safe area.
export function flow(
  nodes: readonly { id: string; text: string; color?: Color; cue: string }[],
  y = 0.5,
) {
  if (nodes.length < 2 || nodes.length > 4)
    throw new RangeError("Use two to four stages per flow.");
  const gap = nodes.length === 2 ? 0.22 : 0.092;
  const width = (0.88 - (nodes.length - 1) * gap) / nodes.length;
  const items: CanvasItem[] = [],
    moves: Move[] = [];
  nodes.forEach(({ id, text, color = "blue", cue }, i) => {
    const x = 0.06 + i * (width + gap);
    if (i) {
      const path = send("path-" + id, [x - gap + 0.014, y], [x - 0.014, y], color, 0.45);
      items.push(...path.items);
      moves.push(...onWord(cue, path.moves, delay(0.22, enter(id, "zoom"))));
    } else moves.push(...onWord(cue, enter(id)));
    items.push(card(id, text, [x, y - 0.105, width, 0.21], color));
  });
  return { items, moves };
}

export function meter(
  id: string,
  [x, y, w, h]: Box,
  initial: number,
  maximum: number,
  minimum: number,
) {
  if (!(maximum > 0 && minimum >= 0 && minimum <= maximum))
    throw new RangeError("Invalid meter range");
  const value = (n: number) => {
    if (!(n >= 0 && n <= maximum)) throw new RangeError("Value outside meter");
    return {
      w: Math.max(0.002, (w * n) / maximum),
      color: n < minimum ? ("bad" as const) : ("good" as const),
    };
  };
  const start = value(initial);
  const items: CanvasItem[] = [
    panel(id + "-track", [x, y, w, h], "#343e50"),
    panel(id, [x, y, start.w, h], start.color),
    {
      id: id + "-limit",
      is: "line",
      x: x + (w * minimum) / maximum,
      y: y - 0.035,
      h: h + 0.07,
      w: 0,
      color: "yellow",
      rough: "clean",
    },
  ];
  return { items, to: (n: number, duration = 0.85) => tween(id, value(n), duration) };
}
