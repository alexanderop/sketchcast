import { Case } from "@effect/ui/testing";

import { Resizer } from "./Resizer.ts";
import { INSPECTOR, SCENE_LIST, TIMELINE } from "./Resizer.logic.ts";

const left = {
  label: "Resize the scene list",
  orientation: "vertical",
  limits: SCENE_LIST,
  grows: 1,
  size: SCENE_LIST.initial,
  preference: "sceneListWidth",
} as const;

// Each case is at /__workbench/Resizer/<key> while `pnpm exec vp dev` runs. On its own the edge
// is a thin strip: the vertical one is as tall as the workbench gives it.
export const ResizerCases = Case.make(Resizer, {
  vertical: { props: left },
  inspector: {
    props: {
      ...left,
      label: "Resize the inspector",
      limits: INSPECTOR,
      grows: -1,
      size: INSPECTOR.initial,
      preference: "inspectorWidth",
    },
  },
  horizontal: {
    props: {
      label: "Resize the timeline",
      orientation: "horizontal",
      limits: TIMELINE,
      grows: -1,
      size: TIMELINE.initial,
      preference: "timelineHeight",
    },
  },
  dragging: {
    props: left,
    model: { drag: { start: SCENE_LIST.initial, from: 0, next: SCENE_LIST.initial } },
  },
});
