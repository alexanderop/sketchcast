// Recording: messages in, Model, Commands, Subscriptions and events out. What runs while the
// Model says so (holding the microphone, counting in, the recording clock) is checked by its
// Subscription key.
import { Component, Subscription } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { PartView } from "./domain/Editor.ts";
import type { LineState, TakeResult } from "./domain/State.ts";
import { Preference, WritePreference, writePreference } from "./services/Preferences.ts";
import { props as caseProps, state } from "./Teleprompter.cases.ts";
import {
  draftSeconds,
  JumpGuide,
  MIC_BLOCKED,
  MIC_LOST,
  PlayLine,
  StartRecorder,
  TeleprompterEvents,
  TeleprompterMessage,
  type TeleprompterModel,
  TeleprompterNoDeps,
  type TeleprompterProps,
  UndoTake,
  UploadTake,
  type Booth,
} from "./Teleprompter.ts";

const line = (
  index: number,
  part: number,
  source: LineState["source"],
  say: string,
  seconds: number,
): LineState => ({
  index,
  part,
  scene: index,
  say,
  source,
  seconds,
  start: 0,
  hasAi: source !== "none",
  hasRecorded: source === "recorded",
});

const partOf = (index: number, lines: ReadonlyArray<LineState>): PartView => ({
  index,
  name: `Part ${index + 1}`,
  first: index,
  scenes: [],
  lines,
  recorded: 0,
  seconds: 0,
});

// Part 0 has the sentences 0 and 1. Part 1 has sentence 2, and sentence 3 without a voice.
const props: TeleprompterProps = {
  ...caseProps,
  parts: [
    partOf(0, [
      line(0, 0, "ai", "One two three", 2),
      line(1, 0, "recorded", "Four five six seven eight nine", 0),
    ]),
    partOf(1, [line(2, 1, "ai", "Ten", 1), line(3, 1, "none", "Eleven", 1)]),
  ],
};

const microphones = [{ id: "usb", label: "USB microphone" }];
const opened = TeleprompterMessage.OpenedMic({ devices: microphones });
const space = TeleprompterMessage.PressedSpace();
const ticked = (seconds: number) => TeleprompterMessage.Ticked({ seconds });
const results: ReadonlyArray<TakeResult> = [
  { say: "One two three", found: true, seconds: 1.8 },
  { say: "Four five six seven eight nine", found: false },
];
const CUT_STATE = { ...state, name: "after the take" };

const holdKey = (device = "", camera = false) => Subscription.keyOf("HoldMic", [device, camera]);
const countKey = (take = 1) => Subscription.keyOf("CountIn", take);
const clockKey = (take = 1) => Subscription.keyOf("RecordingClock", take);
const followKey = (take = 1) => Subscription.keyOf("FollowVoice", take);
const playLine = (line: number) => PlayLine.make({ name: state.name, line });
const upload = (part: number) => UploadTake.make({ name: state.name, part });
const undo = (part: number) => UndoTake.make({ name: state.name, part });

const base: TeleprompterModel = {
  part: 0,
  device: "",
  camera: false,
  size: 1,
  take: 0,
  mic: { _tag: "Open" },
  devices: microphones,
  booth: { _tag: "Ready" },
  playback: { _tag: "Silent" },
  guide: -1,
  loudness: "silent",
};
const inBooth = (booth: Booth, model: Partial<TeleprompterModel> = {}): TeleprompterModel => ({
  ...base,
  take: 1,
  ...model,
  booth,
});
const review = inBooth({ _tag: "Review", results });

// Issued Commands carry functions, so compare what tells them apart.
const namesOf = (commands: ReadonlyArray<{ readonly name: string; readonly args: unknown }>) =>
  commands.map(({ name, args }) => ({ name, args }));

const has = (keys: ReadonlyArray<string>, key: string) => keys.includes(key);

