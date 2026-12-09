import { expect, it } from "vite-plus/test";

import { read, repoFiles } from "./repo.ts";

// Every dependency names why a small in-repo version would not do.
const ALLOWED: Record<string, string> = JSON.parse(read("fitness/dependencies.json"));

const manifests = repoFiles()
  .filter((file) => file === "package.json" || file.endsWith("/package.json"))
  .filter((file) => !file.startsWith("videos/"));

const declared = new Set(
  manifests.flatMap((file) => {
    const pkg = JSON.parse(read(file));
    return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  }),
);

it("every dependency is on the list in fitness/dependencies.json", () => {
  // Write the small version in the repo first. Add a name here only with the reason it can't be.
  expect([...declared].filter((name) => !(name in ALLOWED))).toEqual([]);
});

it("fitness/dependencies.json lists nothing that is gone", () => {
  expect(Object.keys(ALLOWED).filter((name) => !declared.has(name))).toEqual([]);
});
