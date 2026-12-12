import { cueDelay, spokenCues } from "../cues.ts";
// What a move does to a block of a blocks scene or an item of a canvas, and when. Both scenes
// speak the same moves, so an entrance, a place and a delay mean the same in either.
import { gsapEase, type EaseUse } from "../ease.ts";
import { intoLength } from "../pace.ts";
import type { Cue } from "../sound.ts";
import type { ScenePlan } from "../timeline.ts";
import type { Move } from "../types.ts";
import { t } from "./shared.ts";

export interface StepMove extends Move {
  /** The sentence the move belongs to. */
  readonly step: number;
}

const LEAD = 0.05;
export const movesOf = (
  steps: ReadonlyArray<{ readonly say: string; readonly moves?: ReadonlyArray<Move> }>,
  plan: ScenePlan,
): StepMove[] =>
  steps.flatMap((step, index) => {
    const beat = plan.beats[index]!;
    const cues = spokenCues(step, beat);
    return (step.moves ?? []).map((move) => {
      if (move.cue === undefined) return { ...move, step: index };
      const after = (index === 0 ? beat.at : LEAD) + cueDelay(cues, move.cue) + (move.after ?? 0);
      return { ...move, step: index, after };
    });
  });

export interface Clock {
  /** When a step starts. The first is on screen from the first frame. */
  at: (step: number) => number;
  /** When a move happens: `after` seconds into its sentence, or `usual` when it names none. */
  when: (move: StepMove, usual?: number) => number;
}

export function clockOf(plan: ScenePlan, lead = LEAD): Clock {
  const at = (step: number) => (step === 0 ? 0 : plan.beats[step]!.at - lead);
  return {
    at,
    when: (move, usual = 0) => {
      if (move.after === undefined) return at(move.step) + usual;
      // A delay never carries a move out of its own sentence.
      const next = plan.beats[move.step + 1];
      const end = (next ? next.at : plan.duration) - 0.4;
      return Math.max(at(move.step), Math.min(at(move.step) + Math.max(0, move.after), end));
    },
  };
}

type Paced = Pick<Move, "for" | "ease">;

/** The length and the ease of a transition: its own, unless the move names another. */
const pace = (move: Paced | undefined, duration: number, ease: string, use: EaseUse = "enter") =>
  `duration: ${t(move?.for ?? duration)}, ease: "${move?.ease ? gsapEase(move.ease, use) : ease}"`;

/** The length in seconds and the GSAP ease of a transition that eases in and out. */
export const pacedBoth = (move: Paced | undefined, duration: number, ease: string) => ({
  length: move?.for ?? duration,
  ease: move?.ease ? gsapEase(move.ease, "move") : ease,
});

// What a wipe or a typing shows of a target whose clip is its own, with a margin wide enough for
// a shadow, a bob or a line past its box. A wipe moves an edge across box and margin: how far the
// right edge has come, and the left edge gone. A typing shows whole letters of its width, one of
// `--clip-n` at a time, and the margin once it is all written.
const CLIP_TO = "--clip-to";
const CLIP_FROM = "--clip-from";
const CLIP_TYPE = "--clip-type";
export const CLIP_STEPS = "--clip-n";

/** The clip of a target that keeps its own, `margin` pixels around its box when it is whole. */
export const clipStyle = (margin: number) => {
  const m = `${margin}px`;
  const span = `(100% + ${2 * margin}px)`;
  const [to, from, typed, n] = [
    `var(${CLIP_TO}, 1)`,
    `var(${CLIP_FROM}, 0)`,
    `var(${CLIP_TYPE}, 1)`,
    `var(${CLIP_STEPS}, 1)`,
  ];
  const right = `max((1 - ${to}) * ${span} - ${m}, (1 - ${typed}) * 100% - max(0, ${typed} * ${n} - ${n} + 1) * ${m})`;
  const left = `max(${from} * ${span} - ${m}, -1 * min(1, ${typed} * ${n}) * ${m})`;
  return `clip-path: inset(-${m} ${right} -${m} ${left});`;
};