describe("opening the microphone", () => {
  it.effect("asks for it when the booth opens and holds it once the browser answers", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      assert.deepStrictEqual(s.model.mic, { _tag: "Asking", thenRecord: false });
      assert.isTrue(has(s.subscriptions, holdKey()));
      s.subscription(holdKey(), opened);
      assert.deepStrictEqual(s.model, base);
      assert.isTrue(has(s.subscriptions, holdKey()));
      s.expectNone();
    }),
  );

  it.effect("starts at the part it was opened on, with the remembered microphone and size", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, {
        ...props,
        start: 1,
        initialMic: "usb",
        initialSize: 1.3,
      });
      assert.strictEqual(s.model.part, 1);
      assert.strictEqual(s.model.size, 1.3);
      assert.isTrue(has(s.subscriptions, holdKey("usb")));
    }),
  );

  it.effect("says so when the browser has no microphone or blocks it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.subscription(holdKey(), TeleprompterMessage.RefusedMic());
      assert.deepStrictEqual(s.model.mic, { _tag: "Missing" });
      assert.deepStrictEqual(s.model.booth, { _tag: "Failed", message: MIC_BLOCKED });
      assert.isFalse(has(s.subscriptions, holdKey()));
      s.expectNone();
    }),
  );

  it.effect("asks again on Space after a failure, clears the message and counts in", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(inBooth({ _tag: "Failed", message: MIC_BLOCKED }, { mic: { _tag: "Missing" } }));
      s.send(space);
      assert.deepStrictEqual(s.model.mic, { _tag: "Asking", thenRecord: true });
      assert.isTrue(has(s.subscriptions, holdKey()));

      s.subscription(holdKey(), opened);
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 3 });
      assert.isTrue(has(s.subscriptions, countKey(2)));
    }),
  );

  it.effect("starts the take once the first answer arrives when Space comes too early", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.send(space);
      assert.deepStrictEqual(s.model.booth, { _tag: "Ready" });
      assert.deepStrictEqual(s.model.mic, { _tag: "Asking", thenRecord: true });

      s.subscription(holdKey(), opened);
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 3 });
    }),
  );

  it.effect("releases the old microphone, opens the one you pick and remembers it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(TeleprompterMessage.PickedMicrophone({ device: "usb" }));
      assert.deepStrictEqual(s.model.mic, { _tag: "Asking", thenRecord: false });
      assert.strictEqual(s.model.device, "usb");
      // The old key leaves, which closes its scope and lets go of that microphone.
      assert.isFalse(has(s.subscriptions, holdKey()));
      assert.isTrue(has(s.subscriptions, holdKey("usb")));
      s.expectExact(writePreference(Preference.mic, "usb")).resolve(
        WritePreference,
        Component.noop,
      );
    }),
  );

  it.effect("opens the camera with the microphone when you turn it on, and remembers it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(TeleprompterMessage.ToggledCamera({ checked: true }));
      assert.isTrue(s.model.camera);
      assert.deepStrictEqual(s.model.mic, { _tag: "Asking", thenRecord: false });
      // The microphone alone is let go, and both are held together.
      assert.isFalse(has(s.subscriptions, holdKey()));
      assert.isTrue(has(s.subscriptions, holdKey("", true)));
      s.expectExact(writePreference(Preference.camera, true)).resolve(
        WritePreference,
        Component.noop,
      );
    }),
  );

  it.effect("keeps the result on screen while a new microphone opens", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review).send(TeleprompterMessage.PickedMicrophone({ device: "usb" }));
      s.resolve(WritePreference, Component.noop).subscription(holdKey("usb"), opened);
      assert.deepStrictEqual(s.model.booth, review.booth);
    }),
  );

  it.effect("ignores a pick while a take runs", () =>
    Effect.gen(function* () {
      const recording = inBooth({ _tag: "Recording", elapsed: 1 });
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(recording).send(TeleprompterMessage.PickedMicrophone({ device: "usb" }));
      assert.deepStrictEqual(s.model, recording);
      s.expectNone();
    }),
  );
});

