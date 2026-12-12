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
const GLOBAL_CSS = new Set(["style.css", "NewVideo.css"]);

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

// Specialized controls such as timeline handles and the monitor tools predate the library.
// Retire entries as these are migrated. A new component gets no raw controls.
const specializedButtons: Record<string, number> = {
  "BlocksForm.ts": 24,
  "Camera.ts": 2,
  "Chat.ts": 7,
  "Director.ts": 2,
  "Editor.inspector.ts": 1,
  "Editor.panels.ts": 5,
  "Editor.view.ts": 2,
  "FileDrop.ts": 1,
  "ItemBars.ts": 1,
  "Layers.ts": 2,
  "Library.ts": 3,
  "Media.ts": 1,
  "Monitor.ts": 20,
  "Notices.ts": 2,
  "Outline.ts": 8,
  "SceneForm.fields.ts": 4,
  "SceneForm.sketch.ts": 2,
  "Shortcuts.ts": 2,
  "Steps.ts": 1,
  "Teleprompter.ts": 1,
  "Timeline.ts": 8,
  "Transitions.ts": 1,
  "VideoSettings.ts": 3,
};

it("editor views use ui/Controls for buttons and fields", () => {
  const raw: Record<string, number> = {};
  for (const file of all) {
    const name = relative(SRC, file);
    if (!name.endsWith(".ts") || name.endsWith(".test.ts") || /^(ui|finish)\//.test(name)) continue;
    const source = readFileSync(file, "utf8");
    expect(source, name).not.toMatch(/\bh\s*\.\s*(input|textarea|select)\b/);
    const count = source.match(/\bh\s*\.\s*button\b/g)?.length ?? 0;
    if (count) raw[name] = count;
  }
  expect(raw).toEqual(specializedButtons);
});

it("only the shared theme sets native control and scrollbar colours", () => {
  expect(
    styles
      .filter(({ name }) => name !== "style.css" && !name.startsWith("finish/"))
      .filter(({ css }) => /(?:color-scheme|scrollbar-color)\s*:|::-webkit-scrollbar/.test(css))
      .map(({ name }) => name),
  ).toEqual([]);
});

// These are existing specialized viewports, including horizontal timelines and popovers.
// Ordinary new scrolling panes belong in Layout.ScrollArea.
it("new feature CSS does not implement its own scroll areas", () => {
  const viewports = styles
    .filter(({ name }) => !/^(ui|finish)\//.test(name))
    .flatMap(({ name, css }) =>
      Array.from(css.matchAll(/\boverflow(?:-[xy])?\s*:[^;{}]*\b(?:auto|scroll)\b/g), () => name),
    )
    .sort();
  expect(viewports).toEqual([
    "BlocksForm.css",
    "BlocksForm.css",
    "Chat.css",
    "Editor.css",
    "Editor.css",
    "Editor.css",
    "Editor.css",
    "Editor.css",
    "ItemBars.css",
    "Layers.css",
    "Monitor.css",
    "Monitor.css",
    "Monitor.css",
    "NewVideo.css",
    "Palette.css",
    "SceneForm.css",
    "Shortcuts.css",
    "Teleprompter.css",
    "Teleprompter.css",
    "Timeline.css",
    "Timeline.css",
    "VideoSettings.css",
  ]);
});
