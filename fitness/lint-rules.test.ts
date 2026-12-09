import { readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

import { read, ROOT } from "./repo.ts";

const rules = readdirSync(join(ROOT, "oxlint-plugin-sketchcast/rules"))
  .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
  .map((file) => file.replace(/\.ts$/, ""));
const files = new Set(readdirSync(join(ROOT, "oxlint-plugin-sketchcast/rules")));

it("every custom lint rule has a test next to it", () => {
  expect(rules.filter((rule) => !files.has(`${rule}.test.ts`))).toEqual([]);
});

it("every custom lint rule is registered in the plugin", () => {
  const index = read("oxlint-plugin-sketchcast/index.ts");
  expect(rules.filter((rule) => !index.includes(`"${rule}":`))).toEqual([]);
});

it("every custom lint rule is turned on in vite.config.ts", () => {
  const config = read("vite.config.ts");
  expect(rules.filter((rule) => !config.includes(`"sketchcast/${rule}"`))).toEqual([]);
});
