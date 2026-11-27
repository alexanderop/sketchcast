// The diagrams beyond boxes and arrows: who talks to whom, what happened when, how long things
// take, how a whole splits, how an idea branches, where things sit on two scales, and what
// records hold. Each kind is laid out here into the same shapes the sketch scene draws by hand,
// so every one of them appears step by step in the same pen.
import type { Diagram } from "@sketchcast/contracts/video";

import type { PlacedBox, PlacedPath, PlacedText, SketchLayout } from "./diagramLayout.ts";
import { arrow, line, rect, type Point } from "./sketch.ts";
import { theme } from "../theme.ts";

const FONT = 24;
const SMALL = 19;
const TITLE = 30;
// Average width of an Excalifont character, as a share of the font size.
const CHAR = 0.56;
const MARGIN = 40;

const widthOf = (text: string, size: number) =>
  Math.max(...text.split("\n").map((part) => part.length)) * size * CHAR;

/** Breaks a text into lines of at most `max` characters, at its spaces. */
export function wrap(text: string, max: number): string {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= max)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines.join("\n");
}

const seedOf = (text: string) => {
  let value = 7;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return (value % 9973) + 1;
};

interface Pen {
  /** The colour of everything drawn from now on, until it is set back. */
  tint: string | undefined;
  /** While true, what is drawn frames other items and does not steer the camera. */
  aside: boolean;
  texts: PlacedText[];
  boxes: PlacedBox[];
  paths: PlacedPath[];
  text: (
    owner: string,
    x: number,
    y: number,
    value: string,
    options?: {
      size?: number;
      kind?: PlacedText["kind"];
      anchor?: "start" | "middle";
      accent?: boolean;
    },
  ) => void;
  box: (
    owner: string,
    x: number,
    y: number,
    width: number,
    height: number,
    accent?: boolean,
  ) => void;
  path: (owner: string, d: string) => void;
  /** A straight line through the points. */
  through: (owner: string, points: Point[]) => void;
  /** A closed ring of the given radius, drawn as short strokes. */
  ring: (owner: string, cx: number, cy: number, radius: number) => void;
}

function pen(): Pen {
  const texts: PlacedText[] = [];
  const boxes: PlacedBox[] = [];
  const paths: PlacedPath[] = [];
  const self: Pen = {
    tint: undefined,
    aside: false,
    texts,
    boxes,
    paths,
    text(owner, x, y, value, options = {}) {
      texts.push({
        owner,
        x,
        y,
        lines: value.split("\n"),
        size: options.size ?? FONT,
        kind: options.kind ?? "label",
        anchor: options.anchor ?? "middle",
        accent: options.accent ?? false,
        tint: self.tint,
        aside: self.aside,
      });
    },
    box(owner, x, y, width, height, accent = false) {
      boxes.push({
        owner,
        x,
        y,
        width,
        height,
        accent,
        tint: self.tint,
        path: rect(x, y, width, height, seedOf(owner)),
      });
    },
    path(owner, d) {
      paths.push({ owner, d, tint: self.tint, aside: self.aside });
    },
    through(owner, points) {
      self.path(
        owner,
        points
          .slice(1)
          .map((point, i) => line(points[i]!, point, seedOf(`${owner}${i}`)))
          .join(""),
      );
    },
    ring(owner, cx, cy, radius) {
      const around: Point[] = Array.from({ length: 13 }, (_, i) => {
        const angle = (i / 12) * Math.PI * 2;
        return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
      });
      self.through(owner, around);
    },
  };
  return self;
}

type Of<K extends Diagram["kind"]> = Extract<Diagram, { kind: K }>;

