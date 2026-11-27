import { Case } from "@effect/ui/testing";

import { CLIP_TYPES, SHOT_TYPES } from "./drop.logic.ts";
import { FileDrop } from "./FileDrop.ts";

const shot = {
  scene: "shot",
  accept: SHOT_TYPES,
  label: "Drop a screenshot, or click to pick one",
  types: "PNG, JPG, WebP",
} as const;

// Each case is at /__workbench/FileDrop/<key> while `pnpm exec vp dev` runs.
export const FileDropCases = Case.make(FileDrop, {
  shot: { props: shot },
  clip: {
    props: {
      scene: "clip",
      accept: CLIP_TYPES,
      label: "Drop a recording, or click to pick one",
      types: "WebM, MP4, MOV",
    },
  },
  busy: { props: { ...shot, busy: true } },
});
