import { expect, it } from "vite-plus/test";

import { read, sourceFiles } from "./repo.ts";

const LIMIT = 500;
// Files that were already past the limit. Each number may only go down.
const BASELINE: Record<string, number> = JSON.parse(read("fitness/file-sizes.json"));

const linesOf = (file: string) => read(file).split("\n").length;

it(`no source file grows past ${LIMIT} lines or past its baseline`, () => {
  const grown = sourceFiles()
    .map((file) => ({ file, lines: linesOf(file), allowed: BASELINE[file] ?? LIMIT }))
    .filter(({ lines, allowed }) => lines > allowed);
  // Split the file. Raising its number in fitness/file-sizes.json needs a reason in the commit.
  expect(grown).toEqual([]);
});

it("fitness/file-sizes.json follows every file that shrank", () => {
  const files = new Set(sourceFiles());
  const stale = Object.entries(BASELINE)
    .map(([file, allowed]) => ({ file, allowed, lines: files.has(file) ? linesOf(file) : 0 }))
    .filter(({ lines, allowed }) => lines < allowed)
    .map(({ file, lines }) => (lines > LIMIT ? `${file}: set to ${lines}` : `${file}: remove`));
  expect(stale).toEqual([]);
});
