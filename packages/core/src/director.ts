import { art, relay } from "./ink.ts";
import { estimated } from "./cues.ts";
import type { CanvasItem, CanvasScene, Move } from "./types.ts";
import type { Lens } from "@sketchcast/contracts/director";
import { delay, onWord, panel, card, send, tween, canvas, say, label } from "./motion.ts";

type Rect = readonly [number, number, number, number];
type Step = CanvasScene["steps"][number];
type Group = CanvasItem | readonly CanvasItem[];
const children = (group: Group): readonly CanvasItem[] => ("id" in group ? [group] : group);
export function bounds(group: Group): Rect {
  const list = children(group);
  if (!list.length) throw new RangeError("An empty group has no bounds");
  const xs = list.flatMap((i) => [i.x, i.x + i.w]),
    ys = list.flatMap((i) => [i.y, i.y + i.h]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}
export function fit(group: Group, [left, top, width, height]: Rect) {
  const [x, y, w, h] = bounds(group);
  if (width <= 0 || height <= 0) throw new RangeError("Layout needs positive space");
  const scale = Math.min(w ? width / w : Infinity, h ? height / h : Infinity);
  if (!Number.isFinite(scale)) throw new RangeError("Empty shape");
  return children(group).map((item) => ({
    ...item,
    x: left + (width - w * scale) / 2 + (item.x - x) * scale,
    y: top + (height - h * scale) / 2 + (item.y - y) * scale,
    w: item.w * scale,
    h: item.h * scale,
  }));
}
export function grid(
  groups: readonly Group[],
  columns: number,
  box: Rect = [0.06, 0.12, 0.88, 0.76],
  gap = 0.04,
) {
  if (!Number.isInteger(columns) || columns < 1 || gap < 0) throw new RangeError("Invalid grid");
  const [x, y, w, h] = box,
    rows = Math.ceil(groups.length / columns);
  const width = (w - gap * (columns - 1)) / columns,
    height = (h - gap * (rows - 1)) / rows;
  return groups.flatMap((group, i) =>
    fit(group, [
      x + (i % columns) * (width + gap),
      y + Math.floor(i / columns) * (height + gap),
      width,
      height,
    ]),
  );
}
export const row = (groups: readonly Group[], box?: Rect, gap?: number) =>
  grid(groups, groups.length, box, gap);
export const column = (groups: readonly Group[], box?: Rect, gap?: number) =>
  grid(groups, 1, box, gap);
export const stack = (groups: readonly Group[], box: Rect) => groups.flatMap((g) => fit(g, box));
export function connect(id: string, a: Group, b: Group, color: CanvasItem["color"] = "accent") {
  const edge = (from: Group, to: Group): [number, number] => {
    const [x, y, w, h] = bounds(from),
      [tx, ty, tw, th] = bounds(to);
    const dx = tx + tw / 2 - (x + w / 2),
      dy = ty + th / 2 - (y + h / 2);
    if (!dx && !dy) throw new RangeError("Coincident nodes");
    const k = Math.min(
      dx ? (w / 2 + 0.012) / Math.abs(dx) : Infinity,
      dy ? (h / 2 + 0.015) / Math.abs(dy) : Infinity,
    );
    return [x + w / 2 + dx * k, y + h / 2 + dy * k];
  };
  return send(id, edge(a, b), edge(b, a), color);
}
export function travel(
  item: CanvasItem,
  path: readonly (readonly [number, number])[],
  seconds = 1,
) {
  return path.map(([x, y], i) => ({
    ...tween(item.id, { x: x - item.w / 2, y: y - item.h / 2 }, seconds / path.length, "even"),
    after: (seconds * i) / path.length,
  }));
}
export const spotlight = (items: readonly CanvasItem[], ...ids: string[]): Move[] =>
  items.map((item) => tween(item.id, { opacity: ids.includes(item.id) ? 1 : 0.23 }, 0.35));
export const spring = (id: string, place: NonNullable<Move["place"]>) =>
  tween(id, place, 0.8, "elastic");
export const frame = (step: Step, lens: Lens): Step => ({ ...step, lens });
export const camera = {
  focus: (target: string, zoom = 2, cue?: string): Lens => ({
    target,
    zoom,
    ...(cue ? { cue } : {}),
  }),
  reset: (): Lens => ({ target: "*", zoom: 1 }),
};
export function continuation(
  previous: CanvasScene,
  next: readonly CanvasItem[],
  text: string,
  seconds = 0.8,
) {
  const byId = new Map(previous.items.map((i) => [i.id, i]));
  for (const step of previous.steps)
    for (const m of estimated(step).toSorted((a, b) => (a.after ?? 0) - (b.after ?? 0))) {
      const old = byId.get(m.on);
      if (old && m.do === "move") byId.set(m.on, { ...old, ...m.place });
    }
  const moves: Move[] = [];
  const items = next.map((item) => {
    const old = byId.get(item.id);
    if (!old || old.is !== item.is) {
      moves.push({ on: item.id, do: "enter", how: "fade" });
      return item;
    }
    moves.push(tween(item.id, { x: item.x, y: item.y, w: item.w, h: item.h }, seconds));
    return { ...item, x: old.x, y: old.y, w: old.w, h: old.h };
  });
  return canvas(items, say(text, moves));
}
export function codeFocus(source: string, find: string, occurrence = 1) {
  const matches = source.split("\n").flatMap((line, i) => (line.includes(find) ? [i + 1] : []));
  const line = matches[occurrence - 1];
  if (!line || !find) throw new RangeError("Missing code selection: " + find);
  return line;
}
export function highlight(on: string, source: string, find: string, occurrence = 1): Move {
  return { do: "highlight", on, lines: [codeFocus(source, find, occurrence)] };
}
export function extract(
  id: string,
  source: string,
  find: string,
  box: Rect,
  lang = "ts",
): CanvasItem {
  const [x, y, w, h] = box;
  return {
    id,
    is: "code",
    text: source.split("\n")[codeFocus(source, find) - 1]!.trim(),
    x,
    y,
    w,
    h,
    lang,
  };
}
export function node(
  id: string,
  kind: "queue" | "database" | "server" | "browser" | "worker" | "branch" | "object" | "agent",
  text: string,
) {
  const color = kind === "database" ? "#70debf" : kind === "worker" ? "#ffc95c" : "#83bdff";
  return [
    art(
      id,
      kind === "worker" ? "agent" : kind,
      [0.13, 0.124],
      0.24,
      color,
      kind === "worker" ? "working" : "idle",
    ),
    { ...label(id + "-name", text, [0, 0.25, 0.26, 0.061]), font: "hand" as const },
  ];
}

// A code token is an ordinary editable layer. Give the same token the same ID across revisions.
type Token = { id: string; text: string };
export function tokenLine(tokens: readonly Token[], box: Rect, lang = "ts"): CanvasItem[] {
  const [left, y, width, height] = box;
  const chars = tokens.reduce((sum, t) => sum + t.text.length, 0);
  if (!chars || tokens.some((t) => !t.text.trim() || t.text.includes("\n")))
    throw new RangeError("Use inline tokens with visible text");
  const h = Math.min(height, (((width * 16) / 9) * 1.5) / (chars * 0.61));
  const unit = ((h / 1.5) * 0.602 * 9) / 16;
  let x = left;
  return tokens.map(({ id, text }) => {
    const w = text.length * unit;
    const item: CanvasItem = { id, is: "code", text, lang, x, y, w, h };
    x += w;
    return item;
  });
}

export function codeWalk(
  source: string,
  steps: readonly { say: string; find: string; value: string; cue?: string }[],
  lang = "ts",
): CanvasScene {
  const lines = source.split("\n");
  const lineHeight = Math.min(
    0.108,
    0.48 / lines.length,
    1.3 / Math.max(...lines.map((s) => s.length)),
  );
  const code: CanvasItem = {
    id: "source",
    is: "code",
    text: source,
    lang,
    x: 0.1,
    y: 0.25,
    w: 0.56,
    h: lineHeight * lines.length,
  };
  const items: CanvasItem[] = [code];
  const beats = steps.map(({ say: text, find, value, cue }, i) => {
    const y = 0.25 + (codeFocus(source, find) - 1) * lineHeight;
    const id = "value-" + i;
    items.push(card(id, value, [0.69, y, 0.24, lineHeight], "good"));
    if (!i) items.push(panel("cursor", [0.071, y, 0.006, lineHeight], "accent"));
    const moves: Move[] = [{ on: id, do: "enter", how: "fade" }];
    if (i)
      moves.push(
        { on: "value-" + (i - 1), do: "leave", how: "fade" },
        tween("cursor", { y }, 0.35),
      );
    return say(text, cue ? moves.map((m) => ({ ...m, cue })) : moves);
  });
  return canvas(items, ...beats);
}

export function queue(id: string, values: readonly string[], box: Rect) {
  return row(
    values.map((text, i) => card(id + "-" + i, text, [0, 0, 0.2, 0.16], i ? "blue" : "good")),
    box,
    0.018,
  );
}
export function follow(
  item: CanvasItem,
  points: readonly (readonly [number, number])[],
  narration: readonly string[],
  zoom = 2,
) {
  if (points.length !== narration.length)
    throw new RangeError("Each waypoint needs a line of narration");
  return points.map(([x, y], i) =>
    frame(
      say(narration[i]!, tween(item.id, { x: x - item.w / 2, y: y - item.h / 2 }, 0.85)),
      camera.focus(item.id, zoom),
    ),
  );
}

// Shift unchanged lines between revisions, with each version remaining editable in the canvas.
export function refactor(
  versions: readonly { source: string; say: string; cue?: string }[],
  box: Rect = [0.1, 0.25, 0.8, 0.5],
  lang = "ts",
) {
  if (versions.length < 2 || versions.some((v) => !v.source.trim()))
    throw new RangeError("Supply at least two nonempty code revisions");
  const [x, y, w, h] = box;
  const lines = versions.map((v) => v.source.split("\n"));
  const lineHeight = Math.min(
    h / Math.max(...lines.map((v) => v.length)),
    (1.95 * w) / Math.max(...lines.flat().map((line) => line.length)),
  );
  const items = versions.map(({ source }, i): CanvasItem => ({
    id: "revision-" + i,
    is: "code",
    text: source,
    x,
    y,
    w,
    h: lineHeight * lines[i]!.length,
    lang,
  }));
  return canvas(
    items,
    ...versions.map(({ say: text, cue }, i) => {
      const move: Move =
        i === 0
          ? { do: "enter", on: items[i]!.id, how: "type" }
          : { do: "swap", on: items[i - 1]!.id, with: items[i]!.id, how: "shift", for: 0.75 };
      return say(text, cue ? { ...move, cue } : move);
    }),
  );
}

// A complete editable diagram from 2–3 named stages. Endpoints are computed after layout.
export function handoff(
  heading: string,
  stages: readonly { id: string; kind: Parameters<typeof node>[1]; label: string; cue?: string }[],
  narration: string,
): CanvasScene {
  if (stages.length < 2 || stages.length > 3) throw new RangeError("Choose two or three stages");
  const parts = row(
    stages.map((s) => node(s.id, s.kind, s.label)),
    [0.04, 0.305, 0.92, 0.49],
    0.105,
  );
  const items: CanvasItem[] = [label("heading", heading, [0.05, 0.118, 0.9, 0.103]), ...parts];
  const moves: Move[] = [];
  for (let i = 1; i < stages.length; i++) {
    const left = parts[(i - 1) * 2]!,
      right = parts[i * 2]!,
      stage = stages[i]!;
    const link = relay(
      "to-" + stage.id,
      [left.x + left.w, left.y + left.h / 2],
      [right.x, right.y + right.h / 2],
      right.color ?? "blue",
      i % 2 ? -0.072 : 0.072,
    );
    items.push(...link.items);
    const pulse = [
      tween(right.id, { scale: 1.13 }, 0.18),
      ...delay(0.18, tween(right.id, { scale: 1 }, 0.23)),
    ];
    const action = [...link.moves, ...delay(0.76, pulse)];
    moves.push(...(stage.cue ? onWord(stage.cue, action) : delay((i - 1) * 1.1, action)));
  }
  return canvas(items, say(narration, moves));
}
