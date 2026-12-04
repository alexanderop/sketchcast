// A whole take on the real runtime, without a microphone: the count-in and the recording clock run
// on the TestClock, the devices are a fake Studio that writes down what it was asked, and the
// server is `EditorClient.layerTest`.
import { Component } from "@effect/ui";
import { HtmlLocator, HtmlPlay, TestGlobalEvents } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { TestClock } from "effect/testing";

import { EditorClient } from "./services/EditorClient.ts";
import { Preferences } from "./services/Preferences.ts";
import { Studio } from "./Studio.ts";
import { microphones, props, results, state } from "./Teleprompter.cases.ts";
import { TeleprompterEvents, teleprompterLayer, TeleprompterNoDeps } from "./Teleprompter.ts";

const CUT_STATE = { ...state, name: "after the take" };

// A booth whose devices and server write down what they were asked.
const boothWithFakes = () => {
  const log: Array<string> = [];
  const studio = Studio.layerTest({
    hold: (device) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          log.push(`hold "${device}"`);
          return microphones;
        }),
        () => Effect.sync(() => log.push("release")),
      ),
    startTake: Effect.sync(() => void log.push("start")),
    stopTake: Effect.sync(() => {
      log.push("stop");
      return new Blob(["take"], { type: "audio/webm" });
    }),
  });
  const client = EditorClient.layerTest({
    uploadTake: ({ name, part, audio }) =>
      Effect.sync(() => {
        log.push(`upload ${name} ${part} ${audio.size}`);
        return { results, state: CUT_STATE };
      }),
  });
  const Booth = TeleprompterNoDeps.pipe(
    Component.provide(teleprompterLayer(studio, client, Preferences.layerMemory())),
  );
  return { log, Booth };
};

const press = (key: string) => TestGlobalEvents.fire("document", "keydown", { key });
const status = HtmlLocator.role("dialog");
const air = Locator.attr("aria-live", "polite");
const count = Locator.attr("aria-live", "assertive");

it.layer(Layer.merge(TestHost.layer(), TestGlobalEvents.layer), { buildPerTest: true })(
  "Teleprompter as a Play",
  (it) => {
    describe("a take", () => {
      it.effect("counts in, records, stops, uploads and shows the result", () =>
        Effect.gen(function* () {
          const { log, Booth } = boothWithFakes();
          yield* Effect.scoped(
            Effect.gen(function* () {
              const play = yield* HtmlPlay.make(Booth, props);
              yield* play
                .expect(Locator.text("Say a few words. The bar should reach the green zone."))
                .toExist();
              yield* play.expect(HtmlLocator.role("option", { name: "USB microphone" })).toExist();

              yield* press(" ");
              yield* play.expect(count).toHaveText("3");
              yield* TestClock.adjust("650 millis");
              yield* play.expect(count).toHaveText("2");
              yield* TestClock.adjust("1300 millis");
              yield* play.expect(count).toBeAbsent();
              yield* play.expect(status).toHaveAttribute("class", "recording");
              assert.deepStrictEqual(log, [`hold ""`, "start"]);

              yield* TestClock.adjust("1 second");
              yield* play.expect(air).toHaveText("REC 1.0 s / about 11 s");

              yield* press(" ");
              yield* play.expect(status).toHaveAttribute("class", "review");
              yield* play
                .expect(Locator.text("1 of 3 sentences were not found. They keep their old voice."))
                .toExist();
              assert.deepStrictEqual(play.root.emitted, [
                TeleprompterEvents.Updated({ state: CUT_STATE }),
              ]);
              assert.deepStrictEqual(log, [`hold ""`, "start", "stop", "upload vapor 0 4"]);
            }),
          );
          // The booth closed: it let go of the microphone.
          assert.strictEqual(log.at(-1), "release");
        }),
      );
    });

    describe("when the booth goes away", () => {
      it.effect("releases the microphone and stops counting when closed during the count-in", () =>
        Effect.gen(function* () {
          const { log, Booth } = boothWithFakes();
          yield* Effect.scoped(
            Effect.gen(function* () {
              const play = yield* HtmlPlay.make(Booth, props);
              yield* press(" ");
              yield* play.expect(count).toHaveText("3");
            }),
          );
          assert.deepStrictEqual(log, [`hold ""`, "release"]);
          // The count-in went with it: time passing starts no take.
          yield* TestClock.adjust("5 seconds");
          assert.deepStrictEqual(log, [`hold ""`, "release"]);
        }),
      );

      it.effect("drops the take and uploads nothing when closed while recording", () =>
        Effect.gen(function* () {
          const { log, Booth } = boothWithFakes();
          yield* Effect.scoped(
            Effect.gen(function* () {
              const play = yield* HtmlPlay.make(Booth, props);
              yield* press(" ");
              yield* play.expect(count).toHaveText("3");
              yield* TestClock.adjust("1950 millis");
              yield* play.expect(status).toHaveAttribute("class", "recording");
            }),
          );
          assert.deepStrictEqual(log, [`hold ""`, "start", "release"]);
        }),
      );
    });
  },
);
