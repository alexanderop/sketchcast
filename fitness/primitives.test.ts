import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";

import { read, ROOT, sourceFiles } from "./repo.ts";

const listed = (field: "code" | "docs" | "adrs") =>
  [...read("docs/primitives.yaml").matchAll(new RegExp(`^\\s*${field}:\\s*\\[([^\\]]*)\\]`, "gms"))]
    .flatMap((match) => match[1]!.split(","))
    .map((path) => path.trim())
    .filter(Boolean);

it("every path in docs/primitives.yaml exists", () => {
  const paths = [...listed("code"), ...listed("docs"), ...listed("adrs")];
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.filter((path) => !existsSync(join(ROOT, path)))).toEqual([]);
});

it("every source file belongs to a primitive in docs/primitives.yaml", () => {
  const code = listed("code");
  const owned = (file: string) => code.some((path) => file === path || file.startsWith(`${path}/`));
  // Add the file to the `code` of the primitive it extends, or add a new primitive.
  expect(sourceFiles().filter((file) => !owned(file))).toEqual([]);
});
