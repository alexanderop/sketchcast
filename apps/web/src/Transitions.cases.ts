import { Case } from "@effect/ui/testing";

import type { SceneData } from "./domain/Draft.ts";
import { Transitions } from "./Transitions.ts";

export const board: SceneData = {
  type: "canvas",
  into: "push",
  items: [
    { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3, text: "Page" },
    { id: "word", is: "text", x: 0.5, y: 0.5, w: 0.2, h: 0.07, text: "Hi" },
  ],
  steps: [{ say: "One." }, { say: "Two.", moves: [{ on: "word", do: "enter", how: "type" }] }],
};
export const card: SceneData = { type: "statement", text: "One claim.", say: "One sentence." };

// Each case is at /__workbench/Transitions/<key> while `pnpm exec vp dev` runs.
export const TransitionsCases = Case.make(Transitions, {
  "a word selected": { props: { scene: board, index: 2, step: 1, picked: "item:word:text" } },
  "a shape selected": { props: { scene: board, index: 2, step: 1, picked: "item:box" } },
  "nothing selected": { props: { scene: board, index: 2, step: 0 } },
  "a plain scene": { props: { scene: card, index: 1, step: 0 } },
  "the first scene": { props: { scene: card, index: 0, step: 0 } },
});
