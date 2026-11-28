import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { actionsOf } from "./actions.logic.ts";
import { Shortcuts, ShortcutsMessage } from "./Shortcuts.ts";

const actions = actionsOf({
  hasVideo: true,
  busy: false,
  agentWorking: false,
  canUndo: true,
  canRedo: false,
  toFix: 0,
  tab: "edit",
  tall: false,
  steps: [],
});

describe("the tooltip of the ? button", () => {
  it.effect("does not open for the focus the closed sheet gives back, and opens after", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Shortcuts, { actions, open: false });
      s.send(ShortcutsMessage.ChangedOpen({ open: false }));
      // Before the sheet was ever open, a hover shows it.
      s.send(ShortcutsMessage.RequestedOpenTip({ key: "help" }));
      assert.strictEqual(s.model.tip, "help");
      s.send(ShortcutsMessage.RequestedCloseTip({ key: "help" }));

      s.props({ actions, open: true }).send(ShortcutsMessage.ChangedOpen({ open: true }));
      // Not over the open sheet.
      s.send(ShortcutsMessage.RequestedOpenTip({ key: "help" }));
      assert.isNull(s.model.tip);

      s.props({ actions, open: false }).send(ShortcutsMessage.ChangedOpen({ open: false }));
      // The focus comes back to the button: no tooltip.
      s.send(ShortcutsMessage.RequestedOpenTip({ key: "help" }));
      assert.isNull(s.model.tip);
      // The next hover shows it again.
      s.send(ShortcutsMessage.RequestedCloseTip({ key: "help" }));
      s.send(ShortcutsMessage.RequestedOpenTip({ key: "help" }));
      assert.strictEqual(s.model.tip, "help");
    }),
  );
});