// Who sends what to whom, top to bottom. Each actor is a box with a line under it.
function sequence(d: Of<"sequence">, p: Pen, top: number) {
  const column = Math.max(220, ...d.actors.map((actor) => widthOf(actor.text, FONT) + 70));
  const gap = 90;
  const centre = (id: string) => {
    const at = Math.max(
      0,
      d.actors.findIndex((actor) => actor.id === id),
    );
    return MARGIN + at * (column + gap) + column / 2;
  };
  const first = top + 64 + 76;
  const bottom = first + Math.max(0, d.messages.length - 1) * 78 + 60;
  for (const actor of d.actors) {
    const x = centre(actor.id);
    p.box(actor.id, x - column / 2, top, column, 64);
    p.text(actor.id, x, top + 41, actor.text);
    p.through(actor.id, [
      [x, top + 64],
      [x, bottom],
    ]);
  }
  d.messages.forEach((message, n) => {
    const y = first + n * 78;
    const [from, to] = [centre(message.from), centre(message.to)];
    if (from === to) {
      // A note to oneself: out to the side and back.
      p.through(message.id, [
        [from, y - 18],
        [from + 70, y - 18],
        [from + 70, y + 14],
      ]);
      p.path(message.id, arrow([from + 70, y + 14], [from + 6, y + 14], seedOf(message.id)));
      p.text(message.id, from + 84, y + 4, message.text, {
        size: SMALL,
        anchor: "start",
        kind: "sub",
      });
      return;
    }
    const toward = to > from ? 1 : -1;
    p.path(message.id, arrow([from + 6 * toward, y], [to - 8 * toward, y], seedOf(message.id)));
    p.text(message.id, (from + to) / 2, y - 14, message.text, {
      size: SMALL,
      kind: message.reply ? "sub" : "label",
    });
  });
  return {
    width: MARGIN * 2 + d.actors.length * column + (d.actors.length - 1) * gap,
    height: bottom + MARGIN,
  };
}

// What happened when, left to right on one line.
function timeline(d: Of<"timeline">, p: Pen, top: number) {
  const step = 230;
  const y = top + 120;
  const width = MARGIN * 2 + d.events.length * step;
  p.path("", arrow([MARGIN, y], [width - MARGIN, y], 11));
  let deepest = 0;
  d.events.forEach((event, n) => {
    const x = MARGIN + step / 2 + n * step;
    const words = wrap(event.text, 15);
    p.ring(event.id, x, y, 11);
    p.text(event.id, x, y - 40, event.when, { size: TITLE + 4, accent: true });
    p.text(event.id, x, y + 58, words, { size: FONT, kind: "sub" });
    deepest = Math.max(deepest, words.split("\n").length);
  });
  return { width, height: y + 52 + deepest * FONT * 1.3 + MARGIN };
}

// How long things take, and what overlaps: one bar per row on a shared scale.
function gantt(d: Of<"gantt">, p: Pen, top: number) {
  const names = Math.max(160, ...d.bars.map((bar) => widthOf(bar.text, FONT) + 30));
  const [low, high] = [
    Math.min(...d.bars.map((bar) => bar.from)),
    Math.max(...d.bars.map((bar) => bar.to)),
  ];
  const span = 720;
  const left = MARGIN + names;
  const x = (value: number) => left + ((value - low) / Math.max(high - low, 1e-9)) * span;
  const row = 74;
  d.bars.forEach((bar, n) => {
    const y = top + n * row;
    p.tint = theme.tones[n % theme.tones.length];
    p.text(bar.id, left - 22, y + 36, bar.text, { anchor: "start" });
    p.box(bar.id, x(bar.from), y + 8, Math.max(14, x(bar.to) - x(bar.from)), 44);
    // The label ends at the bars, so it is moved left by its own width.
    p.texts.at(-1)!.x = left - 22 - widthOf(bar.text, FONT);
  });
  p.tint = undefined;
  const axis = top + d.bars.length * row + 16;
  p.through("", [
    [left, axis],
    [left + span, axis],
  ]);
  const unit = d.unit ? ` ${d.unit}` : "";
  p.text("", left, axis + 34, `${low}${unit}`, { size: SMALL, kind: "sub" });
  p.text("", left + span, axis + 34, `${high}${unit}`, { size: SMALL, kind: "sub" });
  return { width: left + span + MARGIN + 40, height: axis + 34 + MARGIN };
}

