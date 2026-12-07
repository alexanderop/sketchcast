// The editor's two themes, read from the tokens in style.css: text stays readable on every
// surface, light is light, and the picture's colours are the same in both.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { theme } from "@sketchcast/core/theme";
import { describe, expect, it } from "vite-plus/test";

const css = readFileSync(join(import.meta.dirname, "style.css"), "utf8");

// The `--name: #hex;` tokens of the block that starts with `selector {`.
const tokensOf = (selector: string): Record<string, string> => {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(([, name, value]) => [
      name,
      value,
    ]),
  );
};

const always = tokensOf(":root");
const darkOnly = tokensOf(':root,\n[data-theme="dark"]');
const lightOnly = tokensOf('[data-theme="light"]');
const themes = {
  dark: { ...always, ...darkOnly },
  light: { ...always, ...darkOnly, ...lightOnly },
};

// WCAG relative luminance and contrast ratio.
const luminance = (hex: string) => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const c = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};

const surfaces = ["ground", "deep", "panel", "base", "bar", "surface", "field", "raised"];
const readable: ReadonlyArray<readonly [string, string]> = [
  ...surfaces.map((surface) => ["ink", surface] as const),
  ...["base", "bar", "surface", "field", "panel"].map((surface) => ["dim", surface] as const),
  ["soft", "surface"],
  ["soft", "field"],
  ["accent", "surface"],
  ["accent", "base"],
  ["bad-ink", "bad-bg"],
  ["warn-ink", "warn-bg"],
  ...["accent", "good", "warn", "rec"].map((fill) => ["on-accent", fill] as const),
];

describe.each(Object.entries(themes))("the %s theme", (name, tokens) => {
  it.each(readable)("%s is readable on %s", (text, ground) => {
    expect(contrast(tokens[text]!, tokens[ground]!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(surfaces)("%s is a surface of the theme", (surface) => {
    const lum = luminance(tokens[surface]!);
    if (name === "light") expect(lum).toBeGreaterThan(0.6);
    else expect(lum).toBeLessThan(0.05);
  });
});

// Paper is the same in both themes, so a tile painted with it must name its own text colour, and
// that colour must be readable on paper in both themes. Inherited text would flip with the theme.
describe("text on paper", () => {
  const transitions = readFileSync(join(import.meta.dirname, "Transitions.css"), "utf8");
  const rules = [...transitions.matchAll(/\{([^{}]*background:\s*var\(--paper\)[^{}]*)\}/g)];

  it("names its own colour", () => {
    expect(rules.length).toBeGreaterThan(0);
    for (const [, body] of rules) expect(body).toMatch(/(?:^|[;\s])color:\s*var\(--[\w-]+\)/);
  });

  it.each(Object.entries(themes))("is readable in the %s theme", (_, tokens) => {
    for (const [, body] of rules) {
      const ink = /(?:^|[;\s])color:\s*var\(--([\w-]+)\)/.exec(body!)?.[1] ?? "";
      expect(contrast(tokens[ink]!, tokens.paper!)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("the picture", () => {
  it("keeps its colours in the light theme", () => {
    const picture = new Set(["picture", "scrim", "black", "on-picture", "on-hue", "paper"]);
    const changed = Object.keys(lightOnly).filter(
      (name) => picture.has(name) || name.startsWith("k-") || name.startsWith("hue-"),
    );
    expect(changed).toEqual([]);
    expect(css).not.toMatch(/\[data-theme="light"\][^}]*--(?:trans|hue-wheel)\s*:/);
  });

  it("has the ground of the rendered video", () => {
    expect(always.picture).toBe(theme.ground);
  });
});