/** The tween of an entrance on `target`, at `when`. `chars` is how much a typed text holds. */
export function entrance(
  how: string,
  target: string,
  when: number,
  chars = 12,
  move?: Paced,
  /** The target's clip is its own, with a margin: see `clipStyle`. */
  clipped = false,
): string {
  const at = t(when);
  if (clipped && how === "wipe")
    return `tl.fromTo("${target}", { "${CLIP_TO}": 0 }, { "${CLIP_TO}": 1, ${pace(move, 0.5, "power2.inOut", "move")} }, ${at});`;
  if (clipped && how === "type") {
    const count = Math.max(2, chars);
    return `tl.fromTo("${target}", { "${CLIP_TYPE}": 0 }, { "${CLIP_TYPE}": 1, duration: ${t(move?.for ?? Math.min(1.2, count * 0.035))}, ease: "steps(${count})" }, ${at});`;
  }
  if (how === "fade")
    return `tl.fromTo("${target}", { opacity: 0 }, { opacity: 1, ${pace(move, 0.4, "power2.out")} }, ${at});`;
  if (how === "slide")
    return `tl.fromTo("${target}", { opacity: 0, x: -90 }, { opacity: 1, x: 0, ${pace(move, 0.45, "power3.out")} }, ${at});`;
  if (how === "zoom")
    return `tl.fromTo("${target}", { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, ${pace(move, 0.4, "back.out(1.6)")} }, ${at});`;
  if (how === "wipe")
    return `tl.fromTo("${target}", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", ${pace(move, 0.5, "power2.inOut", "move")} }, ${at});`;
  if (how === "dissolve")
    return `tl.fromTo("${target}", { opacity: 0, filter: "blur(18px)" }, { opacity: 1, filter: "blur(0px)", ${pace(move, 0.5, "power2.out")} }, ${at});`;
  if (how === "type") {
    const count = Math.max(2, chars);
    // Typing keeps its steps whatever the ease: a text is written letter by letter.
    return `tl.fromTo("${target}", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: ${t(move?.for ?? Math.min(1.2, count * 0.035))}, ease: "steps(${count})" }, ${at});`;
  }
  return `tl.fromTo("${target}", { opacity: 0, y: 30 }, { opacity: 1, y: 0, ${pace(move, 0.4, "power3.out")} }, ${at});`;
}

/** The tween that takes `target` away at `when`: the entrance of the same name, backwards. */
export function exit(
  how: string,
  target: string,
  when: number,
  chars = 12,
  move?: Paced,
  clipped = false,
): string {
  const at = t(when);
  // An entrance of the same kind tweens the same edge, so the way out leaves it as it finds it
  // until it starts.
  if (clipped && how === "wipe")
    return `tl.fromTo("${target}", { "${CLIP_FROM}": 0 }, { "${CLIP_FROM}": 1, ${pace(move, 0.45, "power2.inOut", "move")}, immediateRender: false }, ${at});`;
  if (clipped && how === "type") {
    const count = Math.max(2, chars);
    return `tl.fromTo("${target}", { "${CLIP_TYPE}": 1 }, { "${CLIP_TYPE}": 0, duration: ${t(move?.for ?? Math.min(0.8, count * 0.02))}, ease: "steps(${count})", immediateRender: false }, ${at});`;
  }
  if (how === "fade")
    return `tl.to("${target}", { opacity: 0, ${pace(move, 0.3, "power2.in", "leave")} }, ${at});`;
  if (how === "slide")
    return `tl.to("${target}", { opacity: 0, x: 90, ${pace(move, 0.35, "power3.in", "leave")} }, ${at});`;
  if (how === "zoom")
    return `tl.to("${target}", { opacity: 0, scale: 0.6, ${pace(move, 0.3, "back.in(1.6)", "leave")} }, ${at});`;
  if (how === "wipe")
    return `tl.fromTo("${target}", { clipPath: "inset(0 0 0 0%)" }, { clipPath: "inset(0 0 0 100%)", ${pace(move, 0.45, "power2.inOut", "move")} }, ${at});`;
  if (how === "dissolve")
    return `tl.to("${target}", { opacity: 0, filter: "blur(18px)", ${pace(move, 0.45, "power2.in", "leave")} }, ${at});`;
  if (how === "type") {
    const count = Math.max(2, chars);
    return `tl.fromTo("${target}", { clipPath: "inset(0 0% 0 0)" }, { clipPath: "inset(0 100% 0 0)", duration: ${t(move?.for ?? Math.min(0.8, count * 0.02))}, ease: "steps(${count})" }, ${at});`;
  }
  return `tl.to("${target}", { opacity: 0, y: -20, ${pace(move, 0.3, "power2.in", "leave")} }, ${at});`;
}