// How a whole splits. Each slice is drawn as its own wedge, with its share written beside it.
function pie(d: Of<"pie">, p: Pen, top: number) {
  const radius = 230;
  const side = 330;
  const cx = MARGIN + side + radius;
  // Room above for the label of a slice that ends at the top.
  const cy = top + radius + 84;
  const total = d.slices.reduce((sum, slice) => sum + slice.value, 0) || 1;
  let from = -Math.PI / 2;
  for (const [n, slice] of d.slices.entries()) {
    p.tint = theme.tones[n % theme.tones.length];
    const sweep = (slice.value / total) * Math.PI * 2;
    const parts = Math.max(2, Math.ceil(sweep / 0.35));
    const arc: Point[] = Array.from({ length: parts + 1 }, (_, i) => {
      const angle = from + (sweep * i) / parts;
      return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
    });
    p.through(slice.id, [[cx, cy], ...arc, [cx, cy]]);
    const middle = from + sweep / 2;
    const right = Math.cos(middle) >= 0;
    const label = `${slice.text}\n${Math.round((slice.value / total) * 100)}%`;
    const x = cx + Math.cos(middle) * (radius + 34);
    p.text(
      slice.id,
      right ? x : x - widthOf(label, FONT),
      cy + Math.sin(middle) * (radius + 34),
      label,
      {
        anchor: "start",
      },
    );
    from += sweep;
  }
  p.tint = undefined;
  return { width: (MARGIN + side + radius) * 2, height: cy + radius + 60 + MARGIN };
}

// How an idea branches: the idea on the left, its branches beside it, their leaves beyond.
function mindmap(d: Of<"mindmap">, p: Pen, top: number) {
  const rootWidth = widthOf(d.root, TITLE) + 70;
  const branchWidth = Math.max(180, ...d.branches.map((branch) => widthOf(branch.text, FONT) + 56));
  const branchX = MARGIN + rootWidth + 130;
  const leafX = branchX + branchWidth + 110;
  const row = 58;
  let y = top;
  const placed = d.branches.map((branch) => {
    const leaves = branch.leaves ?? [];
    const height = Math.max(1, leaves.length) * row;
    const middle = y + height / 2;
    leaves.forEach((leaf, n) => {
      const at = y + n * row + row / 2;
      p.through(leaf.id, [
        [branchX + branchWidth + 8, middle],
        [leafX - 14, at],
      ]);
      p.text(leaf.id, leafX, at + 8, leaf.text, { size: SMALL + 2, anchor: "start", kind: "sub" });
    });
    y += height + 26;
    return { branch, middle };
  });
  const bottom = y - 26;
  const centre = (top + bottom) / 2;
  p.box("", MARGIN, centre - 40, rootWidth, 80, true);
  p.text("", MARGIN + rootWidth / 2, centre + 10, d.root, { size: TITLE, accent: true });
  for (const { branch, middle } of placed) {
    p.through(branch.id, [
      [MARGIN + rootWidth + 8, centre],
      [branchX - 10, middle],
    ]);
    p.box(branch.id, branchX, middle - 28, branchWidth, 56);
    p.text(branch.id, branchX + branchWidth / 2, middle + 9, branch.text);
  }
  const leafWidth = Math.max(
    0,
    ...d.branches.flatMap((branch) =>
      (branch.leaves ?? []).map((leaf) => widthOf(leaf.text, SMALL + 2)),
    ),
  );
  return { width: leafX + leafWidth + MARGIN, height: bottom + MARGIN };
}

