import { Case } from "@effect/ui/testing";

import { actionsOf } from "./actions.logic.ts";
import { Shortcuts } from "./Shortcuts.ts";

const actions = actionsOf({
  hasVideo: true,
  busy: false,
  agentWorking: false,
  canUndo: true,
  canRedo: false,
  toFix: 2,
  tab: "edit",
  tall: false,
  steps: [],
  scene: { index: 1, total: 6 },
});

// Each case is at /__workbench/Shortcuts/<key> while `pnpm exec vp dev` runs. The sheet only
// opens when its owner says so, so the workbench shows each state as a prop.
export const ShortcutsCases = Case.make(Shortcuts, {
  closed: { props: { actions, open: false } },
  open: { props: { actions, open: true } },
});
