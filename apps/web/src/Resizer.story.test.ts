import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { Resizer, ResizerEvents, ResizerMessage, type ResizerProps } from "./Resizer.ts";
import { INSPECTOR, SCENE_LIST, TIMELINE } from "./Resizer.logic.ts";
import { Preference, WritePreference, writePreference } from "./services/Preferences.ts";

const left: ResizerProps = {
  label: "Resize the scene list",
  orientation: "vertical",
  limits: SCENE_LIST,
  grows: 1,
  size: 340,
  preference: "sceneListWidth",
};

const right: ResizerProps = {
  ...left,
  label: "Resize the inspector",
  limits: INSPECTOR,
  grows: -1,
  size: 380,
  preference: "inspectorWidth",
};

describe("Resizer", () => {
  it.effect("asks for each new size while dragging, and remembers the last one on release", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Resizer, left);
      s.send(ResizerMessage.PressedHandle({ at: 500 }))
        .send(ResizerMessage.MovedPointer({ at: 540 }))
        .emitted(ResizerEvents.RequestedSize({ size: 380 }))
        .props({ ...left, size: 380 })
        .send(ResizerMessage.MovedPointer({ at: 560 }))
        .emitted(ResizerEvents.RequestedSize({ size: 400 }))
        .expectNone()
        .send(ResizerMessage.ReleasedPointer())
        .expectExact(writePreference(Preference.sceneListWidth, 400))
        .resolve(WritePreference, Component.noop);
      assert.isNull(s.model.drag);
    }),
  );

  it.effect("grows a right panel when its edge is dragged left, and stops at the limit", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Resizer, right);
      s.send(ResizerMessage.PressedHandle({ at: 1000 }))
        .send(ResizerMessage.MovedPointer({ at: 0 }))
        .emitted(ResizerEvents.RequestedSize({ size: INSPECTOR.max }));
    }),
  );

  it.effect("asks for nothing when a move keeps the size", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Resizer, left);
      s.send(ResizerMessage.PressedHandle({ at: 500 })).send(
        ResizerMessage.MovedPointer({ at: 500 }),
      );
      assert.deepStrictEqual(s.current.emitted, []);
    }),
  );

  it.effect("ignores moves and releases without a press", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Resizer, left);
      s.send(ResizerMessage.MovedPointer({ at: 900 }))
        .send(ResizerMessage.ReleasedPointer())
        .expectNone();
    }),
  );

  it.effect("moves the edge with the arrow keys and remembers it at once", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Resizer, {
        ...left,
        orientation: "horizontal",
        limits: TIMELINE,
        grows: -1,
        size: 196,
        preference: "timelineHeight",
      });
      s.send(ResizerMessage.PressedKey({ key: "ArrowUp", shift: true }))
        .emitted(ResizerEvents.RequestedSize({ size: 260 }))
        .expectExact(writePreference(Preference.timelineHeight, 260))
        .resolve(WritePreference, Component.noop);
    }),
  );

  it.effect("puts the panel back on a double-click", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Resizer, { ...left, size: SCENE_LIST.max });
      s.send(ResizerMessage.DoubleClickedHandle())
        .emitted(ResizerEvents.RequestedSize({ size: SCENE_LIST.initial }))
        .expectExact(writePreference(Preference.sceneListWidth, SCENE_LIST.initial))
        .resolve(WritePreference, Component.noop);
    }),
  );
});