// Where things sit on two scales at once.
function quadrant(d: Of<"quadrant">, p: Pen, top: number) {
  const side = 620;
  const left = MARGIN + 190;
  // A plain frame: hatching would lie under every point.
  p.through("", [
    [left, top],
    [left + side, top],
    [left + side, top + side],
    [left, top + side],
    [left, top],
  ]);
  p.through("", [
    [left + side / 2, top],
    [left + side / 2, top + side],
  ]);
  p.through("", [
    [left, top + side / 2],
    [left + side, top + side / 2],
  ]);
  p.text("", left, top + side + 42, d.x[0], { size: FONT, anchor: "start", kind: "sub" });
  p.text("", left + side - widthOf(d.x[1], FONT), top + side + 42, d.x[1], {
    size: FONT,
    anchor: "start",
    kind: "sub",
  });
  p.text("", left - 18 - widthOf(d.y[1], FONT), top + 22, d.y[1], {
    size: FONT,
    anchor: "start",
    kind: "sub",
  });
  p.text("", left - 18 - widthOf(d.y[0], FONT), top + side - 8, d.y[0], {
    size: FONT,
    anchor: "start",
    kind: "sub",
  });
  let widest = 0;
  for (const point of d.points) {
    const x = left + point.x * side;
    const y = top + (1 - point.y) * side;
    p.ring(point.id, x, y, 10);
    // The label goes beside the point where it crosses neither the frame nor the middle line,
    // and above the point when neither side is free.
    const wide = widthOf(point.text, FONT) + 12;
    const middle = left + side / 2;
    const clear = (from: number) =>
      from >= left && from + wide <= left + side && (from + wide < middle || from > middle);
    const beside = clear(x + 20) ? x + 20 : clear(x - 20 - wide) ? x - 20 - wide + 12 : undefined;
    const at = beside ?? Math.min(left + side - wide, Math.max(left + 8, x - wide / 2 + 6));
    p.text(point.id, at, beside === undefined ? y - 22 : y + 8, point.text, {
      anchor: "start",
      accent: true,
    });
    widest = Math.max(widest, at + wide);
  }
  return { width: Math.max(left + side, widest) + MARGIN, height: top + side + 42 + MARGIN };
}

// What records hold and how they point at each other: a card per record, a line per relation.
function entities(d: Of<"entities">, p: Pen, top: number) {
  const gap = 150;
  // Room above the cards for the lines that pass over a card between two others.
  const lift = d.links.some((link) => {
    const [a, b] = [
      d.entities.findIndex((e) => e.id === link.from),
      d.entities.findIndex((e) => e.id === link.to),
    ];
    return Math.abs(a - b) > 1;
  })
    ? 70
    : 0;
  let x = MARGIN;
  let deepest = 0;
  const placed = new Map<string, { x: number; width: number }>();
  for (const entity of d.entities) {
    const width = Math.max(
      200,
      widthOf(entity.title, FONT) + 50,
      ...entity.fields.map((field) => widthOf(field, SMALL) + 44),
    );
    const height = 58 + entity.fields.length * 32 + 16;
    const y = top + lift;
    p.box(entity.id, x, y, width, height);
    p.text(entity.id, x + width / 2, y + 37, entity.title, { accent: true });
    p.through(entity.id, [
      [x + 8, y + 54],
      [x + width - 8, y + 54],
    ]);
    entity.fields.forEach((field, n) =>
      p.text(entity.id, x + 22, y + 84 + n * 32, field, {
        size: SMALL,
        anchor: "start",
        kind: "sub",
      }),
    );
    placed.set(entity.id, { x, width });
    deepest = Math.max(deepest, height);
    x += width + gap;
  }
  for (const link of d.links) {
    const [from, to] = [placed.get(link.from), placed.get(link.to)];
    if (!from || !to) continue;
    const owner = `${link.from}-${link.to}`;
    const y = top + lift + 30;
    const [a, b] = [
      d.entities.findIndex((e) => e.id === link.from),
      d.entities.findIndex((e) => e.id === link.to),
    ];
    const forward = from.x < to.x;
    if (Math.abs(a - b) === 1) {
      const start: Point = [forward ? from.x + from.width + 8 : from.x - 8, y];
      const end: Point = [forward ? to.x - 10 : to.x + to.width + 10, y];
      p.path(owner, arrow(start, end, seedOf(owner)));
      if (link.text)
        p.text(owner, (start[0] + end[0]) / 2, y - 14, link.text, { size: SMALL, kind: "sub" });
    } else {
      // Over the cards in between.
      const [sx, ex] = [from.x + from.width / 2, to.x + to.width / 2];
      p.through(owner, [
        [sx, top + lift - 8],
        [sx, top + 22],
        [ex, top + 22],
      ]);
      p.path(owner, arrow([ex, top + 22], [ex, top + lift - 10], seedOf(owner)));
      if (link.text)
        p.text(owner, (sx + ex) / 2, top + 10, link.text, { size: SMALL, kind: "sub" });
    }
  }
  return { width: x - gap + MARGIN, height: top + lift + deepest + MARGIN };
}

