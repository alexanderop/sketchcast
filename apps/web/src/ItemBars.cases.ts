import { Case } from "@effect/ui/testing";

import type { SceneData } from "./domain/Draft.ts";
import { ItemBars } from "./ItemBars.ts";
import { blocks, board, timing } from "./Layers.cases.ts";

// A whiteboard where a box is there from the start, goes somewhere and leaves, a word comes in
// half a second into the second sentence, and a dot pops in with the third.
export const stage: SceneData = {
  type: "canvas",
  items: [
    { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 },
    { id: "word", is: "text", x: 0.5, y: 0.2, w: 0.3, h: 0.08, text: "Hello there" },
    { id: "dot", is: "ellipse", x: 0.5, y: 0.6, w: 0.1, h: 0.1 },
  ],
  steps: [
    { say: "One." },
    {
      say: "Two.",
      moves: [
        { on: "word", do: "enter", after: 0.5 },
        { on: "box", do: "move", place: { x: 0.3 }, after: 1 },
      ],
    },
    {
      say: "Three.",
      moves: [
        { on: "dot", do: "pop" },
        { on: "box", do: "leave", after: 1 },
        { on: "box", do: "dim", after: 0.5 },
      ],
    },
  ],
};

// The scene starts 10 s into the video; at 40 px a second it fills the workbench.
const props = { scene: stage, index: 0, timing, scale: 40 };

// Each case is at /__workbench/ItemBars/<key> while `pnpm exec vp dev` runs. Outside the timeline
// the bars start 400 px in, where the scene starts.
export const ItemBarsCases = Case.make(ItemBars, {
  "a canvas": { props },
  "a thing picked": { props: { ...props, picked: "item:word" } },
  "two swaps and a leave": { props: { ...props, scene: board } },
  "a blocks scene": { props: { ...props, scene: blocks } },
});
