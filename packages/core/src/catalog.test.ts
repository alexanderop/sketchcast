import { expect, it } from "vite-plus/test";
import { BLOCKS, MOVES, SCENES } from "./catalog.ts";
import { checkVideo } from "./rules.ts";
import type { Scene } from "./types.ts";

const video = (scenes: Scene[]) => ({
  title: "Catalogue",
  parts: scenes.map((scene, i) => ({ name: `Part ${i + 1}`, scenes: [scene] })),
});

it("every scene example in the catalogue passes the rules", () => {
  expect(checkVideo(video(SCENES.map((entry) => entry.example)))).toEqual([]);
});

it("every block example passes the rules inside a blocks scene", () => {
  for (const entry of BLOCKS) {
    expect(
      checkVideo(
        video([{ type: "blocks", blocks: [entry.example], steps: [{ say: "One sentence." }] }]),
      ),
    ).toEqual([]);
  }
});

it("the catalogue names every move the renderer knows", () => {
  const known: Record<(typeof MOVES)[number]["example"]["do"], true> = {
    enter: true,
    pop: true,
    dim: true,
    bright: true,
    leave: true,
    highlight: true,
    morph: true,
    reveal: true,
  };
  expect(MOVES.map((entry) => entry.name).sort()).toEqual(Object.keys(known).sort());
});

it("the showcase video uses every scene type, block and move", async () => {
  const { readFileSync } = await import("node:fs");
  const showcase = JSON.parse(
    readFileSync(new URL("../../../videos/showcase/script.json", import.meta.url), "utf8"),
  ) as { parts: { scenes: Scene[] }[] };
  const scenes = showcase.parts.flatMap((part) => part.scenes);
  const blocks = scenes.flatMap((scene) => (scene.type === "blocks" ? scene.blocks : []));
  const moves = scenes.flatMap((scene) =>
    scene.type === "blocks" ? scene.steps.flatMap((step) => step.moves ?? []) : [],
  );
  const missing = [
    ...SCENES.filter((entry) => !scenes.some((scene) => scene.type === entry.name)).map(
      (entry) => `scene ${entry.name}`,
    ),
    ...BLOCKS.filter(
      (entry) => entry.name !== "image" && !blocks.some((block) => block.block === entry.name),
    ).map((entry) => `block ${entry.name}`),
    ...MOVES.filter((entry) => !moves.some((move) => move.do === entry.name)).map(
      (entry) => `move ${entry.name}`,
    ),
  ];
  expect(missing).toEqual([]);
});