/** Points along part of an ellipse. */
const arc = (
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
  parts: number,
): Point[] =>
  Array.from({ length: parts + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / parts;
    return [cx + Math.cos(angle) * rx, cy + Math.sin(angle) * ry];
  });

const frame = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];

type Glyph = NonNullable<Of<"c4">["rows"][number][number]["icon"]>;

// A small picture in the corner of a card, 30 px wide, drawn with the same pen.
function glyph(p: Pen, owner: string, name: Glyph, x: number, y: number) {
  const draw = (...strokes: Point[][]) => strokes.forEach((points) => p.through(owner, points));
  const dot = (cx: number, cy: number) =>
    p.through(owner, arc(cx, cy, 1.6, 1.6, 0, Math.PI * 2, 5));
  switch (name) {
    case "browser":
      draw(frame(x, y + 2, 30, 24), [
        [x, y + 9],
        [x + 30, y + 9],
      ]);
      dot(x + 5, y + 5.5);
      dot(x + 10, y + 5.5);
      break;
    case "mobile":
      draw(frame(x + 7, y, 16, 28), [
        [x + 12, y + 23],
        [x + 18, y + 23],
      ]);
      break;
    case "server":
      draw(frame(x + 2, y + 1, 26, 11), frame(x + 2, y + 16, 26, 11));
      dot(x + 8, y + 6.5);
      dot(x + 8, y + 21.5);
      break;
    case "cloud":
      draw([
        ...arc(x + 8, y + 18, 7, 7, Math.PI / 2, Math.PI * 1.5, 5),
        ...arc(x + 15, y + 11, 8, 8, Math.PI, Math.PI * 2, 6),
        ...arc(x + 23, y + 18, 7, 7, -Math.PI / 2, Math.PI / 2, 5),
        [x + 8, y + 25],
      ]);
      break;
    case "clock":
      draw(arc(x + 15, y + 14, 13, 13, 0, Math.PI * 2, 12), [
        [x + 15, y + 6],
        [x + 15, y + 14],
        [x + 21, y + 17],
      ]);
      break;
    case "mail":
      draw(frame(x, y + 4, 30, 20), [
        [x, y + 4],
        [x + 15, y + 15],
        [x + 30, y + 4],
      ]);
      break;
    case "lock":
      draw(frame(x + 4, y + 12, 22, 16), arc(x + 15, y + 12, 7, 9, Math.PI, Math.PI * 2, 6));
      break;
    case "gear":
      draw(arc(x + 15, y + 14, 6, 6, 0, Math.PI * 2, 8));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        draw([
          [x + 15 + Math.cos(a) * 9, y + 14 + Math.sin(a) * 9],
          [x + 15 + Math.cos(a) * 14, y + 14 + Math.sin(a) * 14],
        ]);
      }
      break;
  }
}

// One colour per kind of element, so a viewer tells them apart before reading.
const TONE: Record<Of<"c4">["rows"][number][number]["is"], string> = {
  person: theme.tones[0]!,
  system: theme.tones[1]!,
  container: theme.tones[1]!,
  component: theme.tones[4]!,
  database: theme.tones[2]!,
  queue: theme.tones[3]!,
};

