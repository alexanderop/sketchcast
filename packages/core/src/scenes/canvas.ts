// A whiteboard: shapes, words, code and pictures placed by hand, drawn with the pen of the
// diagrams. Every item sits where its shares of the picture say, and the moves of a blocks scene
// bring it in, push it around and take it away.
import { codeToTokens, type BundledLanguage } from "shiki";
import { CANVAS_FONTS, CODE_LINE, HAND_LINE, colorValue, wordsSize } from "../canvasLook.ts";
import {
  arrowParts,
  dashes,
  ellipse,
  hachure,
  insideEllipse,
  insideRoundRect,
  line,
  polylines,
  rect,
  roundRect,
  shaken,
  through,
  type Point,
} from "../sketch/sketch.ts";
import type { Cue } from "../sound.ts";
import { theme } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { CanvasItem, CanvasScene, Move } from "../types.ts";
import { headOf, matched, pathOf, turned, type Outline } from "./morph.ts";
import {
  CLIP_STEPS,
  clipStyle,
  clockOf,
  entrance,
  movesOf,
  pacedBoth,
  plainMoves,
  pop,
  swap,
  type Box,
  type Pose,
  type StepMove,
} from "./moves.ts";
import { esc, sceneFile, t } from "./shared.ts";
import { SHIFT_PAINTER, shiftPlan, shiftTweens, wordsHtml, wordsOf } from "./shift.ts";

// The pen is tuned for a drawing half this size, so a shape is drawn at half scale and shown
// doubled: the same wobble and the same line as a sketch.
const PEN = 2;

const DRAWN = new Set(["rect", "ellipse", "line", "arrow", "pen"]);

// The weight of the pen's line in its own units, and how long an arrow's head is with it: a bold
// arrow with the usual head ends in a stub.
const STROKE = { thin: 1.8, usual: 2.8, bold: 4.4 };
const HEAD = { thin: 10, usual: 11, bold: 17 };
// How much smaller or larger the words inside a shape are than the size fitted to it.
const TEXT_SIZE = { small: 0.72, large: 1.3 };
// How steady the pen is, in its own units: how far a line wobbles, how many times the pen goes
// around, and how far the fill lines wobble. Clean is the ruler, wild a hurried hand.
const ROUGH = {
  clean: { wobble: 0, passes: 1, fill: 0 },
  usual: { wobble: 1.8, passes: 2, fill: 0.8 },
  wild: { wobble: 4.5, passes: 2, fill: 2.4 },
};
const roughOf = (item: CanvasItem) => ROUGH[item.rough ?? "usual"];
/** How round the corners of a rect `w` by `h` are, in the pen's units. */
const radiusOf = (item: CanvasItem, w: number, h: number) =>
  item.corner === "pill"
    ? Math.min(w, h) / 2
    : item.corner === "round"
      ? Math.min(Math.min(w, h) * 0.2, 24)
      : 0;
// How far past an item's box a wipe or a typing still shows it, in pixels of the wide picture:
// as far as a shadow falls and blurs, a bob lifts, and a heavy or shaky line reaches past its box.
const CLIP_MARGIN = 64;
// How far a floating item bobs up and down, in pixels of the wide picture, and how long one
// bob takes at the least: each item takes a little longer, by its name, so two never bob as one.
const FLOAT = { lift: 7, period: 3.4 };

/** A dash and the gap after it, in the pen's units: longer and wider apart as the line is heavier. */
const dashOf = (weight: number): [dash: number, gap: number] => [weight * 2.5 + 3, weight * 2 + 4];
// The offset of a path of length 1 with nothing of it drawn. The gap of its dash pattern is twice
// the path, and the offset lies a little past 1: at exactly 1 the dash before ends where the path
// starts, and its round cap leaves a dot there while the path waits for its turn.
const HIDDEN = 1.01;
// How the `count` paths of a shape are drawn in, or taken back from the last one, within `length`
// seconds: one after another, each in the time of about two, so the pen has a clean tip. A solid
// shape has few paths, its strokes, and the two strokes of a line are drawn together.
const penPace = (length: number, count: number, dashed: boolean, back = false) => {
  const each = Math.min(dashed ? length * 0.3 : length, (2 * length) / Math.max(count, 2));
  return `duration: ${t(each)}, ease: "${dashed ? "none" : "power1.inOut"}", stagger: { amount: ${t(length - each)}${back ? `, from: "end"` : ""} }`;
};

const colorOf = (item: CanvasItem) => colorValue(item.color);

/** A font family to write inside a `style` attribute, whose own quotes are double. */
const familyOf = (font: NonNullable<CanvasItem["font"]>) =>
  CANVAS_FONTS[font].family.replaceAll('"', "'");

/** The two ends of a line or an arrow in its box `w` by `h`: it runs the way its size says. */
const endsOf = (item: CanvasItem, w: number, h: number): [Point, Point] => [
  [item.w >= 0 ? 0 : w, item.h >= 0 ? 0 : h],
  [item.w >= 0 ? w : 0, item.h >= 0 ? h : 0],
];

/** The points a pen stroke runs through, in its box `w` by `h`. A wild pen shakes them. */
const strokeOf = (item: CanvasItem, w: number, h: number): Point[] => {
  const numbers = item.points ?? [];
  const points: Point[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2)
    points.push([numbers[i]! * w, numbers[i + 1]! * h]);
  return item.rough === "wild" ? shaken(points, seedOf(item.id), ROUGH.wild.wobble * 0.5) : points;
};

/**
 * The line the pen draws of a shape in its box `w` by `h`, in its own units, going around
 * `passes` times: the outline, or the shaft of an arrow.
 */
