import { Component } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { Preference, WritePreference, writePreference } from "./services/Preferences.ts";
import { microphones, props, results, state } from "./Teleprompter.cases.ts";
import {
  DrawLevel,
  HoldFocus,
  JumpGuide,
  MIC_BLOCKED,
  PlayLine,
  ScrollIntoView,
  TeleprompterEvents,
  TeleprompterMessage,
  type TeleprompterModel,
  TeleprompterNoDeps,
  UndoTake,
} from "./Teleprompter.ts";

const model = (fields: Partial<TeleprompterModel>): TeleprompterModel => ({
  part: 0,
  device: "",
  camera: false,
  size: 1,
  take: 1,
  mic: { _tag: "Open" },
  devices: microphones,
  booth: { _tag: "Ready" },
  playback: { _tag: "Silent" },
  guide: -1,
  loudness: "good",
  ...fields,
});

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const booth = HtmlLocator.role("dialog");
const microphone = HtmlLocator.role("combobox", { name: "Microphone" });

// Every scene starts with the booth's two mounts running: the focus trap and the level meter.
const open = (fields: Partial<TeleprompterModel> = {}) =>
  Effect.gen(function* () {
    const s = yield* HtmlScene.make(TeleprompterNoDeps, props);
    s.given(model(fields)).expectMount(HoldFocus()).expectMount(DrawLevel());
    return s;
  });