describe("counting in", () => {
  it.effect("counts 3, 2, 1 and then records with the draft's length of each sentence", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(space);
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 3 });
      assert.isTrue(has(s.subscriptions, countKey()));

      s.subscription(countKey(), ticked(0.65));
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 2 });
      s.subscription(countKey(), ticked(0.65));
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 1 });
      s.subscription(countKey(), ticked(0.65));
      assert.deepStrictEqual(s.model.booth, { _tag: "Recording", elapsed: 0 });
      assert.strictEqual(s.model.guide, 0);
      assert.isFalse(has(s.subscriptions, countKey()));
      assert.isTrue(has(s.subscriptions, clockKey()));
      assert.isTrue(has(s.subscriptions, followKey()));
      // FollowVoice paces its guess with these.
      assert.deepStrictEqual(props.parts[0]!.lines.map(draftSeconds), [2, 6 / 2.7]);
      s.expectExact(StartRecorder).resolve(
        StartRecorder,
        TeleprompterMessage.SucceededStartRecorder(),
      );
    }),
  );

  it.effect("stops the voice that plays before it counts in", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(TeleprompterMessage.ClickedHearPart()).send(space);
      assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
      assert.deepStrictEqual(namesOf(s.interrupted), namesOf([playLine(0)]));
    }),
  );

  it.effect("cannot be closed, moved or started again", () =>
    Effect.gen(function* () {
      const counting = inBooth({ _tag: "CountingDown", count: 2 });
      for (const message of [
        TeleprompterMessage.RequestedClose(),
        TeleprompterMessage.RequestedPart({ part: 1 }),
        space,
        TeleprompterMessage.RequestedPlayPart(),
      ]) {
        const s = (yield* Story.make(TeleprompterNoDeps, props)).given(counting).send(message);
        assert.deepStrictEqual(s.model, counting);
        assert.deepStrictEqual(s.pending, []);
        assert.deepStrictEqual(s.current.emitted, []);
      }
    }),
  );
});

describe("recording", () => {
  const recording = inBooth({ _tag: "Recording", elapsed: 0 }, { guide: 0 });

  it.effect("counts the seconds that passed", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(recording)
        .subscription(clockKey(), ticked(0.1))
        .subscription(clockKey(), ticked(0.25));
      assert.deepStrictEqual(s.model.booth, { _tag: "Recording", elapsed: 0.35 });
    }),
  );

  it.effect("stops on Space, then uploads the take for the part", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(recording).send(space);
      assert.deepStrictEqual(s.model.booth, { _tag: "Cutting" });
      assert.strictEqual(s.model.guide, -1);
      assert.deepStrictEqual(namesOf(s.interrupted), namesOf([]));
      s.expectExact(upload(0)).resolve(
        UploadTake,
        TeleprompterMessage.SucceededUploadTake({ results, state: CUT_STATE }),
      );
      s.emitted(TeleprompterEvents.Updated({ state: CUT_STATE }));
    }),
  );

  it.effect("stops the clock and the guide when the take stops", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(space);
      s.subscription(countKey(), ticked(0.65)).subscription(countKey(), ticked(0.65));
      s.subscription(countKey(), ticked(0.65));
      s.resolve(StartRecorder, TeleprompterMessage.SucceededStartRecorder()).send(space);
      assert.isFalse(has(s.subscriptions, clockKey()));
      assert.isFalse(has(s.subscriptions, followKey()));
      s.expectExact(upload(0)).resolve(
        UploadTake,
        TeleprompterMessage.FailedUploadTake({ message: "gone" }),
      );
    }),
  );

  it.effect("follows your voice, and moves the guide by hand without leaving the part", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(recording).subscription(followKey(), TeleprompterMessage.MovedGuide({ line: 1 }));
      assert.strictEqual(s.model.guide, 1);

      s.send(TeleprompterMessage.PressedNextLine());
      assert.strictEqual(s.model.guide, 1);
      s.resolve(JumpGuide.make({ to: 1 }), Component.noop);

      s.send(TeleprompterMessage.PressedPreviousLine());
      assert.strictEqual(s.model.guide, 0);
      s.resolve(JumpGuide.make({ to: 0 }), Component.noop);
    }),
  );

  it.effect("cannot be closed or moved to another part", () =>
    Effect.gen(function* () {
      for (const message of [
        TeleprompterMessage.RequestedClose(),
        TeleprompterMessage.RequestedPart({ part: 1 }),
      ]) {
        const s = (yield* Story.make(TeleprompterNoDeps, props)).given(recording).send(message);
        assert.deepStrictEqual(s.model, recording);
        assert.deepStrictEqual(s.pending, []);
        assert.deepStrictEqual(s.current.emitted, []);
      }
    }),
  );

  it.effect("says so and lets go of the microphone when the recorder cannot start", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.subscription(holdKey(), opened).send(space);
      s.subscription(countKey(), ticked(0.65)).subscription(countKey(), ticked(0.65));
      s.subscription(countKey(), ticked(0.65));
      s.resolve(StartRecorder, TeleprompterMessage.FailedStartRecorder());
      assert.deepStrictEqual(s.model.booth, { _tag: "Failed", message: MIC_LOST });
      assert.deepStrictEqual(s.model.mic, { _tag: "Missing" });
      assert.isFalse(has(s.subscriptions, clockKey()));
      assert.isFalse(has(s.subscriptions, holdKey()));
    }),
  );
});

