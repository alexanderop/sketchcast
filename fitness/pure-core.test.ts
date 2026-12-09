import { expect, it } from "vite-plus/test";

import { read, sourceFiles } from "./repo.ts";

const IO = /from "node:(fs|child_process)"|\bexecFileSync\(|\bspawnSync\(|\bfetch\(/;
// Core files that did I/O before the split. The list may only shrink.
const IMPURE = new Set<string>(JSON.parse(read("fitness/impure-core.json")));

const core = () =>
  sourceFiles().filter(
    (file) => file.startsWith("packages/core/src/") && file !== "packages/core/src/cli.ts",
  );
const isAdapter = (file: string) => file.endsWith(".node.ts");

it("core does I/O only in *.node.ts adapters and the files listed in impure-core.json", () => {
  const leaking = core()
    .filter((file) => !isAdapter(file) && !IMPURE.has(file))
    .filter((file) => IO.test(read(file)));
  // Take a port as a parameter (see packages/core/src/files.ts) and put the I/O in a *.node.ts file.
  expect(leaking).toEqual([]);
});

it("impure-core.json drops every file that no longer does I/O", () => {
  const files = new Set(core());
  expect([...IMPURE].filter((file) => !files.has(file) || !IO.test(read(file)))).toEqual([]);
});
