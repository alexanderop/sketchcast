import type { SketchLine, SketchNode, SketchRow } from "@sketchcast/contracts/video";
// Layout for <SketchDiagram>: rows of nodes and lines between them, written as
// data. The caller never gives coordinates. Sizes come from the text length, so
// the same spec gives the same SVG on the server and in the browser.
import { arrow, line, type Point } from "./sketch.ts";

export type { SketchLine, SketchNode, SketchRow };

export interface SketchSpec {
  readonly title?: string;
  readonly rows: ReadonlyArray<SketchRow | ReadonlyArray<SketchNode>>;
  readonly lines?: ReadonlyArray<SketchLine>;
}

export interface PlacedText {
  x: number;
  y: number;
  lines: string[];
  size: number;
  kind: "title" | "label" | "sub" | "row" | "line";
  accent: boolean;
  anchor: "start" | "middle";
  /** The id a step uses to show this text: a node id, `from-to` for a line, `row0` for a row label. */
  owner: string;
  /** A colour of its own, for a diagram that colours its items by kind. */
  tint?: string | undefined;
  /** True for what frames other items: it is drawn, but the camera does not aim at it. */
  aside?: boolean;
}

export interface PlacedBox {
  path: string;
  accent: boolean;
  owner: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tint?: string | undefined;
}

export interface PlacedPath {
  d: string;
  owner: string;
  tint?: string | undefined;
  aside?: boolean;
}

export interface SketchLayout {
  width: number;
  height: number;
  texts: PlacedText[];
  boxes: PlacedBox[];
  paths: PlacedPath[];
}

const FONT = 24;
const SUB_FONT = 18;
const SMALL_FONT = 17;
const ROW_FONT = 20;
const TITLE_FONT = 28;
// Average width of an Excalifont character, as a share of the font size.
const CHAR = 0.56;
const LINE_HEIGHT = 1.3;
const PAD_X = 22;
const PAD_Y = 16;
const NODE_GAP = 64;
const ROW_GAP = 84;
const MARGIN = 28;
const LINE_GAP = 10;
const CURVE_DEPTH = 46;

interface Box {
  node: SketchNode;
  x: number;
  y: number;
  width: number;
  height: number;
  row: number;
}

const textWidth = (text: string, size: number) => text.length * size * CHAR;

function measure(node: SketchNode) {
  const lines = node.text.split("\n");
  const subs = node.sub ? node.sub.split("\n") : [];
  const width = Math.max(
    ...lines.map((l) => textWidth(l, FONT)),
    ...subs.map((l) => textWidth(l, SUB_FONT)),
  );
  const height = lines.length * FONT * LINE_HEIGHT + subs.length * SUB_FONT * LINE_HEIGHT;
  return { lines, subs, width: width + PAD_X * 2, height: height + PAD_Y * 2 };
}

function hash(text: string) {
  let value = 7;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value % 9973;
}

// A rectangle with round corners, drawn twice with small offsets like the other sketch shapes.
function roundRect(box: Box, seed: number): string {
  const r = 12;
  const { x, y, width: w, height: h } = box;
  const pass = (shift: number) => {
    const j = (i: number) => (((seed * (i + 3) * 37) % 100) / 100 - 0.5) * shift;
    return (
      `M${x + r + j(1)} ${y + j(2)}L${x + w - r + j(3)} ${y + j(4)}Q${x + w + j(5)} ${y + j(6)} ${x + w + j(7)} ${y + r + j(8)}` +
      `L${x + w + j(9)} ${y + h - r + j(10)}Q${x + w + j(11)} ${y + h + j(12)} ${x + w - r + j(13)} ${y + h + j(14)}` +
      `L${x + r + j(15)} ${y + h + j(16)}Q${x + j(17)} ${y + h + j(18)} ${x + j(19)} ${y + h - r + j(20)}` +
      `L${x + j(21)} ${y + r + j(22)}Q${x + j(23)} ${y + j(24)} ${x + r + j(25)} ${y + j(26)}Z`
    );
  };
  return pass(1.6) + pass(2.6);
}

/** Where a line leaves `from` and where it reaches `to`, with a small gap to both. */
function endpoints(from: Box, to: Box): [Point, Point] {
  const centre = (b: Box): Point => [b.x + b.width / 2, b.y + b.height / 2];
  const [fx, fy] = centre(from);
  const [tx, ty] = centre(to);
  if (from.row === to.row) {
    const leftToRight = fx < tx;
    return [
      [leftToRight ? from.x + from.width + LINE_GAP : from.x - LINE_GAP, fy],
      [leftToRight ? to.x - LINE_GAP : to.x + to.width + LINE_GAP, ty],
    ];
  }
  const down = fy < ty;
  return [
    [fx, down ? from.y + from.height + LINE_GAP : from.y - LINE_GAP],
    [tx, down ? to.y - LINE_GAP : to.y + to.height + LINE_GAP],
  ];
}