describe("cutting the take", () => {
  const cutting = inBooth({ _tag: "Cutting" });

  it.effect("shows the result per sentence and hands the new state on", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(cutting).send(TeleprompterMessage.SucceededUploadTake({ results, state: CUT_STATE }));
      assert.deepStrictEqual(s.model.booth, { _tag: "Review", results });
      s.emitted(TeleprompterEvents.Updated({ state: CUT_STATE }));
    }),
  );

  it.effect("shows why when the upload fails, and records again on Space", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(cutting).send(
        TeleprompterMessage.FailedUploadTake({ message: "The server is gone" }),
      );
      assert.deepStrictEqual(s.model.booth, { _tag: "Failed", message: "The server is gone" });

      s.send(space);
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 3 });
    }),
  );

  it.effect("ignores an answer that arrives after it stopped waiting", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base)
        .send(TeleprompterMessage.SucceededUploadTake({ results, state: CUT_STATE }))
        .send(TeleprompterMessage.FailedUploadTake({ message: "late" }))
        .send(TeleprompterMessage.FailedStartRecorder());
      assert.deepStrictEqual(s.model, base);
      s.expectNone();
    }),
  );
});

describe("after a take", () => {
  it.effect("records the part again and forgets the old result", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review).send(TeleprompterMessage.ClickedRecord());
      assert.deepStrictEqual(s.model.booth, { _tag: "CountingDown", count: 3 });
      assert.isTrue(has(s.subscriptions, countKey(2)));
    }),
  );

  it.effect("stops a sentence that plays when the take is recorded again", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review)
        .send(TeleprompterMessage.ClickedSentence({ position: 0 }))
        .send(TeleprompterMessage.ClickedRecord());
      assert.deepStrictEqual(namesOf(s.interrupted), namesOf([playLine(0)]));
    }),
  );

  it.effect("discards the take and returns to the start", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review).send(TeleprompterMessage.RequestedDiscard()).expectExact(undo(0));

      const undone = { ...state, name: "before the take" };
      s.resolve(UndoTake, TeleprompterMessage.SucceededUndoTake({ state: undone }));
      assert.deepStrictEqual(s.model.booth, { _tag: "Ready" });
      s.emitted(TeleprompterEvents.Updated({ state: undone }));
    }),
  );

  it.effect("shows why when discarding fails", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review)
        .send(TeleprompterMessage.RequestedDiscard())
        .resolve(UndoTake, TeleprompterMessage.FailedUndoTake({ message: "No take to undo" }));
      assert.deepStrictEqual(s.model.booth, { _tag: "Failed", message: "No take to undo" });
    }),
  );

  it.effect("continues sentence recording without repeating an existing take", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given({ ...review, sentence: 0 }).send(TeleprompterMessage.RequestedKeep());
      assert.strictEqual(s.model.part, 1);
      assert.strictEqual(s.model.sentence, 0);
      s.given({ ...review, part: 1, sentence: 0 }).send(TeleprompterMessage.RequestedKeep());
      assert.strictEqual(s.model.part, 1);
      assert.strictEqual(s.model.sentence, 1);
    }),
  );

  it.effect("keeps the take and moves to the next part", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review).send(TeleprompterMessage.RequestedKeep());
      assert.deepStrictEqual(s.model, { ...review, part: 1, booth: { _tag: "Ready" } });
    }),
  );

  it.effect("keeps the take and asks to close after the last part", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given({ ...review, part: 1 }).send(TeleprompterMessage.RequestedKeep());
      s.emitted(TeleprompterEvents.RequestedClose());
    }),
  );

  it.effect("keeps and discards only from the result", () =>
    Effect.gen(function* () {
      for (const message of [
        TeleprompterMessage.RequestedKeep(),
        TeleprompterMessage.RequestedDiscard(),
      ]) {
        const s = (yield* Story.make(TeleprompterNoDeps, props)).given(base).send(message);
        assert.deepStrictEqual(s.pending, []);
        assert.deepStrictEqual(s.current.emitted, []);
      }
    }),
  );
});

