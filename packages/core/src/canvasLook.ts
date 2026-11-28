// How the items of a canvas look: their colours, their fonts and how large their words are. The
// renderer draws them so and the editor shows them so, and both read it from here.
import type { CanvasColor, CanvasFont, CanvasPaletteColor } from "@sketchcast/contracts/video";
import { theme } from "./theme.ts";

/** The colour each name of the palette stands for. */
export const CANVAS_COLORS: Readonly<Record<CanvasPaletteColor, string>> = {
  ink: theme.ink,
  accent: theme.accent,
  quiet: theme.quiet,
  good: theme.good,
  bad: theme.bad,
  blue: theme.tones[0]!,
  yellow: theme.tones[3]!,
};

/** A colour of its own, outside the palette, written as `#rrggbb`. */
export const isHexColor = (value: unknown): value is `#${string}` =>
  typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);

/** The CSS colour of an item's colour: a name of the palette, or its own hex. */
export const colorValue = (color: CanvasColor | undefined): string =>
  color === undefined
    ? CANVAS_COLORS.ink
    : color.startsWith("#")
      ? color
      : (CANVAS_COLORS[color as CanvasPaletteColor] ?? CANVAS_COLORS.ink);

/**
 * The fonts a text may be written in, and how wide a letter of each is as a share of its size.
 * Every family is one HyperFrames bundles, so a render needs no download.
 */
export const CANVAS_FONTS: Readonly<Record<CanvasFont, { family: string; width: number }>> = {
  hand: { family: theme.handFont, width: 0.56 },
  sans: { family: '"Inter", system-ui, sans-serif', width: 0.56 },
  mono: { family: theme.codeFont, width: 0.6 },
  serif: { family: '"EB Garamond", Georgia, serif', width: 0.5 },
};

/** The line height of hand-written words, and of code, as a share of the font size. */
export const HAND_LINE = 1.2;
export const CODE_LINE = 1.5;

/**
 * The font size in pixels of a text or code `height` pixels tall, holding `lines` lines: a text
 * is as tall as its `h`, and its size follows.
 */
export const wordsSize = (height: number, lines: number, code: boolean): number =>
  Math.max(8, Math.floor(height / (Math.max(1, lines) * (code ? CODE_LINE : HAND_LINE))));