describe("Teleprompter", () => {
  it.effect("names the booth after the part and shows its take number and sentences", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.expect(booth)
        .toHaveAccessibleName("Record part 1: The problem")
        .expect(booth)
        .toHaveAttributes({ "aria-modal": "true", class: "setup", style: "--size:1" })
        .expect(Locator.text("TAKE 02", { exact: true }))
        .toExist()
        .expect(Locator.text("Part 1 of 2 · The problem", { exact: true }))
        .toExist()
        .expect(Locator.attr("class", "sentence"))
        .toHaveCount(3)
        .expect(HtmlLocator.role("option"))
        .toHaveCount(7)
        .expect(HtmlLocator.role("meter", { name: "Input level" }))
        .toExist()
        .expect(Locator.text("Level is good.", { exact: true }))
        .toExist();
    }),
  );

  it.effect("waits for the microphone before it gives advice on the level", () =>
    Effect.gen(function* () {
      const s = yield* open({ mic: { _tag: "Asking", thenRecord: false } });
      s.expect(Locator.text("Waiting for the microphone…", { exact: true })).toExist();
    }),
  );

  it.effect("asks to close, moves to a part, and picks and remembers a microphone", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.click(button(/^Close/))
        .emitted(TeleprompterEvents.RequestedClose())
        .click(button("2The numbers"))
        .expect(Locator.text("Part 2 of 2 · The numbers", { exact: true }))
        .toExist()
        .expect(button("2The numbers"))
        .toHaveAttribute("class", "tab on")
        .change(microphone, "usb")
        .expectExact(writePreference(Preference.mic, "usb"))
        .resolve(WritePreference, Component.noop)
        .expect(Locator.text("Waiting for the microphone…", { exact: true }))
        .toExist();
    }),
  );

  it.effect("changes the text size with its buttons and remembers it", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.click(button("Larger text"))
        .resolve(WritePreference, Component.noop)
        .click(button("Larger text"))
        .resolve(WritePreference, Component.noop)
        .expect(booth)
        .toHaveAttribute("style", "--size:1.2")
        .click(button("Smaller text"))
        .expectExact(writePreference(Preference.teleprompterSize, 1.1))
        .resolve(WritePreference, Component.noop);
    }),
  );

  it.effect("plays the part before you record, and stops it on the same button", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.click(button(/^Hear this part/))
        .expectExact(PlayLine.make({ name: state.name, line: 0 }))
        .expect(button(/^Stop/))
        .toExist()
        .click(button(/^Stop/))
        .expectNone()
        .expect(button(/^Hear this part/))
        .toExist();
    }),
  );

  it.effect("counts in on Space, and holds every other control while it does", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.fireDocument("keydown", { key: " " })
        .expectDefaultPrevented()
        .expect(Locator.attr("aria-live", "assertive"))
        .toHaveText("3")
        .expect(booth)
        .toHaveAttribute("class", "countdown")
        .expect(button(/^Close/))
        .toBeDisabled()
        .expect(button("1The problem"))
        .toBeDisabled()
        .expect(microphone)
        .toBeDisabled()
        .fireDocument("keydown", { key: "Escape" })
        .expectIgnored();
    }),
  );

  it.effect("leaves a key pressed in the microphone list to the list", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.fireDocument("keydown", { key: " ", editable: true }).expectIgnored();
    }),
  );

  it.effect("answers its keys while it waits for you", () =>
    Effect.gen(function* () {
      const s = yield* open();
      s.fireDocument("keydown", { key: "ArrowRight" })
        .expect(Locator.text("Part 2 of 2 · The numbers", { exact: true }))
        .toExist()
        .fireDocument("keydown", { key: "ArrowLeft" })
        .fireDocument("keydown", { key: "=" })
        .resolve(WritePreference, Component.noop)
        .expect(booth)
        .toHaveAttribute("style", "--size:1.1")
        .fireDocument("keydown", { key: "l" })
        .expectExact(PlayLine.make({ name: state.name, line: 0 }))
        .fireDocument("keydown", { key: "Escape" })
        .emitted(TeleprompterEvents.RequestedClose())
        .fireDocument("keydown", { key: "ArrowDown" })
        .expectIgnored()
        .resolve(PlayLine, TeleprompterMessage.CompletedPlayLine())
        .resolve(PlayLine, TeleprompterMessage.CompletedPlayLine())
        .resolve(PlayLine, TeleprompterMessage.CompletedPlayLine());
    }),
  );

  it.effect("records with the clock, the target and the sentence you are on", () =>
    Effect.gen(function* () {
      const s = yield* open({ booth: { _tag: "Recording", elapsed: 4.25 }, guide: 1 });
      s.expectMount(ScrollIntoView())
        .expect(Locator.attr("aria-live", "polite"))
        .toHaveText("REC 4.3 s / about 11 s")
        .expect(booth)
        .toHaveAttribute("class", "recording")
        .expect(Locator.text("Space stop after the last sentence"))
        .toExist();
      const rows = s.all(Locator.attr("class", "row-line past"));
      assert.strictEqual(rows.length, 1);
      s.expect(Locator.attr("class", "row-line now"))
        .toHaveText(props.parts[0]!.lines[1]!.say)
        .fireDocument("keydown", { key: "ArrowDown" })
        .expectExact(JumpGuide.make({ to: 2 }))
        .resolve(JumpGuide, Component.noop)
        .expectMount(ScrollIntoView())
        .expect(Locator.attr("class", "row-line now"))
        .toHaveText(props.parts[0]!.lines[2]!.say);
    }),
  );

  it.effect("shows what the server found, and lets you hear, discard, redo or keep it", () =>
    Effect.gen(function* () {
      const s = yield* open({ booth: { _tag: "Review", results } });
      s.expect(Locator.text("1 of 3 sentences were not found. They keep their old voice."))
        .toExist()
        .expect(Locator.attr("class", "row-line lost"))
        .toHaveCount(1)
        .expect(Locator.text("not found", { exact: true }))
        .toExist()
        .expect(button("Play sentence 2"))
        .toBeAbsent()
        .click(button("Play sentence 3"))
        .expectExact(PlayLine.make({ name: state.name, line: 2 }))
        .expect(button("Play sentence 3"))
        .toHaveText("■")
        .click(button(/^Discard/))
        .expectExact(UndoTake.make({ name: state.name, part: 0 }))
        .resolve(UndoTake, TeleprompterMessage.FailedUndoTake({ message: "No take to undo" }))
        .expect(Locator.attr("class", "status bad"))
        .toHaveText("No take to undo");
    }),
  );

  it.effect("keeps the take and moves on, or finishes after the last part", () =>
    Effect.gen(function* () {
      const s = yield* open({ booth: { _tag: "Review", results } });
      s.click(button(/^Keep, next part/))
        .expect(Locator.text("Part 2 of 2 · The numbers", { exact: true }))
        .toExist()
        .given(model({ part: 1, booth: { _tag: "Review", results: [] } }))
        .expectMount(HoldFocus())
        .expectMount(DrawLevel())
        .click(button(/^Keep and finish/))
        .emitted(TeleprompterEvents.RequestedClose());
    }),
  );

  it.effect("shows why it failed", () =>
    Effect.gen(function* () {
      const s = yield* open({
        mic: { _tag: "Missing" },
        booth: { _tag: "Failed", message: MIC_BLOCKED },
      });
      s.expect(booth)
        .toHaveAttribute("class", "error")
        .expect(Locator.attr("class", "status bad"))
        .toHaveText(MIC_BLOCKED)
        .expect(button(/^Close/))
        .toBeDisabled(false);
    }),
  );
});
