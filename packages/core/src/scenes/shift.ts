// Text shift: one text turns into another in place. The words both texts share travel from where
// they stand in the old text to where they stand in the new one, growing or shrinking on the way;
// the words only the old text has fade out, the new ones fade in. Code does the same line by line.
import { esc, t } from "./shared.ts";

/** The words of a text, each with the punctuation that touches it. */
export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/**
 * The words of a text as the same text with every word in a span of its own, so a word can be
 * moved and faded while the spaces and line breaks between them stay as they are.
 */
export const wordsHtml = (text: string, idOf: (n: number) => string, unit: string): string => {
  let n = 0;
  return text
    .split(/(\s+)/)
    .map((part) =>
      part === "" || /^\s+$/.test(part)
        ? esc(part)
        : `<span class="${unit}" id="${idOf(n++)}">${esc(part)}</span>`,
    )
    .join("");
};

/** The longest run of pairs, in order, of the units `same` calls one and the same. */
function common<T>(
  a: ReadonlyArray<T>,
  b: ReadonlyArray<T>,
  same: (x: T, y: T) => boolean,
): [number, number][] {
  const best = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i]![j] = same(a[i]!, b[j]!)
        ? best[i + 1]![j + 1]! + 1
        : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (same(a[i]!, b[j]!)) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const bare = (word: string) => word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

/** Two words that read as one word in another form: "take" and "takes", "Draft," and "draft". */
const akin = (a: string, b: string) => {
  const [x, y] = [bare(a), bare(b)];
  if (!x || !y) return false;
  if (x === y) return true;
  let prefix = 0;
  while (prefix < Math.min(x.length, y.length) && x[prefix] === y[prefix]) prefix++;
  return prefix >= 3 && prefix >= 0.6 * Math.min(x.length, y.length);
};

/**
 * Which unit of the old text becomes which unit of the new one. Units that are the same are
 * matched first; between two such matches, units that are one word in another form are matched
 * too, so "one take" shifts into "ten takes" with "take" travelling. `loose: false` matches only
 * the same units, as lines of code are.
 */
export function matchUnits(
  from: ReadonlyArray<string>,
  to: ReadonlyArray<string>,
  loose = true,
): [number, number][] {
  const exact = common(from, to, (a, b) => a === b);
  if (!loose) return exact;
  const pairs: [number, number][] = [];
  const bounds: [number, number][] = [[-1, -1], ...exact, [from.length, to.length]];
  for (let k = 0; k + 1 < bounds.length; k++) {
    const [[i0, j0], [i1, j1]] = [bounds[k]!, bounds[k + 1]!];
    const gap = common(from.slice(i0 + 1, i1), to.slice(j0 + 1, j1), akin);
    pairs.push(...gap.map(([i, j]): [number, number] => [i0 + 1 + i, j0 + 1 + j]));
    if (k + 1 < bounds.length - 1) pairs.push(bounds[k + 1]!);
  }
  return pairs;
}

/**
 * Where the wrapper of one side of a shift stands when it starts: moved by `x` and `y` pixels from
 * its place, and scaled and turned around the middle of its box, as the moves before left it.
 */
export interface Stance {
  readonly wrap: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly turn: number;
}

/** What the painter of a shift needs: the pairs that travel, the units that go and come, with when. */
export interface ShiftPlan {
  /** The wrappers of the old and of the new text. Without them, both stand where they are placed. */
  readonly stances?: readonly [from: Stance, to: Stance];
  readonly pairs: ReadonlyArray<readonly [from: string, to: string]>;
  /** A unit of the old text, and the share of the shift at which it starts to fade and how long. */
  readonly gone: ReadonlyArray<readonly [unit: string, from: number, length: number]>;
  readonly come: ReadonlyArray<readonly [unit: string, from: number, length: number]>;
}

/**
 * Who travels, who goes and who comes, as selectors. When nothing is shared, the old words go one
 * after another and the new ones follow the same way.
 */
export function shiftPlan(
  from: ReadonlyArray<string>,
  to: ReadonlyArray<string>,
  fromUnit: (n: number) => string,
  toUnit: (n: number) => string,
  loose = true,
  stances?: readonly [from: Stance, to: Stance],
): ShiftPlan {
  const pairs = matchUnits(from, to, loose);
  const gone = from.map((_, i) => i).filter((i) => !pairs.some(([a]) => a === i));
  const come = to.map((_, j) => j).filter((j) => !pairs.some(([, b]) => b === j));
  const stagger = (units: number[], start: number, spread: number) =>
    units.map(
      (unit, k) => [unit, start + (spread * k) / Math.max(1, units.length - 1), 0.35] as const,
    );
  return {
    ...(stances ? { stances } : {}),
    pairs: pairs.map(([a, b]) => [fromUnit(a), toUnit(b)] as const),
    gone: (pairs.length ? gone.map((unit) => [unit, 0, 0.4] as const) : stagger(gone, 0, 0.3)).map(
      ([unit, start, length]) => [fromUnit(unit), start, length] as const,
    ),
    come: (pairs.length
      ? // A new word comes once the shared ones have most of their way behind them, so one
        // travelling past it never runs into it.
        come.map((unit) => [unit, 0.6, 0.4] as const)
      : stagger(come, 0.45, 0.2)
    ).map(([unit, start, length]) => [toUnit(unit), start, length] as const),
  };
}