/** How long a move takes and its GSAP ease, once it is hurried to make way for the next one. */
export interface MovePace {
  readonly length: number;
  readonly ease: string;
}

/** The moves every block and item understands apart from its entrance: dim, bright, leave, move. */
export function plainMoves(
  moves: ReadonlyArray<StepMove>,
  target: string,
  wrapper: string,
  clock: Clock,
  /** A place as the pixels and degrees the wrapper is moved by. */
  placed: (place: NonNullable<Move["place"]>, move: StepMove) => Record<string, number>,
  chars = 12,
  /** What else a move changes beyond the wrapper, such as the size or the colour of an item. */
  reshaped?: (move: StepMove, at: number, pace: MovePace) => string[],
  /** The target keeps its own clip, with a margin: see `clipStyle`. */
  clipped = false,
): string[] {
  const lines: string[] = [];
  // A thing may go to several places in one sentence. The later move takes over: one still on
  // its way when the next starts is hurried to arrive just then, so the next always starts from
  // where it ended and the picture at a second never depends on the seconds shown before it.
  // A swap is a stop too: the thing it takes away has arrived where it goes when the swap starts.
  const goes = moves
    .map((move, index) => ({ move, index, at: clock.when(move) }))
    .filter(
      ({ move }) =>
        (move.do === "move" && Object.keys(move.place ?? {}).length) || move.do === "swap",
    )
    .toSorted((a, b) => a.at - b.at || a.index - b.index);
  const hurried = (move: StepMove, at: number): StepMove => {
    const next = goes[goes.findIndex((each) => each.move === move) + 1];
    const length = move.for ?? 0.6;
    return next && next.at - at < length ? { ...move, for: Math.max(0, next.at - at) } : move;
  };
  for (const move of moves) {
    const at = clock.when(move);
    const when = t(at);
    if (move.do === "dim")
      lines.push(
        `    tl.to("${target}", { opacity: 0.25, duration: 0.3, ease: "power2.out" }, ${when});`,
      );
    if (move.do === "bright")
      lines.push(
        `    tl.to("${target}", { opacity: 1, duration: 0.3, ease: "power2.out" }, ${when});`,
      );
    // A shape that is drawn away is the canvas's own business.
    if (move.do === "leave" && move.how !== "draw")
      lines.push(`    ${exit(move.how ?? "rise", target, at, chars, move, clipped)}`);
    if (move.do === "move" && move.place) {
      const quick = hurried(move, at);
      const to = Object.entries(placed(move.place, move))
        .map(([key, value]) => `${key}: ${Math.round(value * 100) / 100}`)
        .join(", ");
      if (to)
        lines.push(
          `    tl.to("${wrapper}", { ${to}, ${pace(quick, 0.6, "power2.inOut", "move")} }, ${when});`,
        );
      if (reshaped) lines.push(...reshaped(move, at, pacedBoth(quick, 0.6, "power2.inOut")));
    }
  }
  return lines;
}

