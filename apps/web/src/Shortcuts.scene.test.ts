import { Popover, PopoverEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { actionsOf } from "./actions.logic.ts";
import { Shortcuts, ShortcutsEvents } from "./Shortcuts.ts";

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

describe("Shortcuts", () => {
  it.effect("lists what a click does on the picture and every action that has keys", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Shortcuts, { actions, open: true });
      s.expect(Locator.text("Double-click text"))
        .toExist()
        .expect(Locator.text("Previous scene"))
        .toExist()
        .expect(Locator.text("Go to a scene, or run a command"))
        .toExist()
        // The picture's push, and the keys of a window over the editor, come from the same table.
        .expect(Locator.text("Push the selection by a pixel of the video"))
        .toExist()
        .expect(Locator.text("In the teleprompter"))
        .toExist()
        .expect(Locator.text("Keep the take and go on to the next part"))
        .toExist()
        // An action without keys has no row.
        .expect(Locator.text("Next scene to fix"))
        .toBeAbsent();
    }),
  );

  it.effect("asks its owner to open and to close the sheet, and never opens it itself", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Shortcuts, { actions, open: false });
      s.childEmit(
        Popover,
        PopoverEvents.RequestedOpen({ triggerId: null, reason: "trigger-press" }),
      )
        .emitted(ShortcutsEvents.RequestedOpen())
        .expect(Locator.text("Previous scene"))
        .toBeAbsent()
        .props({ actions, open: true })
        .childEmit(Popover, PopoverEvents.RequestedClose({ reason: "escape-key" }))
        .emitted(ShortcutsEvents.RequestedClose());
    }),
  );

  it.effect(
    "asks to close when the window loses focus, as a click into the monitor's frame does",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(Shortcuts, { actions, open: true });
        s.fireWindow("blur").emitted(ShortcutsEvents.RequestedClose());
      }),
  );

  it.effect("closes the sheet, then asks for the tour", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Shortcuts, { actions, open: true });
      s.click(HtmlLocator.role("button", { name: "Take the tour" })).emitted(
        ShortcutsEvents.RequestedClose(),
        ShortcutsEvents.RequestedTour(),
      );
    }),
  );
});
