// Filming yourself. Holding the camera is the ShowCamera mount and the Layer's lifetime, so
// "closed with the preview open" lives in Camera.play.test.ts.
import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import {
  CameraEvents,
  cameraBlocked,
  CameraMessage,
  CameraModel,
  CameraNoDeps,
  FilmCamera,
  OpenCamera,
  recorderFailed,
  ReleaseCamera,
  StopRecorder,
} from "./Camera.ts";

const footage = new File(["footage"], "camera-1.webm", { type: "video/webm" });
const names = (s: {
  readonly pending: ReadonlyArray<{ readonly command: { readonly name: string } }>;
}) => s.pending.map(({ command }) => command.name);

describe("opening the camera", () => {
  it.effect(
    "asks for the camera when it opens and shows the preview once the browser answers",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(CameraNoDeps, {});
        assert.deepStrictEqual(s.model, CameraModel.Asking());
        s.expectExact(OpenCamera).resolve(OpenCamera, CameraMessage.SucceededOpenCamera());
        assert.deepStrictEqual(s.model, CameraModel.Ready());
        s.expectNone();
      }),
  );

  it.effect("says so when the browser has no camera or blocks it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CameraNoDeps, {});
      s.resolve(OpenCamera, CameraMessage.FailedOpenCamera({ reason: "NotFoundError" }));
      assert.deepStrictEqual(
        s.model,
        CameraModel.Failed({ message: cameraBlocked("NotFoundError") }),
      );
      s.expectNone();
    }),
  );

  it("names the browser's reason in the message", () => {
    assert.include(cameraBlocked("NotAllowedError"), "(NotAllowedError)");
  });

  it.effect("cannot start filming before the camera is open or after it failed", () =>
    Effect.gen(function* () {
      const failed = CameraModel.Failed({ message: cameraBlocked("NotFoundError") });
      for (const model of [CameraModel.Asking(), failed]) {
        const s = yield* Story.make(CameraNoDeps, {});
        s.given(model).send(CameraMessage.ClickedStart());
        assert.deepStrictEqual(s.model, model);
        s.expectNone();
      }
    }),
  );

  it.effect("ignores an answer that arrives after it stopped asking", () =>
    Effect.gen(function* () {
      for (const message of [
        CameraMessage.SucceededOpenCamera(),
        CameraMessage.FailedOpenCamera({ reason: "NotAllowedError" }),
      ]) {
        const s = yield* Story.make(CameraNoDeps, {});
        s.given(CameraModel.Recording({ elapsed: 3 })).send(message);
        assert.deepStrictEqual(s.model, CameraModel.Recording({ elapsed: 3 }));
        s.expectNone();
      }
    }),
  );
});

describe("filming", () => {
  // Starts from Ready with the init's OpenCamera out of the way.
  const ready = Effect.gen(function* () {
    const s = yield* Story.make(CameraNoDeps, {});
    return s.resolve(OpenCamera, CameraMessage.SucceededOpenCamera());
  });

  it.effect("starts the recorder and the clock", () =>
    Effect.gen(function* () {
      const s = (yield* ready).send(CameraMessage.ClickedStart());
      assert.deepStrictEqual(s.model, CameraModel.Recording({ elapsed: 0 }));
      s.expectExact(FilmCamera);
      assert.deepStrictEqual(s.subscriptions, ["Tick"]);
      s.send(CameraMessage.ClickedStop()).resolve(StopRecorder, Component.noop);
      s.resolve(FilmCamera, CameraMessage.SucceededFilmCamera({ file: footage }));
      s.emitted(CameraEvents.Filmed({ file: footage }));
    }),
  );

  it.effect("counts the seconds that really passed", () =>
    Effect.gen(function* () {
      const s = (yield* ready).send(CameraMessage.ClickedStart());
      s.subscription("Tick", CameraMessage.Ticked({ seconds: 1.25 })).subscription(
        "Tick",
        CameraMessage.Ticked({ seconds: 1.5 }),
      );
      assert.deepStrictEqual(s.model, CameraModel.Recording({ elapsed: 2.75 }));
      assert.deepStrictEqual(names(s), ["camera/FilmCamera"]);
      s.send(CameraMessage.ClickedStop())
        .resolve(StopRecorder, Component.noop)
        .resolve(FilmCamera, CameraMessage.SucceededFilmCamera({ file: footage }))
        .emitted(CameraEvents.Filmed({ file: footage }));
    }),
  );

  it.effect("ignores a tick that arrives after it stopped", () =>
    Effect.gen(function* () {
      const s = yield* ready;
      assert.deepStrictEqual(s.subscriptions, []);
      s.send(CameraMessage.Ticked({ seconds: 1 }));
      assert.deepStrictEqual(s.model, CameraModel.Ready());
      s.expectNone();
    }),
  );

  it.effect("stops the clock and the recorder on stop, then hands the footage over", () =>
    Effect.gen(function* () {
      const s = (yield* ready).send(CameraMessage.ClickedStart()).send(CameraMessage.ClickedStop());
      assert.deepStrictEqual(s.model, CameraModel.Ready());
      assert.deepStrictEqual(s.subscriptions, []);
      assert.deepStrictEqual(names(s), ["camera/FilmCamera", "camera/StopRecorder"]);
      s.resolve(StopRecorder, Component.noop)
        .resolve(FilmCamera, CameraMessage.SucceededFilmCamera({ file: footage }))
        .emitted(CameraEvents.Filmed({ file: footage }));
    }),
  );

  it.effect("does not hand over footage that arrives once a new take has started", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(CameraNoDeps, {});
      s.resolve(OpenCamera, CameraMessage.SucceededOpenCamera())
        .given(CameraModel.Recording({ elapsed: 1 }))
        .send(CameraMessage.SucceededFilmCamera({ file: footage }));
      assert.deepStrictEqual(s.model, CameraModel.Recording({ elapsed: 1 }));
      assert.deepStrictEqual(s.current.emitted, []);
    }),
  );

  it.effect("says so and lets go of the camera when the recorder cannot start", () =>
    Effect.gen(function* () {
      const s = (yield* ready)
        .send(CameraMessage.ClickedStart())
        .resolve(FilmCamera, CameraMessage.FailedFilmCamera({ reason: "NotSupportedError" }));
      assert.deepStrictEqual(
        s.model,
        CameraModel.Failed({ message: recorderFailed("NotSupportedError") }),
      );
      assert.deepStrictEqual(s.subscriptions, []);
      s.expectExact(ReleaseCamera).resolve(ReleaseCamera, Component.noop);
    }),
  );

  it.effect("stops only while it films", () =>
    Effect.gen(function* () {
      const s = (yield* ready).send(CameraMessage.ClickedStop());
      assert.deepStrictEqual(s.model, CameraModel.Ready());
      s.expectNone();
    }),
  );
});