// The C4 model: people and software as cards in rows, a frame around one system, and a labelled
// arrow for every "uses".
function c4(d: Of<"c4">, p: Pen, top: number) {
  const elements = d.rows.flat();
  const about = (text: string | undefined) => (text ? wrap(text, 24) : "");
  const kindOf = (e: (typeof elements)[number]) =>
    `[${e.is === "person" ? "Person" : e.is[0]!.toUpperCase() + e.is.slice(1)}${e.tech ? `: ${e.tech}` : ""}]`;
  const width = Math.max(
    250,
    ...elements.map((e) =>
      Math.max(
        widthOf(e.text, FONT) + (e.icon ? 124 : 50),
        widthOf(kindOf(e), SMALL) + 40,
        widthOf(about(e.about), SMALL) + 40,
      ),
    ),
  );
  const lines = Math.max(0, ...elements.map((e) => about(e.about).split("\n").length));
  const height = 86 + (elements.some((e) => e.about) ? lines * 26 + 8 : 0);
  const gapX = 190;
  // A frame ends below its last row, and the label of a link out of it needs room under that.
  const gapY = d.boundary ? 176 : 120;
  // Room for the frame and for the head of a person in the first row.
  const pad = d.boundary ? 34 : 0;
  const head = d.rows[0]?.some((e) => e.is === "person") ? 46 : 0;
  const widest = Math.max(1, ...d.rows.map((row) => row.length));
  const full = widest * width + (widest - 1) * gapX;
  const placed = new Map<string, { x: number; y: number }>();
  d.rows.forEach((row, r) => {
    // A fixed grid: the nth element of every row is in the same column, so a script decides
    // what stands under what.
    const start = MARGIN + pad;
    row.forEach((e, c) => {
      const x = start + c * (width + gapX);
      const y = top + pad + head + r * (height + gapY);
      placed.set(e.id, { x, y });
      const [cx, cy] = [x + width / 2, y + height / 2];
      p.tint = e.external ? theme.quiet : TONE[e.is];
      if (e.is === "database") {
        // A standing cylinder: a lid, two sides and a round floor.
        p.through(e.id, arc(cx, y, width / 2, 13, 0, Math.PI * 2, 16));
        p.through(e.id, [
          [x, y],
          [x, y + height],
          ...arc(cx, y + height, width / 2, 13, Math.PI, 0, 8),
          [x + width, y],
        ]);
      } else if (e.is === "queue") {
        // A lying cylinder: a pipe that things pass through.
        p.through(e.id, arc(x, cy, 13, height / 2, 0, Math.PI * 2, 14));
        p.through(e.id, [
          [x, y],
          [x + width, y],
          ...arc(x + width, cy, 13, height / 2, -Math.PI / 2, Math.PI / 2, 8),
          [x, y + height],
        ]);
      } else p.box(e.id, x, y, width, height, false);
      if (e.is === "person") {
        p.ring(e.id, cx, y - 22, 20);
      }
      if (e.is === "component") {
        // The two tabs of a component, on its left edge.
        for (const at of [y + 18, y + 46]) p.through(e.id, frame(x - 14, at, 28, 16));
      }
      if (e.icon) glyph(p, e.id, e.icon, x + 14, y + (e.is === "database" ? 22 : 12));
      // A cylinder's lid takes the top of the card.
      const down = e.is === "database" ? 10 : 0;
      p.text(e.id, cx, y + 40 + down, e.text);
      p.text(e.id, cx, y + 68 + down, kindOf(e), { size: SMALL, kind: "sub" });
      if (e.about)
        p.text(e.id, cx, y + 100 + down / 2, about(e.about), { size: SMALL, kind: "sub" });
      p.tint = undefined;
    });
  });
  if (d.boundary) {
    const inside = d.boundary.holds.flatMap((id) => placed.get(id) ?? []);
    const owner = d.boundary.holds[0] ?? "";
    if (inside.length) {
      const x0 = Math.min(...inside.map((at) => at.x)) - pad;
      const y0 = Math.min(...inside.map((at) => at.y)) - pad;
      const x1 = Math.max(...inside.map((at) => at.x)) + width + pad;
      const y1 = Math.max(...inside.map((at) => at.y)) + height + pad + 30;
      p.aside = true;
      p.through(owner, [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0],
      ]);
      p.text(owner, x0 + 16, y1 - 14, d.boundary.text, {
        size: SMALL,
        anchor: "start",
        kind: "sub",
      });
      p.aside = false;
    }
  }
  for (const link of d.links) {
    const [from, to] = [placed.get(link.from), placed.get(link.to)];
    if (!from || !to) continue;
    const owner = `${link.from}-${link.to}`;
    const centre = (at: { x: number; y: number }): Point => [at.x + width / 2, at.y + height / 2];
    const [a, b] = [centre(from), centre(to)];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    // Where the line from one middle to the other leaves a card.
    const reach = Math.min(
      dx === 0 ? Infinity : (width / 2 + 18) / Math.abs(dx),
      dy === 0 ? Infinity : (height / 2 + 18) / Math.abs(dy),
    );
    const start: Point = [a[0] + dx * reach, a[1] + dy * reach];
    const end: Point = [b[0] - dx * reach, b[1] - dy * reach];
    if (link.both) {
      const half: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
      p.path(owner, arrow(half, start, seedOf(owner)) + arrow(half, end, seedOf(`${owner}2`)));
    } else p.path(owner, arrow(start, end, seedOf(owner)));
    if (!link.text && !link.tech) continue;
    const label = [link.text ? wrap(link.text, 14) : [], link.tech ? `[${link.tech}]` : []]
      .flat()
      .join("\n");
    const [mx, my] = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
    if (Math.abs(dy) < 1)
      p.text(owner, mx, my - 14 - (label.split("\n").length - 1) * 22, label, {
        size: SMALL,
        kind: "sub",
      });
    else p.text(owner, mx + 16, my + 6, label, { size: SMALL, anchor: "start", kind: "sub" });
  }
  return {
    width: MARGIN * 2 + pad * 2 + full,
    height:
      top +
      head +
      pad * 2 +
      (pad ? 30 : 0) +
      d.rows.length * height +
      (d.rows.length - 1) * gapY +
      MARGIN,
  };
}