const shapeOf = (item: CanvasItem, w: number, h: number, passes: number): string => {
  const { wobble } = roughOf(item);
  const seed = seedOf(item.id);
  const [from, to] = endsOf(item, w, h);
  if (item.is === "rect")
    return item.corner
      ? roundRect(1.5, 1.5, w - 3, h - 3, radiusOf(item, w - 3, h - 3), seed, wobble, passes)
      : rect(1.5, 1.5, w - 3, h - 3, seed, wobble, passes);
  if (item.is === "ellipse") return ellipse(1.5, 1.5, w - 3, h - 3, seed, wobble, passes);
  if (item.is === "line") return line(from, to, seed, wobble, passes);
  if (item.is === "arrow")
    return arrowParts(from, to, seed, HEAD[item.stroke ?? "usual"], passes, wobble).shaft;
  return through(strokeOf(item, w, h));
};

/** Whether a shape is filled with pen lines: a rect or an ellipse that asks for it. */
const hatched = (item: CanvasItem) =>
  item.fill === true && (item.is === "rect" || item.is === "ellipse");

/** Whether a shape is filled flat: a rect, an ellipse or a pen that asks for it. */
const solid = (item: CanvasItem) =>
  item.fill === "solid" && (item.is === "rect" || item.is === "ellipse" || item.is === "pen");

/** One closed path that fills a shape, in the pen's units. A pen closes its own stroke. */
const solidOf = (item: CanvasItem, w: number, h: number): string => {
  const n = (value: number) => Math.round(value * 10) / 10;
  const close = (points: ReadonlyArray<Point>) => {
    if (points.length < 3) return "";
    const [first, ...rest] = points;
    return `M${n(first![0])} ${n(first![1])}${rest.map(([x, y]) => `L${n(x)} ${n(y)}`).join("")}Z`;
  };
  if (item.is === "pen") {
    const d = through(strokeOf(item, w, h), true);
    return d === "" ? "" : `${d}Z`;
  }
  return close(polylines(shapeOf(item, w, h, 1)).flat());
};

/** Dark words on a light flat fill, so they stay readable. */
const labelInk = (item: CanvasItem): string => {
  if (!solid(item)) return theme.ink;
  const hex = colorOf(item).slice(1);
  const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  const light = (0.299 * channel(0) + 0.587 * channel(2) + 0.114 * channel(4)) / 255 > 0.62;
  return light ? theme.ground : theme.ink;
};

/** The pen lines that fill a shape `w` by `h`, kept inside its outline. */
const fillOf = (item: CanvasItem, w: number, h: number): string => {
  const [x, y, width, height] = [4, 4, w - 8, h - 8];
  const inside =
    item.is === "ellipse"
      ? insideEllipse(x, y, width, height)
      : item.corner
        ? insideRoundRect(x, y, width, height, radiusOf(item, width, height))
        : undefined;
  return hachure(x, y, width, height, seedOf(item.id) + 3, 9, roughOf(item).fill, inside);
};

/** The units a shift moves: the words of a text, or the lines of code. */
const unitsOf = (item: CanvasItem) =>
  item.is === "code" ? (item.text ?? "").split("\n") : wordsOf(item.text ?? "");

/** The item as a move to `place` leaves it: its place, size, turn and colour. */
const placedAt = (item: CanvasItem, place: NonNullable<Move["place"]>): CanvasItem => {
  const { x, y, w, h, turn, color } = place;
  return {
    ...item,
    ...(x === undefined ? {} : { x }),
    ...(y === undefined ? {} : { y }),
    ...(w === undefined ? {} : { w }),
    ...(h === undefined ? {} : { h }),
    ...(turn === undefined ? {} : { turn }),
    ...(color === undefined ? {} : { color }),
  };
};

/** What an item is at a moment: itself as the moves before then left it, and its wrapper's scale and opacity. */
export interface Moved {
  readonly item: CanvasItem;
  readonly scale: number;
  readonly opacity: number;
}

/**
 * The item as every move of it before `until` leaves it, in the order the moves happen. A move
 * still on its way then counts as arrived, as it is hurried to arrive just then.
 */
export const movedAt = (
  item: CanvasItem,
  moves: ReadonlyArray<StepMove>,
  when: (move: StepMove) => number,
  until: { at: number; index: number },
): Moved =>
  moves
    .map((move, index) => ({ move, index, at: when(move) }))
    .filter(
      ({ move, index, at }) =>
        move.on === item.id &&
        move.do === "move" &&
        move.place !== undefined &&
        (at < until.at || (at === until.at && index < until.index)),
    )
    .toSorted((a, b) => a.at - b.at || a.index - b.index)
    .reduce(
      (now, { move }) => ({
        item: placedAt(now.item, move.place!),
        scale: move.place!.scale ?? now.scale,
        opacity: move.place!.opacity ?? now.opacity,
      }),
      { item, scale: 1, opacity: 1 } as Moved,
    );

const seedOf = (text: string) => {
  let value = 7;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return (value % 9973) + 1;
};

/**
 * The board in pixels: the whole wide picture, or as wide as a narrower one (a Short, or the
 * upper half of a Short with the camera below) with the same shape.
 */
export const boardOf = () =>
  theme.width / theme.height < 16 / 9 - 0.01
    ? { width: theme.width, height: Math.round((theme.width * 9) / 16) }
    : { width: theme.width, height: theme.height };

/**
 * The size of the words inside a rect or an ellipse: as large as fits, at most 64 pixels of the
 * wide picture. Smaller is a share of that; larger grows it but stays inside the shape.
 */
function labelSize(
  width: number,
  height: number,
  lines: number,
  chars: number,
  unit: number,
  size: CanvasItem["textSize"],
  letter = CANVAS_FONTS.hand.width,
): number {
  const byHeight = (share: number) => (height * share) / (lines * HAND_LINE);
  const byWidth = (share: number) => (width * share) / (Math.max(chars, 1) * letter);
  const fitted = Math.min(64 * unit, byHeight(0.7), byWidth(0.84));
  if (size === "small") return Math.floor(fitted * TEXT_SIZE.small);
  if (size === "large")
    return Math.floor(Math.min(fitted * TEXT_SIZE.large, byHeight(0.82), byWidth(0.9)));
  return Math.floor(fitted);
}