/** A place on the picture in pixels. `width` is missing where only the words decide it. */
export interface Box {
  left: number;
  top: number;
  width?: number;
  height: number;
}

/**
 * Where a thing stands as seen: its box before any transform, and the scale and the turn its
 * wrapper gives it around the middle of that box. `words` is a text or code, whose width only
 * its letters decide: it keeps its shape and only grows or shrinks.
 */
export interface Pose {
  readonly box: Required<Box>;
  readonly scale: number;
  readonly turn: number;
  readonly words?: boolean;
}

/** A point turned by `degrees` around the origin. */
const turnedBy = ([x, y]: readonly [number, number], degrees: number): [number, number] => {
  const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  return [x * cos - y * sin, x * sin + y * cos];
};

/**
 * The transform, about its top left corner, that lays a thing standing at `from` over the place
 * where `to` is seen, stretched to its size: what a morph tweens from or to.
 */
export function onto(
  from: Pose,
  to: Pose,
): { x: number; y: number; rotation: number; scaleX: number; scaleY: number } {
  const [p, q] = [from.box, to.box];
  const tall = q.height / p.height;
  const wide = from.words || to.words ? tall : q.width / p.width;
  const middle = (box: Required<Box>): [number, number] => [
    box.left + box.width / 2,
    box.top + box.height / 2,
  ];
  const [[px, py], [qx, qy]] = [middle(p), middle(q)];
  // The top left corner of `to` as seen, then taken back into the space `from` is drawn in.
  const [cx, cy] = turnedBy([(q.left - qx) * to.scale, (q.top - qy) * to.scale], to.turn);
  const [bx, by] = turnedBy([qx + cx - px, qy + cy - py], -from.turn);
  const k = to.scale / from.scale;
  return {
    x: bx / from.scale + px - p.left,
    y: by / from.scale + py - p.top,
    rotation: to.turn - from.turn,
    scaleX: k * wide,
    scaleY: k * tall,
  };
}

/**
 * One thing gives way to another in a single transition: `from` goes while `to` comes.
 * A morph starts the new one where the old one is seen, as large and as turned as it is then.
 */
export function swap(
  how: string,
  from: { target: string; pose: Pose },
  to: { target: string; pose: Pose },
  when: number,
  move?: Paced,
): string[] {
  const at = t(when);
  if (how === "push") {
    const paced = pace(move, 0.55, "power3.inOut", "move");
    return [
      `    tl.to("${from.target}", { opacity: 0, x: -160, ${paced} }, ${at});`,
      `    tl.fromTo("${to.target}", { opacity: 0, x: 160 }, { opacity: 1, x: 0, ${paced} }, ${at});`,
    ];
  }
  if (how === "morph") {
    const paced = pace(move, 0.6, "power2.inOut", "move");
    const n = (value: number) => Math.round(value * 1000) / 1000;
    const look = (each: ReturnType<typeof onto>) =>
      `x: ${n(each.x)}, y: ${n(each.y)}, ${each.rotation ? `rotation: ${n(each.rotation)}, ` : ""}scaleX: ${n(each.scaleX)}, scaleY: ${n(each.scaleY)}, transformOrigin: "0 0"`;
    const [away, back] = [onto(from.pose, to.pose), onto(to.pose, from.pose)];
    const rest = `x: 0, y: 0, ${back.rotation ? "rotation: 0, " : ""}scaleX: 1, scaleY: 1, transformOrigin: "0 0"`;
    return [
      `    tl.to("${from.target}", { opacity: 0, ${look(away)}, ${paced} }, ${at});`,
      `    tl.fromTo("${to.target}", { opacity: 0, ${look(back)} }, { opacity: 1, ${rest}, ${paced} }, ${at});`,
    ];
  }
  const paced = pace(move, 0.55, "power2.inOut", "move");
  return [
    `    tl.to("${from.target}", { opacity: 0, filter: "blur(18px)", ${paced} }, ${at});`,
    `    tl.fromTo("${to.target}", { opacity: 0, filter: "blur(18px)" }, { opacity: 1, filter: "blur(0px)", ${paced} }, ${at});`,
  ];
}

