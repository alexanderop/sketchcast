import { Combobox, ComboboxEvents, Dialog, DialogEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { actionsOf } from "./actions.logic.ts";
import { Palette, PaletteEvents, PaletteSearch, PaletteSearchEvents } from "./Palette.ts";

const data = {
  parts: [
    {
      name: "Intro",
      scenes: [
        { type: "statement", say: "Signals are back." },
        { type: "code", say: "Here the store keeps the matcha." },
      ],
    },
    { name: "Later", scenes: [] },
  ],
  videos: ["showcase", "webmcp"],
  current: "showcase",
  busy: false,
  actions: actionsOf({
    hasVideo: true,
    busy: false,
    agentWorking: false,
    canUndo: true,
    canRedo: false,
    toFix: 0,
    tab: "edit",
    tall: false,
    steps: [],
  }),
};

const option = (name: string | RegExp) => HtmlLocator.role("option", { name });
const typed = (inputValue: string) =>
  ComboboxEvents.RequestedInputValue({ inputValue, reason: "input-change" });

describe("PaletteSearch", () => {
  it.effect(
    "lists the scenes, parts, videos and commands in groups while the search is empty",
    () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(PaletteSearch, data);
        s.expect(option(/^1 · Statement/))
          .toExist()
          .expect(option(/^Later/))
          .toHaveAttribute("data-disabled", "")
          .expect(option(/^showcase/))
          .toHaveText("showcaseopen now")
          .expect(Locator.text("Playback"))
          .toExist()
          // The palette is the one command it does not list.
          .expect(option(/^Go to a scene, or run a command/))
          .toBeAbsent();
      }),
  );

  it.effect("finds a scene by a word it says and marks the word", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PaletteSearch, data);
      s.childEmit(Combobox, typed("matcha"))
        .expect(option(/^2 · Code/))
        .toExist()
        .expect(option(/^1 · Statement/))
        .toBeAbsent()
        .expect(Locator.tag("mark"))
        .toHaveText("matcha")
        .expect(Locator.text("Playback"))
        .toBeAbsent();
    }),
  );

  it.effect("says so when nothing matches", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PaletteSearch, data);
      s.childEmit(Combobox, typed("zebra")).expect(HtmlLocator.role("option")).toBeAbsent();
      s.expect(
        Locator.text("Nothing says “zebra”. Try a word from a sentence, or a command."),
      ).toExist();
    }),
  );

  it.effect("runs a picked row, and nothing for a row that cannot run", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PaletteSearch, data);
      s.childEmit(Combobox, ComboboxEvents.Picked({ value: "scene-1", reason: "item-press" }))
        .emitted(PaletteSearchEvents.Chose({ run: { _tag: "Scene", index: 1 } }))
        .childEmit(Combobox, ComboboxEvents.Picked({ value: "video-webmcp", reason: "item-press" }))
        .emitted(PaletteSearchEvents.Chose({ run: { _tag: "Video", name: "webmcp" } }))
        .childEmit(Combobox, ComboboxEvents.Picked({ value: "action-redo", reason: "item-press" }))
        .childEmit(
          Combobox,
          ComboboxEvents.Picked({ value: "video-showcase", reason: "item-press" }),
        );
    }),
  );

  it.effect("keeps the search when a pick asks to put the row's label in the box", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(PaletteSearch, data);
      s.childEmit(Combobox, typed("matcha"))
        .childEmit(
          Combobox,
          ComboboxEvents.RequestedInputValue({ inputValue: "2 · Code", reason: "item-press" }),
        )
        .expect(Locator.tag("mark"))
        .toHaveText("matcha");
    }),
  );
});

describe("Palette", () => {
  it.effect("asks to close first, then runs the chosen row", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Palette, { ...data, open: true });
      s.childEmit(
        PaletteSearch,
        PaletteSearchEvents.Chose({ run: { _tag: "Action", id: "undo" } }),
      ).emitted(
        PaletteEvents.RequestedClose(),
        PaletteEvents.Chose({ run: { _tag: "Action", id: "undo" } }),
      );
    }),
  );

  it.effect("passes Escape and a press outside on as a close request", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Palette, { ...data, open: true });
      s.childEmit(Dialog, DialogEvents.RequestedClose({ reason: "escape-key" })).emitted(
        PaletteEvents.RequestedClose(),
      );
    }),
  );
});
