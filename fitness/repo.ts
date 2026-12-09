import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..");

export const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

// Tracked and new files alike, so a file is checked before its first commit.
export const repoFiles = (...dirs: string[]) =>
  execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", ...dirs], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);

const CODE_DIRS = ["apps", "packages", "scripts", "oxlint-plugin-sketchcast", "fitness"];

// Source the product runs: no tests, test helpers or tool config.
export const sourceFiles = () =>
  repoFiles(...CODE_DIRS).filter(
    (file) =>
      /\.(ts|mjs)$/.test(file) &&
      !/\.(test|spec)\.ts$/.test(file) &&
      !/(^|\/)vite\.config\.ts$/.test(file) &&
      !/(^|\/)test\//.test(file),
  );
