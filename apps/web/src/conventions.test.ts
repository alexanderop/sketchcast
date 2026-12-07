// The editor's house rules that a file listing can check.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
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

// The theme lives in style.css, so a component names its colours there and never spells one out:
// a colour spelled out would stay the same when the editor turns light.
it("a component's colours come from the theme in style.css", () => {
  const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i;
  const spelled = all
    .filter((file) => file.endsWith(".css") && basename(file) !== "style.css")
    .filter((file) => !file.includes(`${join(SRC, "finish")}/`))
    .flatMap((file) => {
      const lines = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "))
        .split("\n");
      return lines.flatMap((line, at) =>
        colour.test(line) ? [`${file.slice(SRC.length + 1)}:${at + 1}`] : [],
      );
    });
  expect(spelled).toEqual([]);
});