/** Lays a diagram out into the shapes the sketch scene draws. */
export function layoutDiagram(spec: {
  readonly title?: string | undefined;
  readonly diagram: Diagram;
}): SketchLayout {
  const p = pen();
  const top = MARGIN + (spec.title ? 70 : 0);
  const d = spec.diagram;
  const size =
    d.kind === "sequence"
      ? sequence(d, p, top)
      : d.kind === "timeline"
        ? timeline(d, p, top)
        : d.kind === "gantt"
          ? gantt(d, p, top)
          : d.kind === "pie"
            ? pie(d, p, top)
            : d.kind === "mindmap"
              ? mindmap(d, p, top)
              : d.kind === "quadrant"
                ? quadrant(d, p, top)
                : d.kind === "c4"
                  ? c4(d, p, top)
                  : entities(d, p, top);
  const width = Math.max(size.width, spec.title ? widthOf(spec.title, TITLE) + MARGIN * 2 : 0);
  if (spec.title) p.text("", width / 2, MARGIN + 30, spec.title, { size: TITLE, kind: "title" });
  return { width, height: size.height, texts: p.texts, boxes: p.boxes, paths: p.paths };
}

/** Every id a step of this diagram can show. */
export function idsOf(d: Diagram): string[] {
  switch (d.kind) {
    case "sequence":
      return [...d.actors.map((actor) => actor.id), ...d.messages.map((message) => message.id)];
    case "timeline":
      return d.events.map((event) => event.id);
    case "gantt":
      return d.bars.map((bar) => bar.id);
    case "pie":
      return d.slices.map((slice) => slice.id);
    case "mindmap":
      return d.branches.flatMap((branch) => [
        branch.id,
        ...(branch.leaves ?? []).map((leaf) => leaf.id),
      ]);
    case "quadrant":
      return d.points.map((point) => point.id);
    case "entities":
      return [
        ...d.entities.map((entity) => entity.id),
        ...d.links.map((link) => `${link.from}-${link.to}`),
      ];
    case "c4":
      return [
        ...d.rows.flat().map((element) => element.id),
        ...d.links.map((link) => `${link.from}-${link.to}`),
      ];
  }
}
