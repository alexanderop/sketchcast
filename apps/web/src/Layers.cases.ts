import { Case } from "@effect/ui/testing";

import type { SceneData } from "./domain/Draft.ts";
import { Layers } from "./Layers.ts";

// A whiteboard where one box grows out of another and a word is pushed out by the next.
export const board: SceneData = {
  type: "canvas",
  into: "push",
  items: [
    { id: "small", is: "rect", x: 0.12, y: 0.38, w: 0.2, h: 0.2, text: "Draft" },
    { id: "big", is: "rect", x: 0.3, y: 0.22, w: 0.4, h: 0.44, text: "Video", fill: true },
    { id: "old", is: "text", x: 0.36, y: 0.76, w: 0.3, h: 0.08, text: "one take" },
    { id: "new", is: "text", x: 0.36, y: 0.76, w: 0.3, h: 0.08, text: "ten takes" },
  ],
  steps: [
    { say: "A transition brings a whole scene in." },
    {
      say: "A swap lets one thing grow out of another.",
      moves: [{ on: "small", do: "swap", with: "big", how: "morph", for: 0.8 }],
    },
    {
      say: "And you pick a way out like a way in.",
      moves: [
        { on: "old", do: "swap", with: "new", how: "push" },
        { on: "big", do: "leave", how: "draw", after: 1.4 },
      ],
    },
  ],
};

export const blocks: SceneData = {
  type: "blocks",
  layout: "split",
  blocks: [
    { id: "old", block: "code", lang: "ts", code: "registerTool({\n  name: 'add',\n})" },
    { id: "bad", block: "verdict", ok: false, text: "by hand" },
    {
      id: "new",
      block: "code",
      lang: "ts",
      side: "right",
      code: "/** @tool */\nfunction add() {}",
    },
  ],
  steps: [
    { say: "The old way is setup.", moves: [{ on: "bad", do: "pop" }] },
    { say: "The new way is one tag.", moves: [{ on: "new", do: "enter" }] },
    { say: "Both end up the same.", moves: [{ on: "bad", do: "leave" }] },
  ],
};

// The sentences of the scene start at 10, 14 and 18 seconds into the video; it ends at 22.
export const timing = { starts: [10, 14, 18], end: 22 };

// Each case is at /__workbench/Layers/<key> while `pnpm exec vp dev` runs.
export const LayersCases = Case.make(Layers, {
  "a board in its first sentence": { props: { scene: board, time: 11, timing } },
  "a hidden thing selected": {
    props: { scene: board, time: 11, timing, picked: "item:big" },
  },
  "a board in its last sentence": { props: { scene: board, time: 20, timing, picked: "item:new" } },
  "a blocks scene": { props: { scene: blocks, time: 15, timing } },
  "before the picture is built": { props: { scene: board, time: 0 } },
});