describe("moving and closing", () => {
  it.effect("moves to another part and starts it fresh", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review).send(TeleprompterMessage.RequestedPart({ part: 1 }));
      assert.deepStrictEqual(s.model, { ...review, part: 1, booth: { _tag: "Ready" } });
    }),
  );

  it.effect("stays put past the first or the last part", () =>
    Effect.gen(function* () {
      for (const part of [-1, 2]) {
        const s = yield* Story.make(TeleprompterNoDeps, props);
        s.given(review).send(TeleprompterMessage.RequestedPart({ part }));
        assert.deepStrictEqual(s.model, review);
      }
    }),
  );

  it.effect("asks to close while it waits for you, also after a failure", () =>
    Effect.gen(function* () {
      for (const model of [base, review, inBooth({ _tag: "Failed", message: MIC_BLOCKED })]) {
        const s = yield* Story.make(TeleprompterNoDeps, props);
        s.given(model).send(TeleprompterMessage.RequestedClose());
        s.emitted(TeleprompterEvents.RequestedClose());
      }
    }),
  );
});

describe("listening", () => {
  const ended = TeleprompterMessage.CompletedPlayLine();

  it.effect("plays the part sentence after sentence and stops at the end", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(TeleprompterMessage.ClickedHearPart());
      assert.deepStrictEqual(s.model.playback, { _tag: "Playing", position: 0, through: true });

      s.resolve(playLine(0), ended);
      assert.deepStrictEqual(s.model.playback, { _tag: "Playing", position: 1, through: true });

      s.resolve(playLine(1), ended);
      assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("stops at the first sentence without a voice", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given({ ...base, part: 1 })
        .send(TeleprompterMessage.RequestedPlayPart())
        .resolve(playLine(2), ended);
      assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("stops the part on a second click, and starts it over on L", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(base).send(TeleprompterMessage.ClickedHearPart());
      s.send(TeleprompterMessage.ClickedHearPart());
      assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
      assert.deepStrictEqual(namesOf(s.interrupted), namesOf([playLine(0)]));

      s.send(TeleprompterMessage.RequestedPlayPart()).resolve(playLine(0), ended);
      s.send(TeleprompterMessage.RequestedPlayPart());
      assert.deepStrictEqual(s.model.playback, { _tag: "Playing", position: 0, through: true });
      assert.deepStrictEqual(namesOf(s.interrupted), namesOf([playLine(0), playLine(1)]));
      s.resolve(playLine(0), ended).resolve(playLine(1), ended);
    }),
  );

  it.effect("plays one sentence of the take and stops it on a second click", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review).send(TeleprompterMessage.ClickedSentence({ position: 1 }));
      assert.deepStrictEqual(s.model.playback, { _tag: "Playing", position: 1, through: false });
      s.expectExact(playLine(1));

      s.send(TeleprompterMessage.ClickedSentence({ position: 1 }));
      assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("falls silent after one sentence", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, props);
      s.given(review)
        .send(TeleprompterMessage.ClickedSentence({ position: 0 }))
        .resolve(playLine(0), ended);
      assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
      s.expectNone();
    }),
  );

  it.effect("stops the voice when you move to another part or discard", () =>
    Effect.gen(function* () {
      for (const message of [
        TeleprompterMessage.RequestedPart({ part: 1 }),
        TeleprompterMessage.RequestedDiscard(),
      ]) {
        const s = yield* Story.make(TeleprompterNoDeps, props);
        s.given(review).send(TeleprompterMessage.ClickedHearPart()).send(message);
        assert.deepStrictEqual(s.model.playback, { _tag: "Silent" });
        assert.deepStrictEqual(namesOf(s.interrupted), namesOf([playLine(0)]));
        if (message._tag === "RequestedDiscard")
          s.resolve(UndoTake, TeleprompterMessage.FailedUndoTake({ message: "none" }));
      }
    }),
  );
});

describe("the text size", () => {
  it.effect("grows and shrinks in steps within its limits and is remembered", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(TeleprompterNoDeps, { ...props, initialSize: 1.5 });
      s.send(TeleprompterMessage.RequestedLargerText());
      assert.strictEqual(s.model.size, 1.6);
      s.expectExact(writePreference(Preference.teleprompterSize, 1.6));
      s.resolve(WritePreference, Component.noop).send(TeleprompterMessage.RequestedLargerText());
      assert.strictEqual(s.model.size, 1.6);
      s.resolve(WritePreference, Component.noop).send(TeleprompterMessage.RequestedSmallerText());
      assert.strictEqual(s.model.size, 1.5);
      s.resolve(WritePreference, Component.noop);
    }),
  );
});
