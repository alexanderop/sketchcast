import { Component } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { Resizer, ResizerEvents, ResizerMessage, TrackDrag, type ResizerProps } from "./Resizer.ts";
import { SCENE_LIST } from "./Resizer.logic.ts";
import { WritePreference } from "./services/Preferences.ts";

const left: ResizerProps = {
  label: "Resize the scene list",
  orientation: "vertical",
  limits: SCENE_LIST,
  grows: 1,
  size: 340,
  preference: "sceneListWidth",
};

const edge = HtmlLocator.role("separator", { name: "Resize the scene list" });

describe("Resizer", () => {
  it.effect("is a separator with its size, and a marker the owner places it by", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Resizer, left);
      s.expectMount(TrackDrag({ orientation: "vertical" }))
        .expect(edge)
        .toHaveAttributes({
          "data-c": "Resizer",
          "data-edge": "sceneListWidth",
          "aria-orientation": "vertical",
          "aria-valuenow": "340",
          "aria-valuemin": "300",
          "aria-valuemax": "520",
          tabindex: "0",
          class: "vertical",
        });
    }),
  );

  it.effect("keeps the arrow keys from the rest of the editor, and leaves other keys alone", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Resizer, left);
      s.expectMount(TrackDrag({ orientation: "vertical" }))
        .keydown(edge, "ArrowRight")
        .expectDefaultPrevented()
        .emitted(ResizerEvents.RequestedSize({ size: 356 }))
        .resolve(WritePreference, Component.noop)
        .keydown(edge, "ArrowUp")
        .expectIgnored();
    }),
  );

  it.effect("shows the drag while it lasts", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Resizer, left);
      s.expectMount(TrackDrag({ orientation: "vertical" }))
        .mounted(TrackDrag, ResizerMessage.PressedHandle({ at: 10 }))
        .expect(edge)
        .toHaveAttribute("class", "vertical dragging")
        .mounted(TrackDrag, ResizerMessage.ReleasedPointer())
        .resolve(WritePreference, Component.noop)
        .expect(edge)
        .toHaveAttribute("class", "vertical");
    }),
  );
});
