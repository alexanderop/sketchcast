import { readFileSync } from "node:fs";
import { expect, it } from "vite-plus/test";

const manifest = (path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as {
    config?: { hyperframes?: string };
    dependencies?: Record<string, string>;
  };

// The segments are rendered by the producer and every other step by `npx hyperframes@<config>`, and the
// segment cache is keyed by the config's version. The sound is mixed by the engine with the core's
// effects. One version for all keeps them the same renderer.
it("renders and mixes with the HyperFrames version the project pins", () => {
  const pinned = manifest("../../../package.json").config?.hyperframes;
  expect(pinned).toMatch(/^\d+\.\d+\.\d+$/);
  const dependencies = manifest("../package.json").dependencies ?? {};
  for (const name of ["@hyperframes/producer", "@hyperframes/engine", "@hyperframes/core"]) {
    expect(dependencies[name], name).toBe(pinned);
  }
});
