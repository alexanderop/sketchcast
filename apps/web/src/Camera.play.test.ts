// The Camera with its real Commands over a fake device: no camera, no browser.
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { TestClock } from "effect/testing";

import {
  CameraDevice,
  type CameraDeviceCall,
  cameraBlocked,
  CameraNoDeps,
  provideCamera,
} from "./Camera.ts";

const start = HtmlLocator.role("button", { name: "● Start filming" });
const stop = HtmlLocator.role("button", { name: /^■ Stop and use it/ });

const camera = (options: Parameters<typeof CameraDevice.layerFake>[0] = {}) =>
  CameraNoDeps.pipe(provideCamera(CameraDevice.layerFake(options)));

describe("Camera", () => {
  it.effect("films a take and hands the footage over", () =>
    Effect.gen(function* () {
      const calls: Array<CameraDeviceCall> = [];
      const play = yield* HtmlPlay.make(camera({ calls }), {});
      yield* play.click(start);
      yield* TestClock.adjust("2 seconds");
      yield* play.expect(stop).toHaveText("■ Stop and use it · 2 s");
      yield* play.click(stop);
      yield* play.expect(start).toExist();
      assert.deepStrictEqual(
        play.root.emitted.map((event) => [event._tag, event.file.name]),
        [["Filmed", "camera-test.webm"]],
      );
      assert.deepStrictEqual(calls, ["open", "film", "stop"]);
    }).pipe(Effect.provide(TestHost.layer())),
  );

  it.effect("says why when the browser blocks the camera", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(camera({ openFails: "NotAllowedError" }), {});
      yield* play.expect(Locator.text(cameraBlocked("NotAllowedError"))).toExist();
      yield* play.expect(start).toBeAbsent();
    }).pipe(Effect.provide(TestHost.layer())),
  );

  it.effect("releases the camera when closed with the preview open", () =>
    Effect.gen(function* () {
      const calls: Array<CameraDeviceCall> = [];
      yield* Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(camera({ calls }), {});
          yield* play.expect(start).toExist();
        }),
      );
      assert.deepStrictEqual(calls, ["open", "release"]);
    }).pipe(Effect.provide(TestHost.layer())),
  );

  it.effect("drops the footage and releases the camera when closed while filming", () =>
    Effect.gen(function* () {
      const calls: Array<CameraDeviceCall> = [];
      let emitted: ReadonlyArray<unknown> = [];
      yield* Effect.scoped(
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(camera({ calls }), {});
          yield* play.click(start);
          emitted = play.root.emitted;
        }),
      );
      assert.deepStrictEqual(calls, ["open", "film", "dropped", "release"]);
      assert.deepStrictEqual(emitted, []);
    }).pipe(Effect.provide(TestHost.layer())),
  );
});