const SCENE_OUT = 0.24;

/**
 * Adds the transition between two scenes to a scene file: how it takes over from the one before
 * (`into`) and how it gives way to the next (`out`). Both act on the stage, so the flat ground
 * stays put and the two halves read as one transition.
 */
export function withTransition(
  file: string,
  id: string,
  duration: number,
  into: string | undefined,
  out: string | undefined,
): string {
  const stage = `#${id}-stage`;
  const lines: string[] = [];
  if (into === "fade")
    lines.push(
      `tl.fromTo("${stage}", { opacity: 0 }, { opacity: 1, duration: ${intoLength(into)}, ease: "power2.out" }, 0);`,
    );
  if (into === "push")
    lines.push(
      `tl.fromTo("${stage}", { opacity: 0, x: 220 }, { opacity: 1, x: 0, duration: ${intoLength(into)}, ease: "power3.out" }, 0);`,
    );
  if (into === "rise")
    lines.push(
      `tl.fromTo("${stage}", { opacity: 0, y: 90 }, { opacity: 1, y: 0, duration: ${intoLength(into)}, ease: "power3.out" }, 0);`,
    );
  // The edge starts fast: the scene before has already gone, and a slow start would leave the
  // empty ground on screen for several frames before the edge reaches anything to show.
  if (into === "wipe")
    lines.push(
      `tl.fromTo("${stage}", { clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)", duration: ${intoLength(into)}, ease: "power2.out" }, 0);`,
    );
  if (into === "dissolve")
    lines.push(
      `tl.fromTo("${stage}", { opacity: 0, filter: "blur(24px)" }, { opacity: 1, filter: "blur(0px)", duration: ${intoLength(into)}, ease: "power2.out" }, 0);`,
    );
  // The scene before has already grown and gone: this one arrives large and settles, so the two
  // read as one zoom through the cut.
  if (into === "zoom")
    lines.push(
      `tl.fromTo("${stage}", { opacity: 0, scale: 1.55, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, transformOrigin: "50% 50%", duration: ${intoLength(into)}, ease: "power2.out" }, 0);`,
    );
  const end = t(Math.max(0, duration - SCENE_OUT));
  if (out === "fade" || out === "wipe")
    lines.push(
      `tl.to("${stage}", { opacity: 0, duration: ${SCENE_OUT}, ease: "power2.in" }, ${end});`,
    );
  if (out === "push")
    lines.push(
      `tl.to("${stage}", { opacity: 0, x: -220, duration: ${SCENE_OUT}, ease: "power3.in" }, ${end});`,
    );
  if (out === "rise")
    lines.push(
      `tl.to("${stage}", { opacity: 0, y: -90, duration: ${SCENE_OUT}, ease: "power3.in" }, ${end});`,
    );
  if (out === "dissolve")
    lines.push(
      `tl.to("${stage}", { opacity: 0, filter: "blur(24px)", duration: ${SCENE_OUT}, ease: "power2.in" }, ${end});`,
    );
  if (out === "zoom")
    lines.push(
      `tl.to("${stage}", { opacity: 0, scale: 1.55, transformOrigin: "50% 50%", duration: ${SCENE_OUT}, ease: "power2.in" }, ${end});`,
    );
  if (!lines.length) return file;
  const register = `    window.__timelines["${id}"] = tl;`;
  return file.replace(register, `${lines.map((line) => `    ${line}`).join("\n")}\n${register}`);
}

/** A pop: the way in with a sound. */
export function pop(target: string, when: number, cue: Cue): string {
  cue(when + 0.15, "pop");
  return `    tl.fromTo("${target}", { opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.38, ease: "back.out(2.4)" }, ${t(when)});`;
}