export async function canvasScene(
  scene: CanvasScene,
  plan: ScenePlan,
  id: string,
  asset: (path: string) => string,
  cue: Cue,
): Promise<string> {
  const board = boardOf();
  // Everything is sized for a board 1920 wide and shrinks with a narrower one.
  const unit = board.width / 1920;
  const clock = clockOf(plan);
  const moves = movesOf(scene.steps);
  const el = (item: CanvasItem) => `${id}-${item.id}`;
  const html: string[] = [];
  const timeline: string[] = [];
  const boxOf = (item: CanvasItem): Required<Box> => {
    const between = item.is === "line" || item.is === "arrow";
    return {
      // A line's box is the one its two ends span.
      left: (between ? Math.min(item.x, item.x + item.w) : item.x) * board.width,
      top: (between ? Math.min(item.y, item.y + item.h) : item.y) * board.height,
      width: Math.max(2, Math.abs(item.w) * board.width),
      height: Math.max(2, Math.abs(item.h) * board.height),
    };
  };
  // Where a swap finds an item: its box, scale and turn as its moves left it. A text or code is
  // as wide as its letters, which only the browser knows, so its width is the width they are
  // likely to take.
  const poseOf = ({ item, scale }: Moved): Pose => {
    const box = boxOf(item);
    const words = item.is === "text" || item.is === "code";
    if (!words) return { box, scale, turn: item.turn ?? 0 };
    const lines = (item.text ?? "").split("\n");
    const chars = Math.max(...lines.map((each) => each.length));
    const size = wordsSize(box.height, lines.length, item.is === "code");
    const letter = CANVAS_FONTS[item.is === "code" ? "mono" : (item.font ?? "hand")].width;
    return { box: { ...box, width: chars * letter * size }, scale, turn: item.turn ?? 0, words };
  };
  // The size of the words inside a rect or an ellipse.
  const labelOf = (item: CanvasItem) => {
    const { width, height } = boxOf(item);
    const lines = (item.text ?? "").split("\n");
    const chars = Math.max(...lines.map((each) => each.length));
    const letter = CANVAS_FONTS[item.font ?? "hand"].width;
    return labelSize(width, height, lines.length, chars, unit, item.textSize, letter);
  };
  // The texts and the code of a shift carry every word or line in an element of its own.
  const shifts = moves.filter((move) => move.do === "swap" && move.how === "shift");
  const shifted = new Set(shifts.flatMap((move) => [move.on, move.with ?? ""]));
  const unitOf = (item: CanvasItem) => (n: number) => `${el(item)}-u${n}`;
  // The shapes a move gives another size carry an id on every path, so each is redrawn.
  const sizedIds = new Set(
    moves
      .filter(
        (move) =>
          move.do === "move" && (move.place?.w !== undefined || move.place?.h !== undefined),
      )
      .map((move) => move.on),
  );
  // What the pen of an item drew once around, in the pixels of the board, turned as the item is.
  // A wrapper's scale grows it around the middle of its box.
  const outlineOf = (item: CanvasItem, grown = 1): Outline & { arrow: boolean } => {
    const { left, top, width, height } = boxOf(item);
    const scale = PEN * unit;
    const [w, h] = [width / scale, height / scale];
    const [cx, cy] = [left + width / 2, top + height / 2];
    const points = polylines(shapeOf(item, w, h, 1))
      .flat()
      .map(([x, y]): Point => [
        cx + (left + x * scale - cx) * grown,
        cy + (top + y * scale - cy) * grown,
      ]);
    return {
      points: turned(points, item.turn ?? 0, [cx, cy]),
      closed: item.is === "rect" || item.is === "ellipse",
      fixed: item.is === "line" || item.is === "arrow",
      arrow: item.is === "arrow",
    };
  };
  // What the pen draws of a shape in a box `width` by `height` pixels, in its own units: the fill
  // lines and the lines of the pen. A dashed line is cut into dashes, each a path the pen draws in
  // one after another, since it is the dash pattern that draws a path in. A solid line is cut into
  // its strokes, as the pattern of one path of several strokes starts again at each of them.
  const penPaths = (item: CanvasItem, width: number, height: number) => {
    const scale = PEN * unit;
    const [w, h] = [width / scale, height / scale];
    const weight = STROKE[item.stroke ?? "usual"];
    const dashed = item.dash === true;
    const pen: string[] = [];
    const draw = (d: string, dash = dashed) =>
      pen.push(...(dash ? dashes(d, ...dashOf(weight)) : d.split(/(?=M)/)));
    // A dashed line is drawn once around: two passes of dashes would not lie on each other.
    const passes = dashed ? 1 : roughOf(item).passes;
    const fill = hatched(item) ? [fillOf(item, w, h)] : [];
    const flat = solid(item) ? solidOf(item, w, h) : "";
    if (item.is === "arrow") {
      // The head of a dashed arrow stays solid, so it still reads as a head.
      const [from, to] = endsOf(item, w, h);
      const { wobble } = roughOf(item);
      const parts = arrowParts(
        from,
        to,
        seedOf(item.id),
        HEAD[item.stroke ?? "usual"],
        passes,
        wobble,
      );
      if (dashed) draw(parts.shaft);
      draw(dashed ? parts.head : parts.shaft + parts.head, false);
    } else draw(shapeOf(item, w, h, passes));
    return { fill, pen, solid: flat, w, h };
  };

  // A morph between two shapes draws the outline that changes on a layer of its own over the board.
  const layers: string[] = [];
  // Each side starts or ends where its moves left it: its place, size, turn, scale and colour.
  const shapeMorph = (was: Moved, then: Moved, when: number, move: StepMove) => {
    const [item, next] = [was.item, then.item];
    const [a, b] = [outlineOf(item, was.scale), outlineOf(next, then.scale)];
    const [from, to] = matched(a, b);
    const scale = PEN * unit;
    const grown = (each: CanvasItem) => (each === item ? was.scale : then.scale);
    const weight = (each: CanvasItem) => t(STROKE[each.stroke ?? "usual"] * scale * grown(each));
    const head = (each: CanvasItem) => HEAD[each.stroke ?? "usual"] * scale * grown(each);
    const seen = (each: CanvasItem) =>
      (each.opacity ?? 1) * (each === item ? was.opacity : then.opacity);
    const { length, ease } = pacedBoth(move, 0.6, "power2.inOut");
    const layer = `${el(item)}-m${layers.length}`;
    // A dashed line closes its gaps on the way to a solid one, or opens them the other way.
    const dashes = (each: CanvasItem) => {
      const [dash, gap] = dashOf(STROKE[each.stroke ?? "usual"]).map((part) => part * scale);
      return each.dash ? `${t(dash!)} ${t(gap!)}` : `${t(dash! + gap!)} 0`;
    };
    const dashing = item.dash === true || next.dash === true;
    const dashFrom = dashing ? `, "stroke-dasharray": "${dashes(item)}"` : "";
    const dashTo = dashing ? `, "stroke-dasharray": "${dashes(next)}"` : "";
    const arrows = a.arrow || b.arrow;
    layers.push(
      `        <svg class="${id}-morph" id="${layer}" width="${board.width}" height="${board.height}" viewBox="0 0 ${board.width} ${board.height}" style="color: ${colorOf(item)}" data-layout-allow-overlap data-layout-allow-overflow><path id="${layer}-a" d="${pathOf(from)}" stroke-width="${weight(item)}"${dashing ? ` stroke-dasharray="${dashes(item)}"` : ""}/>${arrows ? `<path id="${layer}-h" d="${headOf(from, head(item), a.arrow)}" stroke-width="${weight(item)}"/>` : ""}</svg>`,
    );
    const at = Number(t(when));
    const end = at + Number(t(length));
    const quick = t(length * 0.15);
    // The old words and fill fade over the first six tenths, the new ones over the last: they
    // overlap in the middle, so the shape is never empty.
    const most = t(length * 0.6);
    const parts = (each: CanvasItem) => ({
      pen: `#${el(each)} .${id}-pen`,
      fill:
        each.fill === true || each.fill === "solid"
          ? `#${el(each)} .${id}-fill, #${el(each)} .${id}-solid`
          : undefined,
      label:
        each.text && (each.is === "rect" || each.is === "ellipse")
          ? `#${el(each)} .${id}-label`
          : undefined,
    });
    const [old, fresh] = [parts(item), parts(next)];
    const slow = (each: typeof old) => [each.fill, each.label].filter(Boolean).join(", ");
    // The words ride with the outline from the middle of one shape to the middle of the other,
    // and grow from the size they are seen at to the other's. They keep the size they were written
    // at when their shape is resized, and their wrapper's scale and turn act on them.
    const [p, q] = [poseOf(was), poseOf(then)];
    const middle = ({ box }: Pose): [number, number] => [
      box.left + box.width / 2,
      box.top + box.height / 2,
    ];
    const [[px, py], [qx, qy]] = [middle(p), middle(q)];
    const written = (each: CanvasItem) =>
      labelOf(scene.items.find((own) => own.id === each.id) ?? each);
    const [sizeA, sizeB] = [written(item) * p.scale, written(next) * q.scale];
    const r = (value: number) => Math.round(value * 1000) / 1000;
    // A way seen on the picture, in the space of a wrapper turned and scaled as `pose`.
    const inside = ([x, y]: [number, number], pose: Pose) => {
      const [cos, sin] = [
        Math.cos((pose.turn * Math.PI) / 180),
        Math.sin((pose.turn * Math.PI) / 180),
      ];
      return [r((x * cos + y * sin) / pose.scale), r((-x * sin + y * cos) / pose.scale)];
    };
    const [goX, goY] = inside([qx - px, qy - py], p);
    const [comeX, comeY] = inside([px - qx, py - qy], q);
    const turn = r(q.turn - p.turn);
    const [away, back] = [
      `x: ${goX}, y: ${goY}, scale: ${r(sizeB / sizeA)}${turn ? `, rotation: ${turn}` : ""}`,
      `x: ${comeX}, y: ${comeY}, scale: ${r(sizeA / sizeB)}${turn ? `, rotation: ${-turn}` : ""}`,
    ];
    const still = `x: 0, y: 0, scale: 1${turn ? ", rotation: 0" : ""}`;
    const rides = [
      ...(old.label
        ? [
            `    tl.fromTo("${old.label}", { ${still} }, { ${away}, duration: ${t(length)}, ease: "${ease}", immediateRender: false }, ${t(at)});`,
            `    tl.fromTo("${old.label}", { ${away} }, { ${still}, duration: 0.01, ease: "steps(1)", immediateRender: false }, ${end.toFixed(3)});`,
          ]
        : []),
      ...(fresh.label
        ? [
            `    tl.fromTo("${fresh.label}", { ${back} }, { ${still}, duration: ${t(length)}, ease: "${ease}" }, ${t(at)});`,
          ]
        : []),
    ];
    const lines = [
      // The real shapes stand at both ends; the outline that changes is only there in between.
      `    tl.fromTo("#${layer}", { opacity: 0 }, { opacity: 1, duration: 0.01, ease: "steps(1)" }, ${t(at)});`,
      `    tl.fromTo("#${layer}", { opacity: 1 }, { opacity: 0, duration: 0.01, ease: "steps(1)", immediateRender: false }, ${(end - 0.01).toFixed(3)});`,
      `    tl.fromTo("#${layer}", { color: "${colorOf(item)}" }, { color: "${colorOf(next)}", duration: ${t(length)}, ease: "${ease}" }, ${t(at)});`,
      `    tl.fromTo("#${layer}-a", { attr: { d: "${pathOf(from)}", "stroke-width": ${weight(item)}${dashFrom} }, opacity: ${seen(item)} }, { attr: { d: "${pathOf(to)}", "stroke-width": ${weight(next)}${dashTo} }, opacity: ${seen(next)}, duration: ${t(length)}, ease: "${ease}" }, ${t(at)});`,
      ...(arrows
        ? [
            `    tl.fromTo("#${layer}-h", { attr: { d: "${headOf(from, head(item), a.arrow)}", "stroke-width": ${weight(item)} }, opacity: ${a.arrow ? seen(item) : 0} }, { attr: { d: "${headOf(to, head(next), b.arrow)}", "stroke-width": ${weight(next)} }, opacity: ${b.arrow ? seen(next) : 0}, duration: ${t(length)}, ease: "${ease}" }, ${t(at)});`,
          ]
        : []),
      // The old shape hands its line over at once.
      `    tl.fromTo("${old.pen}", { opacity: 1 }, { opacity: 0, duration: ${quick}, ease: "none", immediateRender: false }, ${t(at)});`,
      ...(slow(old)
        ? [
            `    tl.fromTo("${slow(old)}", { opacity: 1 }, { opacity: 0, duration: ${most}, ease: "power1.in", immediateRender: false }, ${t(at)});`,
          ]
        : []),
      `    tl.to("#${el(item)}", { opacity: 0, duration: 0.01, ease: "steps(1)" }, ${(end - 0.01).toFixed(3)});`,
      // Once it is hidden it is whole again, should it come back later.
      `    tl.fromTo("${[old.pen, slow(old)].filter(Boolean).join(", ")}", { opacity: 0 }, { opacity: 1, duration: 0.01, ease: "steps(1)", immediateRender: false }, ${(end - 0.01).toFixed(3)});`,
      `    tl.fromTo("#${el(next)}", { opacity: 0 }, { opacity: 1, duration: 0.01, ease: "steps(1)" }, ${t(at)});`,
      `    tl.fromTo("${fresh.pen}", { opacity: 0 }, { opacity: 1, duration: ${quick}, ease: "none" }, ${(end - length * 0.15).toFixed(3)});`,
      ...(slow(fresh)
        ? [
            `    tl.fromTo("${slow(fresh)}", { opacity: 0 }, { opacity: 1, duration: ${most}, ease: "power1.out" }, ${(at + length * 0.4).toFixed(3)});`,
          ]
        : []),
      ...rides,
    ];
    return lines;
  };

  /**
   * The moves of an item to other places, sizes and colours. Each move starts from where the
   * moves before it left the item, so every tween is written with both its ends and the picture
   * at a second is the same whichever way the timeline was scrubbed to it.
   */
  const movedTweens = (
    item: CanvasItem,
    own: ReadonlyArray<StepMove>,
    chars: number,
    drawn: boolean,
  ): string[] => {
    const between = item.is === "line" || item.is === "arrow";
    const words = item.is === "text" || item.is === "code";
    const base = boxOf(item);
    // The item as each move leaves it, in the order the moves happen.
    const states = new Map<StepMove, CanvasItem>();
    const before = new Map<StepMove, CanvasItem>();
    let now: CanvasItem = item;
    own
      .map((move, index) => ({ move, index, at: clock.when(move) }))
      .filter(({ move }) => move.do === "move" && move.place)
      .toSorted((a, b) => a.at - b.at || a.index - b.index)
      .forEach(({ move }) => {
        const { x, y, w, h, color } = move.place!;
        before.set(move, now);
        now = {
          ...now,
          ...(x === undefined ? {} : { x }),
          ...(y === undefined ? {} : { y }),
          ...(w === undefined ? {} : { w }),
          ...(h === undefined ? {} : { h }),
          ...(color === undefined ? {} : { color }),
        };
        states.set(move, now);
      });
    const own0 = drawn ? penPaths(item, base.width, base.height) : undefined;
    // The paths of a shape in another box. A solid line is drawn again by the same hand, so its
    // wobble and its weight stay; the dashes and the fill lines are the item's own, stretched to
    // the new box, since how many there are depends on the size.
    const pathsIn = (next: CanvasItem) => {
      const { width, height } = boxOf(next);
      const fresh = penPaths(next, width, height);
      const [from0, to0] = endsOf(item, own0!.w, own0!.h);
      const [from1, to1] = endsOf(next, fresh.w, fresh.h);
      const along = (v: number, a0: number, b0: number, a1: number, b1: number) =>
        a1 + ((v - a0) * (b1 - a1)) / (b0 - a0 || 1);
      const stretched = (d: string) =>
        mapPoints(d, (px, py) => [
          along(px, from0[0], to0[0], from1[0], to1[0]),
          along(py, from0[1], to0[1], from1[1], to1[1]),
        ]);
      const redrawn = !item.dash && fresh.pen.length === own0!.pen.length;
      return {
        svg: { width: t(width), height: t(height), box: `0 0 ${t(fresh.w)} ${t(fresh.h)}` },
        paths: [
          ...(own0!.solid ? [fresh.solid || stretched(own0!.solid)] : []),
          ...own0!.fill.map(stretched),
          ...own0!.pen.map((d, i) => (redrawn ? fresh.pen[i]! : stretched(d))),
        ],
      };
    };
    const sizeTweens = (move: StepMove, at: number, length: number, ease: string): string[] => {
      const [from, to] = [before.get(move)!, states.get(move)!];
      const paced = `duration: ${t(length)}, ease: "${ease}", immediateRender: false`;
      const lines: string[] = [];
      const place = move.place!;
      if (place.w !== undefined || place.h !== undefined) {
        if (drawn) {
          const [a, b] = [pathsIn(from), pathsIn(to)];
          lines.push(
            `    tl.fromTo("#${el(item)} svg", { attr: { width: ${a.svg.width}, height: ${a.svg.height}, viewBox: "${a.svg.box}" } }, { attr: { width: ${b.svg.width}, height: ${b.svg.height}, viewBox: "${b.svg.box}" }, ${paced} }, ${t(at)});`,
            ...a.paths.map(
              (d, i) =>
                `    tl.fromTo("#${el(item)}-p${i}", { attr: { d: "${d}" } }, { attr: { d: "${b.paths[i]}" }, ${paced} }, ${t(at)});`,
            ),
          );
        }
        if (words) {
          // The words grow by a zoom, not by their font size: a zoom lays them out again, so the
          // item is as wide as its words at every frame, and HyperFrames wants a font size still.
          const count = (item.text ?? "").split("\n").length;
          const size = (each: CanvasItem) =>
            wordsSize(boxOf(each).height, count, item.is === "code");
          const zoom = (each: CanvasItem) => Math.round((size(each) / size(item)) * 1000) / 1000;
          if (zoom(from) !== zoom(to))
            lines.push(
              `    tl.fromTo("#${el(item)} .${id}-${item.is === "code" ? "code" : "words"}", { zoom: ${zoom(from)} }, { zoom: ${zoom(to)}, ${paced} }, ${t(at)});`,
            );
        }
      }
      if (
        place.color !== undefined &&
        from.color !== to.color &&
        item.is !== "code" &&
        item.is !== "image"
      ) {
        const part = drawn ? `#${el(item)} svg` : `#${el(item)} .${id}-words`;
        lines.push(
          `    tl.fromTo("${part}", { color: "${colorOf(from)}" }, { color: "${colorOf(to)}", ${paced} }, ${t(at)});`,
        );
      }
      return lines;
    };
    return plainMoves(
      own,
      `#${el(item)}`,
      `#${el(item)}-w`,
      clock,
      (place, move) => {
        const box = boxOf(states.get(move) ?? item);
        const sized = place.w !== undefined || place.h !== undefined;
        return {
          // A line's box starts at its other end once it is turned around.
          ...(place.x === undefined && !(between && sized) ? {} : { x: box.left - base.left }),
          ...(place.y === undefined && !(between && sized) ? {} : { y: box.top - base.top }),
          // Words take the width their letters need.
          ...((place.w === undefined && !(between && sized)) || words ? {} : { width: box.width }),
          ...(place.h === undefined && !(between && sized) ? {} : { height: box.height }),
          ...(place.scale === undefined ? {} : { scale: place.scale }),
          ...(place.turn === undefined ? {} : { rotation: place.turn }),
          ...(place.opacity === undefined ? {} : { opacity: place.opacity }),
        };
      },
      chars,
      (move, at, pace) => sizeTweens(move, at, pace.length, pace.ease),
      true,
    );
  };

  for (const item of scene.items) {
    const drawn = DRAWN.has(item.is);
    const paths: string[] = [];
    const between = item.is === "line" || item.is === "arrow";
    const { left, top, width, height } = boxOf(item);
    const color = colorOf(item);
    let inner = "";
    let sized = `width: ${width.toFixed(1)}px; height: ${height.toFixed(1)}px;`;
    let chars = 12;

    if (drawn) {
      const scale = PEN * unit;
      const [w, h] = [width / scale, height / scale];
      const weight = STROKE[item.stroke ?? "usual"];
      const drawing = penPaths(item, width, height);
      paths.push(
        ...[
          ...(drawing.solid ? [["solid", drawing.solid] as const] : []),
          ...drawing.fill.map((d) => ["fill", d] as const),
          ...drawing.pen.map((d) => ["pen", d] as const),
        ].map(
          ([kind, d], n) =>
            `<path class="${id}-${kind}"${sizedIds.has(item.id) ? ` id="${el(item)}-p${n}"` : ""} d="${d}" pathLength="1"/>`,
        ),
      );
      const look = [`color: ${color}`, ...(weight === STROKE.usual ? [] : [`--pen: ${weight}`])];
      inner = `<svg width="${width.toFixed(1)}" height="${height.toFixed(1)}" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" style="${look.join("; ")}">${paths.join("")}</svg>`;
      // Words inside a shape are fitted to it, and may be asked smaller or larger within it.
      if (item.text && (item.is === "rect" || item.is === "ellipse")) {
        const lines = item.text.split("\n");
        chars = Math.max(...lines.map((each) => each.length));
        const font = item.font ? `; font-family: ${familyOf(item.font)}` : "";
        inner += `<div class="${id}-label" data-edit="item:${item.id}:text" style="font-size: ${labelOf(item)}px; color: ${labelInk(item)}${font}">${esc(item.text)}</div>`;
      }
    } else if (item.is === "text") {
      const lines = (item.text ?? "").split("\n");
      chars = Math.max(...lines.map((each) => each.length));
      const size = wordsSize(height, lines.length, false);
      sized = `height: ${height.toFixed(1)}px;`;
      const words = shifted.has(item.id)
        ? wordsHtml(item.text ?? "", unitOf(item), `${id}-u`)
        : esc(item.text ?? "");
      const look = [
        `font-size: ${size}px`,
        `color: ${color}`,
        ...(item.font ? [`font-family: ${familyOf(item.font)}`] : []),
        ...(item.weight ? [`font-weight: 700`] : []),
        ...(item.align ? [`text-align: ${item.align}`] : []),
      ];
      inner = `<div class="${id}-words" data-edit="item:${item.id}:text" style="${look.join("; ")}">${words}</div>`;
    } else if (item.is === "code") {
      const code = item.text ?? "";
      const lines = code.split("\n");
      chars = Math.max(...lines.map((each) => each.length));
      const size = wordsSize(height, lines.length, true);
      const { tokens } = await codeToTokens(code, {
        lang: (item.lang ?? "ts") as BundledLanguage,
        theme: theme.codeTheme,
      });
      sized = `height: ${height.toFixed(1)}px;`;
      inner = `<div class="${id}-code" style="font-size: ${size}px">${tokens
        .map(
          (row, n) =>
            `<span class="ln"${shifted.has(item.id) ? ` id="${unitOf(item)(n)}"` : ""} data-edit="item:${item.id}:code" data-line="${n + 1}">${row.map((token) => `<span style="color:${token.color}">${esc(token.content)}</span>`).join("") || " "}</span>`,
        )
        .join("")}</div>`;
    } else {
      // A mask cuts the picture to its shape, and the picture fills the shape it is cut to.
      const cut =
        item.mask === "circle"
          ? ` class="${id}-mask" style="clip-path: circle(closest-side)"`
          : item.mask === "round"
            ? ` class="${id}-mask" style="border-radius: ${t(Math.min(width, height) * 0.12)}px"`
            : "";
      inner = `<img src="${asset(item.image ?? "")}" alt=""${cut} />`;
    }

    // The item's own opacity is a layer of its own inside the element that comes in and is dimmed,
    // so an entrance, a dim and a move's opacity on the wrapper all multiply with it.
    if (item.opacity !== undefined && item.opacity < 1)
      inner = `<div class="${id}-look" style="opacity: ${item.opacity}">${inner}</div>`;
    // A shadow and a bob are a layer of their own inside the element that comes in, so neither
    // fights an entrance, and the wrapper stays where the nudge and the moves put it.
    if (item.shadow || item.float) {
      const shade = item.shadow
        ? ` style="filter: drop-shadow(0 ${t(10 * unit)}px ${t(14 * unit)}px rgba(0, 0, 0, 0.55))"`
        : "";
      inner = `<div class="${id}-fx" id="${el(item)}-f"${shade}>${inner}</div>`;
    }
    const wrapper = `#${el(item)}-w`;
    const target = `#${el(item)}`;
    // Only a wipe and a typing clip an item: the rest keep no clip at all.
    const wiped = moves.some(
      (move) =>
        move.on === item.id &&
        (move.do === "enter" || move.do === "leave") &&
        (move.how === "wipe" || move.how === "type"),
    );
    html.push(
      `        <div class="${id}-item" id="${el(item)}-w" data-place="item:${item.id}" data-edit="item:${item.id}" data-is="${item.is}"${between ? ` data-dir="${item.w >= 0 ? 1 : -1},${item.h >= 0 ? 1 : -1}"` : ""} style="left: ${left.toFixed(1)}px; top: ${top.toFixed(1)}px; ${sized}" data-layout-allow-overlap data-layout-allow-overflow><div class="${id}-in${wiped ? ` ${id}-clip" style="${CLIP_STEPS}: ${Math.max(2, chars)}` : ""}" id="${el(item)}">${inner}</div></div>`,
    );
    // Set at once, not on the timeline: a paused timeline at second 0 does not apply a set placed at 0.
    if (item.turn) timeline.push(`    gsap.set("${wrapper}", { rotation: ${item.turn} });`);

    const own = moves.filter((move) => move.on === item.id);
    for (const move of own) {
      const when = clock.when(move);
      // Where the two items of a swap are when it starts.
      const until = { at: when, index: moves.indexOf(move) };
      const at = (each: CanvasItem) => movedAt(each, moves, clock.when, until);
      if (move.do === "pop") timeline.push(pop(target, when, cue));
      if (move.do === "swap") {
        const next = scene.items.find((each) => each.id === move.with);
        if (!next) continue;
        cue(when + 0.05, "tick");
        const how = move.how ?? "dissolve";
        if (how === "shift" && (item.is === "text" || item.is === "code") && next.is === item.is) {
          const { length, ease } = pacedBoth(move, 0.7, "power2.inOut");
          // The painter reads the layout; the moves of each wrapper are given to it as they stand.
          const stance = (each: CanvasItem) => {
            const moved = at(each);
            const [box, own0] = [boxOf(moved.item), boxOf(each)];
            return {
              wrap: `#${el(each)}-w`,
              x: Math.round((box.left - own0.left) * 10) / 10,
              y: Math.round((box.top - own0.top) * 10) / 10,
              scale: moved.scale,
              turn: moved.item.turn ?? 0,
            };
          };
          const plan = shiftPlan(
            unitsOf(item),
            unitsOf(next),
            (n) => `#${unitOf(item)(n)}`,
            (n) => `#${unitOf(next)(n)}`,
            item.is === "text",
            [stance(item), stance(next)],
          );
          timeline.push(...shiftTweens(plan, target, `#${el(next)}`, when, length, ease));
        } else if (how === "morph" && drawn && DRAWN.has(next.is))
          timeline.push(...shapeMorph(at(item), at(next), when, move));
        else
          timeline.push(
            ...swap(
              how,
              { target: `#${el(item)}`, pose: poseOf(at(item)) },
              { target: `#${el(next)}`, pose: poseOf(at(next)) },
              when,
              move,
            ),
          );
      }
      if (move.do === "leave" && move.how === "draw" && drawn) {
        // The pen takes back what it drew, and the words inside go first.
        const length = move.for ?? 0.45;
        if (item.text)
          timeline.push(
            `    tl.to("${target} .${id}-label", { opacity: 0, duration: 0.2, ease: "power2.in" }, ${t(when)});`,
          );
        if (item.fill === "solid")
          timeline.push(
            `    tl.to("${target} .${id}-solid", { opacity: 0, duration: 0.2, ease: "power2.in" }, ${t(when)});`,
          );
        timeline.push(
          `    tl.to("${target} path:not(.${id}-solid)", { strokeDashoffset: ${HIDDEN}, ${penPace(length, paths.length, item.dash === true, true)}, autoRound: false }, ${t(when)});`,
          `    tl.set("${target}", { opacity: 0 }, ${t(when + length)});`,
        );
      }
      if (move.do !== "enter") continue;
      const how = move.how ?? (drawn ? "draw" : "rise");
      if (how === "draw" && drawn) {
        cue(when + 0.05, "tick");
        // GSAP rounds pixels to whole numbers while it tweens, and a path one long knows only 0
        // and 1: without `autoRound: false` a shape pops in halfway instead of being drawn.
        // The strokes, or the dashes, come one after another along the line.
        if (item.fill === "solid")
          timeline.push(
            `    tl.fromTo("${target} .${id}-solid", { opacity: 0 }, { opacity: 1, duration: ${t(move.for ?? 0.6)}, ease: "power1.in" }, ${t(when)});`,
          );
        timeline.push(
          `    tl.fromTo("${target} path:not(.${id}-solid)", { strokeDashoffset: ${HIDDEN} }, { strokeDashoffset: 0, ${penPace(move.for ?? 0.6, paths.length, item.dash === true)}, autoRound: false }, ${t(when)});`,
        );
        if (item.text)
          timeline.push(
            `    tl.fromTo("${target} .${id}-label", { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, ${t(when + 0.3)});`,
          );
      } else {
        if (how === "type") cue(when + 0.12, "key");
        timeline.push(
          `    ${entrance(how === "draw" ? "rise" : how, target, when, chars, move, true)}`,
        );
      }
    }
    timeline.push(...movedTweens(item, own, chars, paths.length > 0));
    if (item.float) timeline.push(...floatTweens(`#${el(item)}-f`, item, plan.duration, unit));
  }

  if (shifts.length) timeline.unshift(SHIFT_PAINTER);
  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    #${id}-board { position: relative; flex: none; width: ${board.width}px; height: ${board.height}px; }
    .${id}-item { position: absolute; }
    .${id}-in { position: relative; width: 100%; height: 100%; }
    .${id}-clip { ${clipStyle(Math.ceil(CLIP_MARGIN * unit))} }
    .${id}-item svg { display: block; overflow: visible; }
    .${id}-item img { display: block; width: 100%; height: 100%; object-fit: contain; }
    .${id}-look { position: relative; width: 100%; height: 100%; }
    .${id}-fx { position: relative; width: 100%; height: 100%; }
    .${id}-item img.${id}-mask { object-fit: cover; }
    .${id}-pen { fill: none; stroke: currentColor; stroke-width: var(--pen, ${STROKE.usual}); stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 2; }
    .${id}-fill { fill: none; stroke: currentColor; stroke-opacity: 0.28; stroke-width: 3.2; stroke-linecap: round; stroke-dasharray: 1 2; }
    .${id}-solid { fill: currentColor; stroke: none; }
    .${id}-label { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; white-space: pre; font-family: ${theme.handFont}; line-height: ${HAND_LINE}; color: ${theme.ink}; }
    .${id}-words { white-space: pre; font-family: ${theme.handFont}; line-height: ${HAND_LINE}; }
    .${id}-u { display: inline-block; transform-origin: 0 0; }
    .${id}-code { display: flex; flex-direction: column; align-items: flex-start; font-family: ${theme.codeFont}; line-height: ${CODE_LINE}; }
    .${id}-code .ln { white-space: pre; transform-origin: 0 0; }
    .${id}-morph { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; opacity: 0; }
    .${id}-morph path { fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
      <div id="${id}-board" data-board>
${[...html, ...layers].join("\n")}
      </div>
    </div>`,
    timeline.join("\n"),
  );
}

/**
 * The bob of a floating item: up and down by a few pixels for as long as the scene lasts, one
 * sine wave from its place at the first frame. It is written on the timeline, a quarter of a bob
 * up and then halves that turn around, so every frame follows from the second it is at.
 */
function floatTweens(target: string, item: CanvasItem, duration: number, unit: number): string[] {
  const lift = Math.round(FLOAT.lift * unit * 10) / 10;
  const period = FLOAT.period + (seedOf(item.id) % 7) * 0.12;
  const quarter = period / 4;
  const half = period / 2;
  const halves = Math.floor((duration - quarter) / half);
  if (halves < 1)
    return [
      `    tl.fromTo("${target}", { y: 0 }, { y: ${-lift}, duration: ${t(Math.max(0.1, duration))}, ease: "sine.inOut" }, 0);`,
    ];
  return [
    `    tl.fromTo("${target}", { y: 0 }, { y: ${-lift}, duration: ${t(quarter)}, ease: "sine.out" }, 0);`,
    `    tl.fromTo("${target}", { y: ${-lift} }, { y: ${lift}, duration: ${t(half)}, ease: "sine.inOut", repeat: ${halves - 1}, yoyo: true, immediateRender: false }, ${t(quarter)});`,
  ];
}

/** A path of the pen with each of its points moved, every number kept where it was. */
function mapPoints(d: string, move: (x: number, y: number) => readonly [number, number]): string {
  const n = (value: number) => Math.round(value * 10) / 10;
  return d.replace(/([MLCQ])([^MLCQ]*)/g, (_, command: string, args: string) => {
    const v = args
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const pairs: string[] = [];
    for (let i = 0; i + 1 < v.length; i += 2) {
      const [x, y] = move(v[i]!, v[i + 1]!);
      pairs.push(`${n(x)} ${n(y)}`);
    }
    return command + pairs.join(" ");
  });
}
