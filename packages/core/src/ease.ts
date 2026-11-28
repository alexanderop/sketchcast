// The feel of a transition: each name of the script as one GSAP ease, and the curve the editor
// draws for it. Every place that lists or plays an ease asks here.
import { EASES, type Ease } from "@sketchcast/contracts/video";

export { EASES, type Ease };

/** What the transition does: something comes in, goes out, or goes somewhere else. */
export type EaseUse = "enter" | "leave" | "move";

const power = (n: number) => ({
  in: (t: number) => t ** n,
  out: (t: number) => 1 - (1 - t) ** n,
  inOut: (t: number) => (t < 0.5 ? (2 * t) ** n / 2 : 1 - (2 * (1 - t)) ** n / 2),
});
const [cubic, quint] = [power(3), power(5)];
const BACK = 1.7;
const bounceOut = (t: number) => {
  const [k, d] = [7.5625, 2.75];
  if (t < 1 / d) return k * t * t;
  if (t < 2 / d) return k * (t - 1.5 / d) ** 2 + 0.75;
  if (t < 2.5 / d) return k * (t - 2.25 / d) ** 2 + 0.9375;
  return k * (t - 2.625 / d) ** 2 + 0.984375;
};
// An amplitude of 1 and a period of 0.4, as GSAP's `elastic.out(1, 0.4)`.
const [PERIOD, SHIFT] = [0.4, 0.1];
const elasticOut = (t: number) =>
  t <= 0 || t >= 1 ? t : 2 ** (-10 * t) * Math.sin(((t - SHIFT) * Math.PI * 2) / PERIOD) + 1;

// Each GSAP ease in use, and the share of the way it has gone at each share of the time.
const CURVES: Readonly<Record<string, (t: number) => number>> = {
  none: (t) => t,
  "power2.in": cubic.in,
  "power2.out": cubic.out,
  "power2.inOut": cubic.inOut,
  "power4.in": quint.in,
  "power4.out": quint.out,
  "power4.inOut": quint.inOut,
  "back.in(1.7)": (t) => t * t * ((BACK + 1) * t - BACK),
  "back.out(1.7)": (t) => 1 + (t - 1) ** 2 * ((BACK + 1) * (t - 1) + BACK),
  "bounce.in": (t) => 1 - bounceOut(1 - t),
  "bounce.out": bounceOut,
  "elastic.in(1, 0.4)": (t) => 1 - elasticOut(1 - t),
  "elastic.out(1, 0.4)": elasticOut,
  "expo.in": (t) => (t <= 0 ? 0 : 2 ** (10 * (t - 1))),
  "expo.out": (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
};

/** The GSAP ease of each name, for an entrance, an exit and a move or a swap. */
const GSAP: Readonly<Record<Ease, Readonly<Record<EaseUse, string>>>> = {
  soft: { enter: "power2.out", leave: "power2.in", move: "power2.inOut" },
  sharp: { enter: "power4.out", leave: "power4.in", move: "power4.inOut" },
  even: { enter: "none", leave: "none", move: "none" },
  in: { enter: "power2.in", leave: "power2.in", move: "power2.in" },
  out: { enter: "power2.out", leave: "power2.out", move: "power2.out" },
  inOut: { enter: "power2.inOut", leave: "power2.inOut", move: "power2.inOut" },
  back: { enter: "back.out(1.7)", leave: "back.in(1.7)", move: "back.out(1.7)" },
  bounce: { enter: "bounce.out", leave: "bounce.in", move: "bounce.out" },
  elastic: {
    enter: "elastic.out(1, 0.4)",
    leave: "elastic.in(1, 0.4)",
    move: "elastic.out(1, 0.4)",
  },
  snap: { enter: "expo.out", leave: "expo.in", move: "expo.out" },
};

export const gsapEase = (ease: Ease, use: EaseUse): string => GSAP[ease][use];

/**
 * The curve of an ease as `count + 1` points from (0, 0) to (1, 1): time to the right, the way
 * gone upwards. An overshoot goes above 1, an elastic start below 0.
 */
export const easeCurve = (
  ease: Ease,
  use: EaseUse,
  count = 24,
): ReadonlyArray<readonly [number, number]> => {
  const curve = CURVES[gsapEase(ease, use)] ?? CURVES["none"]!;
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count;
    return [t, curve(t)] as const;
  });
};
