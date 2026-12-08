import { isKey, KEYMAP } from "./keys.logic.ts";

// How far a panel may grow or shrink, in pixels, and where it starts.
export interface Limits {
  readonly min: number;
  readonly max: number;
  readonly initial: number;
}

// The editor's layout. The side columns are thought of in pixels whatever the window: the
// monitor between them takes the rest and never gets narrower than its transport.
export const SCENE_LIST: Limits = { min: 300, max: 520, initial: 340 };
export const INSPECTOR: Limits = { min: 340, max: 600, initial: 380 };
// The timeline holds a row of item bars for a canvas or a blocks scene: a bar per thing.
export const TIMELINE: Limits = { min: 212, max: 520, initial: 300 };
export const MONITOR_MIN = 440;

export const clampSize = (limits: Limits, size: number) =>
  Math.round(Math.min(limits.max, Math.max(limits.min, size)));

// A stored size, or the panel's own when nothing usable is stored.
export function readSize(stored: string | null, limits: Limits) {
  const size = Number(stored);
  return stored && Number.isFinite(size) ? clampSize(limits, size) : limits.initial;
}

// `grows` is the screen direction that makes the panel larger: +1 right or down, -1 left or up.
export const dragSize = (limits: Limits, start: number, travelled: number, grows: 1 | -1) =>
  clampSize(limits, start + travelled * grows);

const STEP = 16;
const BIG_STEP = 64;

// The size after a key on the handle, or undefined for a key the handle does not use.
export function keySize(
  limits: Limits,
  size: number,
  key: string,
  orientation: "vertical" | "horizontal",
  grows: 1 | -1,
  shift = false,
): number | undefined {
  const pressed = { key, shift, ctrl: false, meta: false, alt: false };
  const keys = KEYMAP.resizer;
  if (isKey(keys.min, pressed)) return limits.min;
  if (isKey(keys.max, pressed)) return limits.max;
  const big = isKey(keys.bigStep, pressed);
  if (!big && !isKey(keys.step, pressed)) return undefined;
  const step = big ? BIG_STEP : STEP;
  const forward = orientation === "vertical" ? "ArrowRight" : "ArrowDown";
  const back = orientation === "vertical" ? "ArrowLeft" : "ArrowUp";
  if (key === forward) return clampSize(limits, size + step * grows);
  if (key === back) return clampSize(limits, size - step * grows);
  return undefined;
}
