import { expect, it } from "vite-plus/test";
import { BLOCKS, describeCatalog, MOVES, SCENES } from "./catalog.ts";
import { checkVideo } from "./rules.ts";
import type { Block, Scene } from "./types.ts";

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
    move: true,
    swap: true,
  };
  expect(MOVES.map((entry) => entry.name).sort()).toEqual(Object.keys(known).sort());
});

// The catalogue is where an example of every scene type and block lives, so a new one fails here
// until it has an entry, and `pnpm video schema` shows it.
it("the catalogue has an example of every scene type", () => {
  const known: Record<Scene["type"], true> = {
    code: true,
    shot: true,
    clip: true,
    cuts: true,
    blocks: true,
    canvas: true,
    sketch: true,
    diagram: true,
    statement: true,
    keyword: true,
    camera: true,
  };
  expect(SCENES.map((entry) => entry.example.type).sort()).toEqual(Object.keys(known).sort());
});

it("the catalogue has an example of every block", () => {
  const known: Record<Block["block"], true> = {
    code: true,
    text: true,
    verdict: true,
    list: true,
    terminal: true,
    tree: true,
    chart: true,
    image: true,
  };
  expect(BLOCKS.map((entry) => entry.example.block).sort()).toEqual(Object.keys(known).sort());
});

it("the schema lists the target length with its unit and an example", () => {
  expect(describeCatalog()).toContain(
    '"targetSeconds" (the length you aim for, in seconds, like 90',
  );
});
