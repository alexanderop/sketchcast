import { Case } from "@effect/ui/testing";

import { DropOverlay } from "./DropOverlay.ts";

// Each case is at /__workbench/DropOverlay/<key> while `pnpm exec vp dev` runs.
export const DropOverlayCases = Case.make(DropOverlay, {
  takes: { props: { sceneType: "shot", scene: 3 }, model: { depth: 1, type: "image/png" } },
  wrongType: { props: { sceneType: "clip", scene: 3 }, model: { depth: 1, type: "image/png" } },
  wrongScene: { props: { sceneType: "code", scene: 2 }, model: { depth: 1, type: "image/png" } },
  idle: { props: { sceneType: "shot", scene: 3 } },
});
