import { Case } from "@effect/ui/testing";

import type { SceneData } from "./domain/Draft.ts";
import { Media } from "./Media.ts";

export const board: SceneData = {
  type: "canvas",
  items: [
    { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3, text: "Page" },
    { id: "image", is: "image", x: 0.6, y: 0.2, w: 0.3, h: 0.3, image: "images/logo-a.png" },
  ],
  steps: [{ say: "One." }],
};
export const full: SceneData = {
  ...board,
  items: Array.from({ length: 12 }, (_, n) => ({
    id: `box${n + 1}`,
    is: "rect",
    x: 0.05,
    y: 0.05,
    w: 0.1,
    h: 0.1,
  })),
};
export const shot: SceneData = {
  type: "shot",
  image: "shots/release.png",
  focus: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 },
  say: "The release.",
};
export const card: SceneData = { type: "statement", text: "One claim.", say: "One sentence." };

export const files = {
  name: "showcase",
  shots: ["release.png", "a-very-long-screenshot-name-of-the-docs.png"],
  images: ["logo-a.png", "logo-b.png"],
  clips: ["demo.webm"],
  uploading: false,
};

// Each case is at /__workbench/Media/<key> while `pnpm exec vp dev` runs.
export const MediaCases = Case.make(Media, {
  "a whiteboard": { props: { ...files, scene: board } },
  "a full whiteboard": { props: { ...files, scene: full } },
  "a screenshot scene": { props: { ...files, scene: shot } },
  "a scene that takes no file": { props: { ...files, scene: card } },
  "no files yet": { props: { ...files, shots: [], images: [], clips: [], scene: board } },
  "adding a file": { props: { ...files, uploading: true, scene: board } },
});
