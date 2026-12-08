// The editor's house rules that a file listing can check.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { BLOCK_KINDS } from "@sketchcast/core/blockKinds";
import { expect, it } from "vite-plus/test";

const SRC = import.meta.dirname;
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  );
const all = files(SRC);

// Global on purpose: the page's base styles, and markup drawn into the caller's tree.
const GLOBAL_CSS = new Set(["style.css", "NewVideo.css", "RightMenu.css"]);

// ui/ and finish/ hold shared pieces styled by their own `ui-` classes; a component sits in src/.
it("a component's CSS is scoped to its root and stops at child components", () => {
  const unscoped = readdirSync(SRC)
    .filter((file) => file.endsWith(".css") && !GLOBAL_CSS.has(file))
    .map((file) => join(SRC, file))
    .filter((file) => {
      const name = basename(file, ".css");
      return !readFileSync(file, "utf8").includes(
        `@scope ([data-c="${name}"]) to (:scope [data-c] > *)`,
      );
    });
  expect(unscoped).toEqual([]);
});

it("every X.logic.ts has a unit test beside it", () => {
  const untested = all
    .filter((file) => file.endsWith(".logic.ts"))
    .filter((file) => !all.includes(file.replace(/\.ts$/, ".test.ts")));
  expect(untested).toEqual([]);
});

// A new kind of block fails to compile in BLOCK_KINDS until it is listed, then fails here until
// it has its form.
it("the blocks form has a branch for every kind of block", () => {
  const form = readFileSync(join(SRC, "BlocksForm.ts"), "utf8");
  expect(Object.keys(BLOCK_KINDS).filter((kind) => !form.includes(`case "${kind}":`))).toEqual([]);
});

const styles = all
  .filter((file) => file.endsWith(".css"))
  .map((file) => ({ name: relative(SRC, file), css: readFileSync(file, "utf8") }));
const found = (pattern: RegExp, allowed: ReadonlyArray<string> = []) =>
  styles
    // The finish page is a page of its own, with its own look.
    .filter(({ name }) => !name.startsWith("finish/"))
    .flatMap(({ name, css }) => [...css.matchAll(pattern)].map((match) => `${name}: ${match[0]}`))
    .filter((hit) => !allowed.includes(hit));

// The editor has four sizes of type, the --text- tokens in style.css. Type that scales with its
// box (clamp, vh, em) is display type and sets its own.
it("a fixed font size is one of the four tokens", () => {
  // The initial that stands in for a video with no thumbnail.
  expect(found(/font-size:\s*[\d.]+px/g, ["Library.css: font-size: 64px"])).toEqual([]);
});

// A label is told apart by weight and colour. Capitals stay where they are the content: a key
// cap, the placeholder initial, and a scene card that shows its keyword the way the video does.
it("labels are in sentence case", () => {
  expect(
    found(/text-transform:\s*uppercase/g, [
      "ui/Kbd.css: text-transform: uppercase",
      "Library.css: text-transform: uppercase",
      "SceneCard.css: text-transform: uppercase",
    ]),
  ).toEqual([]);
});

it("a transition names the properties it moves", () => {
  expect(found(/transition(-property)?:\s*all\b/g)).toEqual([]);
});

// The part of a stylesheet after the tokens, which is all of it but in style.css.
const rules = (css: string) => css.slice(css.indexOf("}", Math.max(0, css.indexOf(":root {"))));
const used = (pattern: RegExp) =>
  styles
    .filter(({ name }) => !name.startsWith("finish/"))
    .flatMap(({ name, css }) =>
      [...rules(css).matchAll(pattern)].map((match) => `${name}: ${match[0]}`),
    );

// A tint is `color-mix` of a token, so a new shade is a decision in style.css and not a guess in
// a component.
it("a colour is a token from style.css", () => {
  expect(used(/#[0-9a-fA-F]{3,8}\b|\brgba?\(/g)).toEqual([]);
});

it("a corner is one of the radius tokens", () => {
  expect(used(/border(-[a-z]+)*-radius:[^;]*\dpx/g)).toEqual([]);
});