/**
 * The painter of every shift: each unit is placed from the shift's progress and the layout, so a
 * frame depends on its second alone. A pair travels as seen, from the old word through the moves
 * of its wrapper to the new one, and each is drawn there inside its own wrapper.
 */
export const SHIFT_PAINTER = `    // Words grown by a zoom report their layout unzoomed, and their own transforms are zoomed.
    const shiftZoom = (el) => el.currentCSSZoom || 1;
    const shiftSpot = (el) => {
      let x = 0, y = 0;
      for (let e = el; e && !e.hasAttribute("data-board"); e = e.offsetParent) { x += e.offsetLeft * shiftZoom(e); y += e.offsetTop * shiftZoom(e); }
      return [x, y];
    };
    const shiftStance = (stance) => {
      const el = stance && document.querySelector(stance.wrap);
      if (!el) return { x: 0, y: 0, scale: 1, turn: 0, cx: 0, cy: 0 };
      const [left, top] = shiftSpot(el);
      return { ...stance, cx: left + el.offsetWidth / 2, cy: top + el.offsetHeight / 2 };
    };
    const shiftTurn = (x, y, turn) => {
      const a = (turn * Math.PI) / 180;
      return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    };
    const shiftSeen = (w, x, y) => {
      const [dx, dy] = shiftTurn((x - w.cx) * w.scale, (y - w.cy) * w.scale, w.turn);
      return [w.x + w.cx + dx, w.y + w.cy + dy];
    };
    const shiftBack = (w, x, y) => {
      const [dx, dy] = shiftTurn((x - w.x - w.cx) / w.scale, (y - w.y - w.cy) / w.scale, -w.turn);
      return [w.cx + dx, w.cy + dy];
    };
    const shiftPaint = (shift, p) => {
      const rest = p <= 0 || p >= 1;
      const part = (from, length) => Math.min(1, Math.max(0, (p - from) / length));
      const put = (el, x, y, scale, opacity, turn = 0) => {
        if (!el) return;
        const z = shiftZoom(el);
        el.style.transform = rest ? "" : "translate(" + x / z + "px, " + y / z + "px) rotate(" + turn + "deg) scale(" + scale + ")";
        el.style.opacity = rest ? "" : String(opacity);
      };
      const [wa, wb] = shift.stances ? shift.stances.map(shiftStance) : [shiftStance(), shiftStance()];
      // A unit of a wrapper laid over a spot as seen, turned and as tall as given there.
      const over = (el, w, spot, turn, tall, opacity) => {
        const [ux, uy] = shiftSpot(el);
        const [lx, ly] = shiftBack(w, spot[0], spot[1]);
        const high = el.offsetHeight * shiftZoom(el);
        put(el, lx - ux, ly - uy, high ? tall / (w.scale * high) : 1, opacity, turn - w.turn);
      };
      for (const [from, to] of shift.pairs) {
        const a = document.querySelector(from), b = document.querySelector(to);
        // A scene that is not shown has no layout to read; it is painted again when it shows.
        if (!a || !b || (!rest && (!a.offsetParent || !b.offsetParent))) continue;
        const sa = shiftSeen(wa, ...shiftSpot(a)), sb = shiftSeen(wb, ...shiftSpot(b));
        const spot = [sa[0] + (sb[0] - sa[0]) * p, sa[1] + (sb[1] - sa[1]) * p];
        const turn = wa.turn + (wb.turn - wa.turn) * p;
        const ha = a.offsetHeight * shiftZoom(a) * wa.scale, hb = b.offsetHeight * shiftZoom(b) * wb.scale;
        const tall = ha + (hb - ha) * p;
        over(a, wa, spot, turn, tall, 1 - part(0.5, 0.2));
        over(b, wb, spot, turn, tall, part(0.3, 0.2));
      }
      for (const [unit, from, length] of shift.gone) {
        const el = document.querySelector(unit), k = part(from, length);
        put(el, 0, -0.2 * (el ? el.offsetHeight * shiftZoom(el) : 0) * k, 1, 1 - k);
      }
      for (const [unit, from, length] of shift.come) {
        const el = document.querySelector(unit), k = part(from, length);
        put(el, 0, 0.2 * (el ? el.offsetHeight * shiftZoom(el) : 0) * (1 - k), 1, k);
      }
    };`;

/**
 * The tweens of one shift from `from` to `to`, the targets of the two items. The two items swap
 * whole only at the ends, where the painter leaves every unit at rest; in between, the painter
 * runs from a modifier, which GSAP calls on every render, also on a seek that keeps its callbacks
 * quiet.
 */
export function shiftTweens(
  plan: ShiftPlan,
  from: string,
  to: string,
  when: number,
  length: number,
  ease: string,
): string[] {
  // The ends are counted from the seconds as the script writes them, so the swap lands on them.
  const end = Number(t(when)) + Number(t(length));
  return [
    `    tl.fromTo("${to}", { opacity: 0 }, { opacity: 1, duration: 0.01, ease: "steps(1)" }, ${t(when)});`,
    `    tl.to("${from}", { opacity: 0, duration: 0.01, ease: "steps(1)" }, ${(end - 0.01).toFixed(3)});`,
    `    { const shift = ${JSON.stringify(plan)}; tl.to({ p: 0 }, { p: 1, duration: ${t(length)}, ease: "${ease}", lazy: false, modifiers: { p: (p) => { shiftPaint(shift, p); return p; } } }, ${t(when)}); }`,
  ];
}