export function layoutSketch(spec: SketchSpec): SketchLayout {
  const rows = spec.rows.map((row): SketchRow => ("nodes" in row ? row : { nodes: row }));
  const measured = rows.map((row) => row.nodes.map((node) => ({ node, ...measure(node) })));
  // A line label sits between two neighbours of a row, so that gap has to fit the label.
  const gapAfter = (row: (typeof measured)[number], index: number) => {
    const pair = new Set([row[index]!.node.id, row[index + 1]!.node.id]);
    const labels = (spec.lines ?? []).filter(
      (l) => l.label && !l.curve && pair.has(l.from) && pair.has(l.to),
    );
    const widest = Math.max(
      0,
      ...labels.flatMap((l) => l.label!.split("\n").map((t) => textWidth(t, SMALL_FONT))),
    );
    return Math.max(NODE_GAP, widest + 36);
  };
  const rowWidth = (row: (typeof measured)[number]) =>
    row.reduce((sum, n, i) => sum + n.width + (i < row.length - 1 ? gapAfter(row, i) : 0), 0);
  const inner = Math.max(
    ...measured.map(rowWidth),
    spec.title ? textWidth(spec.title, TITLE_FONT) : 0,
  );
  const width = inner + MARGIN * 2;

  const texts: PlacedText[] = [];
  const boxes: PlacedBox[] = [];
  const placed = new Map<string, Box>();
  let y = MARGIN;

  if (spec.title) {
    texts.push({
      x: width / 2,
      y: y + TITLE_FONT,
      lines: [spec.title],
      size: TITLE_FONT,
      kind: "title",
      accent: false,
      anchor: "middle",
      owner: "title",
    });
    y += TITLE_FONT * LINE_HEIGHT + 36;
  }

  measured.forEach((row, rowIndex) => {
    const label = rows[rowIndex]!.label;
    if (label) {
      texts.push({
        x: MARGIN,
        y: y + ROW_FONT,
        lines: [label],
        size: ROW_FONT,
        kind: "row",
        accent: false,
        anchor: "start",
        owner: `row${rowIndex}`,
      });
      y += ROW_FONT * LINE_HEIGHT + 16;
    }
    const height = Math.max(...row.map((n) => n.height));
    let x = (width - rowWidth(row)) / 2;
    for (const [index, item] of row.entries()) {
      const box: Box = {
        node: item.node,
        x,
        y: y + (height - item.height) / 2,
        width: item.width,
        height: item.height,
        row: rowIndex,
      };
      placed.set(item.node.id, box);
      if (item.node.box) {
        boxes.push({
          path: roundRect(box, hash(item.node.id)),
          accent: !!item.node.accent,
          owner: item.node.id,
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
        });
      }
      const cx = x + item.width / 2;
      const top = box.y + PAD_Y;
      texts.push({
        x: cx,
        y: top + FONT * 0.82,
        lines: item.lines,
        size: FONT,
        kind: "label",
        accent: !!item.node.accent,
        anchor: "middle",
        owner: item.node.id,
      });
      if (item.subs.length) {
        texts.push({
          x: cx,
          y: top + item.lines.length * FONT * LINE_HEIGHT + SUB_FONT * 0.82,
          lines: item.subs,
          size: SUB_FONT,
          kind: "sub",
          accent: false,
          anchor: "middle",
          owner: item.node.id,
        });
      }
      x += item.width + (index < row.length - 1 ? gapAfter(row, index) : 0);
    }
    y += height + ROW_GAP;
  });

  let height = y - ROW_GAP + MARGIN;
  const paths: PlacedPath[] = [];
  for (const [index, l] of (spec.lines ?? []).entries()) {
    const from = placed.get(l.from);
    const to = placed.get(l.to);
    if (!from || !to) {
      throw new Error(`SketchDiagram: line ${l.from} -> ${l.to} names a node that does not exist.`);
    }
    const seed = hash(l.from + l.to) + index;
    const labelLines = l.label?.split("\n") ?? [];
    const owner = `${l.from}-${l.to}`;
    if (l.curve) {
      const start: Point = [from.x + from.width / 2, from.y + from.height + LINE_GAP];
      const end: Point = [to.x + to.width / 2, to.y + to.height + LINE_GAP];
      const bottom = Math.max(start[1], end[1]) + CURVE_DEPTH;
      const mid = (start[0] + end[0]) / 2;
      paths.push({
        owner,
        d: `M${start[0]} ${start[1]}Q${mid} ${bottom + CURVE_DEPTH * 0.6} ${end[0]} ${end[1]}M${start[0] + 1.5} ${start[1]}Q${mid - 2} ${bottom + CURVE_DEPTH * 0.6 + 2} ${end[0] - 1} ${end[1] + 1}`,
      });
      if (l.arrow) {
        paths.push({
          owner,
          d: arrow([end[0] + (start[0] < end[0] ? -9 : 9), end[1] + 14], end, seed)
            .split("M")
            .slice(-2)
            .map((p) => `M${p}`)
            .join(""),
        });
      }
      if (labelLines.length) {
        texts.push({
          x: mid,
          y: bottom + SMALL_FONT + 2,
          lines: labelLines,
          size: SMALL_FONT,
          kind: "line",
          accent: false,
          anchor: "middle",
          owner,
        });
        height = Math.max(height, bottom + SMALL_FONT * LINE_HEIGHT * labelLines.length + MARGIN);
      }
      continue;
    }
    const [start, end] = endpoints(from, to);
    paths.push({ owner, d: l.arrow ? arrow(start, end, seed) : line(start, end, seed) });
    if (labelLines.length) {
      const horizontal = from.row === to.row;
      const mx = (start[0] + end[0]) / 2;
      const my = (start[1] + end[1]) / 2;
      texts.push({
        x: horizontal ? mx : mx + 12,
        y: horizontal
          ? my - 10 - (labelLines.length - 1) * SMALL_FONT * LINE_HEIGHT
          : my + SMALL_FONT / 3,
        lines: labelLines,
        size: SMALL_FONT,
        kind: "line",
        accent: false,
        anchor: horizontal ? "middle" : "start",
        owner,
      });
    }
  }

  return { width: Math.round(width), height: Math.round(height), texts, boxes, paths };
}
