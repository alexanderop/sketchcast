import { HtmlCommand } from "@effect/ui/html";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { outlineProps } from "./Outline.cases.ts";
import { OutlineEvents, type OutlineProps } from "./Outline.def.ts";
import { KeepSelectedInView, Outline } from "./Outline.ts";
import { RightMenu, RightMenuEvents } from "./RightMenu.ts";

const button = (name: string | RegExp) => HtmlLocator.role("button", { name });

const KeepSelected = (selected: number | null) => KeepSelectedInView({ selected });
const inPart = (part: number, locator: Locator.Locator) =>
  Locator.inside(Locator.attr("data-part", String(part)), locator);

const scene = (props: OutlineProps) => HtmlScene.make(Outline, props);

describe("Outline", () => {
  it.effect("highlights and seeks the timed word at the clip speed", () =>
    Effect.gen(function* () {
      const props = outlineProps({ selected: 0 });
      const lines = props.state.lines.map((line) =>
        line.index === 0
          ? {
              ...line,
              words: [
                { word: "Signals", at: 0 },
                { word: "are", at: 1 },
              ],
            }
          : line,
      );
      const s = yield* scene({
        ...props,
        state: { ...props.state, lines },
        activeLine: 0,
        wordTime: 4.5,
        voiceClips: [{ line: 0, start: 4, rate: 2 }],
      });
      s.expectMount(KeepSelected(0))
        .expect(button("are"))
        .toHaveAttribute("class", "spoken-word current")
        .click(button("are"))
        .emitted(OutlineEvents.RequestedWord({ line: 0, time: 4.5 }));
    }),
  );
  it.effect("asks to select a scene on a click or Enter", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 0 }));
      s.expectMount(KeepSelected(0))
        .click(Locator.attr("data-scene", "2"))
        .emitted(OutlineEvents.RequestedSelect({ scene: 2 }))
        .keydown(Locator.attr("data-scene", "1"), "Enter")
        .emitted(OutlineEvents.RequestedSelect({ scene: 1 }))
        .expect(Locator.attr("data-scene", "0"))
        .toHaveAttributes({ class: "scene on", "aria-pressed": "true" });
    }),
  );

  it.effect("moves, copies and deletes the selected scene with its tools", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 0 }));
      s.expectMount(KeepSelected(0))
        .expect(button("Move scene up"))
        .toBeDisabled()
        .click(button("Move scene down"))
        .emitted(OutlineEvents.RequestedMoveScene({ scene: 0, by: 1 }))
        .click(button("Copy scene"))
        .emitted(OutlineEvents.RequestedCopyScene({ scene: 0 }))
        .click(button("Delete scene"))
        .emitted(OutlineEvents.RequestedRemoveScene({ scene: 0 }));
    }),
  );

  it.effect("keeps a scene on Delete or Backspace when its card is not the selected one", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 1 }));
      s.expectMount(KeepSelected(1))
        .keydown(Locator.attr("data-scene", "2"), "Delete")
        .keydown(Locator.attr("data-scene", "0"), "Backspace")
        .props({ ...outlineProps({ selected: 1 }), agentWorking: true })
        .keydown(Locator.attr("data-scene", "1"), "Delete")
        .check(({ emitted }) => expect(emitted).toEqual([]));
    }),
  );

  it.effect("deletes the selected scene on Delete or Backspace on its own card", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 1 }));
      s.expectMount(KeepSelected(1))
        .keydown(Locator.attr("data-scene", "1"), "Backspace")
        .emitted(OutlineEvents.RequestedRemoveScene({ scene: 1 }))
        .keydown(Locator.attr("data-scene", "1"), "Delete")
        .emitted(OutlineEvents.RequestedRemoveScene({ scene: 1 }));
    }),
  );

  it.effect("listens to and records a part, but not while a job runs", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ playingPart: 1 }));
      s.expectMount(KeepSelected(null))
        .click(button("Listen"))
        .emitted(OutlineEvents.RequestedListen({ part: 0 }))
        .click(button("Stop"))
        .emitted(OutlineEvents.RequestedListen({ part: 1 }))
        .click(inPart(0, button("Record part")))
        .emitted(OutlineEvents.RequestedRecord({ part: 0 }))
        .props(outlineProps({ busy: true }))
        .expect(inPart(1, button("Listen")))
        .toBeDisabled()
        .expect(inPart(1, button("Record part")))
        .toBeDisabled();
    }),
  );

  it.effect("adds a scene of the kind picked at the end of the part", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ single: true }));
      s.expectMount(KeepSelected(null))
        .click(button("+ Scene"))
        .expect(button("Cancel"))
        .toExist()
        .click(button(/^Keyword/))
        .emitted(OutlineEvents.RequestedAddScene({ part: 0, at: 3, kind: 10 }))
        .expect(button("Cancel"))
        .toBeAbsent();
    }),
  );

  it.effect("shows an empty part, which can go while it has no scenes", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ empty: true }));
      s.expectMount(KeepSelected(null))
        .expect(Locator.text("No scenes in this part yet"))
        .toExist()
        .click(button("Delete part"))
        .emitted(OutlineEvents.RequestedRemovePart({ part: 2 }))
        .click(button("+ Part"))
        .emitted(OutlineEvents.RequestedAddPart({}));
    }),
  );

  it.effect("asks to rename a part once its name is changed", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({}));
      const name = HtmlLocator.role("textbox", { name: "Name of part 2" });
      s.expectMount(KeepSelected(null))
        .type(name, "Outro")
        .expect(name)
        .toHaveValue("Outro")
        .change(name, "Outro")
        .emitted(OutlineEvents.RequestedRenamePart({ part: 1, name: "Outro" }));
    }),
  );

  it.effect("marks a scene the check or the critic has notes about", () =>
    Effect.gen(function* () {
      const s = yield* scene(
        outlineProps({
          notes: [
            [],
            [
              { kind: "tip", text: "a" },
              { kind: "problem", text: "b" },
            ],
          ],
        }),
      );
      s.expectMount(KeepSelected(null))
        .expect(HtmlLocator.role("img", { name: "1 problem, 1 tip" }))
        .toHaveAttribute("class", "mark problem");
    }),
  );

  it.effect("a right-click selects the scene and opens its menu", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 0 }));
      s.expectMount(KeepSelected(0))
        .childEmit(RightMenu, RightMenuEvents.RequestedOpen({ target: "scene-2" }))
        .emitted(OutlineEvents.RequestedSelect({ scene: 2 }));
      // The menu shows what scene 3 offers, and keeps it while it closes.
      s.expect(Locator.text("3 · Keyword"))
        .toExist()
        .childEmit(RightMenu, RightMenuEvents.RequestedClose())
        .expect(Locator.text("3 · Keyword"))
        .toExist();
    }),
  );

  it.effect("does what the menu chose, and passes on what it does not do itself", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({}));
      const chose = (does: Parameters<typeof RightMenuEvents.Chose>[0]["does"]) =>
        RightMenuEvents.Chose({ does });
      s.expectMount(KeepSelected(null))
        .childEmit(RightMenu, chose({ _tag: "AddScene", part: 1, at: 0, kind: 2 }))
        .emitted(OutlineEvents.RequestedAddScene({ part: 1, at: 0, kind: 2 }))
        .childEmit(RightMenu, chose({ _tag: "MoveScene", scene: 1, by: -1 }))
        .emitted(OutlineEvents.RequestedMoveScene({ scene: 1, by: -1 }))
        .childEmit(RightMenu, chose({ _tag: "AddPart", after: 0 }))
        .emitted(OutlineEvents.RequestedAddPart({ after: 0 }))
        .childEmit(RightMenu, chose({ _tag: "RemovePart", part: 1 }))
        .emitted(OutlineEvents.RequestedRemovePart({ part: 1 }))
        .childEmit(RightMenu, chose({ _tag: "Ask", scene: 1, action: "Rewrite" }))
        .emitted(OutlineEvents.Chose({ does: { _tag: "Ask", scene: 1, action: "Rewrite" } }));
    }),
  );

  it.effect("Rename in the menu starts editing the part's name in place", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({}));
      s.expectMount(KeepSelected(null)).childEmit(
        RightMenu,
        RightMenuEvents.Chose({ does: { _tag: "RenamePart", part: 1 } }),
      );
      expect(s.current.emitted).toEqual([]);
      s.resolve(HtmlCommand.Focus, { found: true }).resolve(HtmlCommand.Select, { found: true });
    }),
  );

  it.effect("edits a sentence in place: Enter keeps it, Escape puts it back", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 0 }));
      const field = HtmlLocator.role("textbox", { name: "Sentence 2 of scene 4" });
      // One click selects the scene and opens the sentence together.
      s.expectMount(KeepSelected(0))
        .click(Locator.text("The view comes out."))
        .emitted(OutlineEvents.RequestedSelect({ scene: 3 }))
        .resolve(HtmlCommand.Focus, { found: true })
        .props(outlineProps({ selected: 3 }))
        .expectMount(KeepSelected(3))
        .expect(field)
        .toHaveValue("The view comes out.")
        .type(field, "The view comes out fast.")
        .keydown(field, "Enter")
        .emitted(
          OutlineEvents.RequestedEditSentence({
            scene: 3,
            sentence: 1,
            text: "The view comes out fast.",
          }),
        )
        .expect(field)
        .toBeAbsent()
        .click(Locator.text("State goes in."))
        .resolve(HtmlCommand.Focus, { found: true })
        .type(HtmlLocator.role("textbox", { name: "Sentence 1 of scene 4" }), "Gone")
        .keydown(HtmlLocator.role("textbox", { name: "Sentence 1 of scene 4" }), "Escape")
        .check(({ emitted }) => expect(emitted).toEqual([]))
        .expect(Locator.text("State goes in."))
        .toExist();
    }),
  );

  it.effect("keeps a typed sentence when the field loses the focus, and Backspace only types", () =>
    Effect.gen(function* () {
      const s = yield* scene(outlineProps({ selected: 0 }));
      const field = HtmlLocator.role("textbox", { name: "Sentence 1 of scene 1" });
      s.expectMount(KeepSelected(0))
        .click(Locator.text("Signals are back in Vue."))
        .resolve(HtmlCommand.Focus, { found: true })
        .keydown(field, "Backspace")
        .expectIgnored()
        .type(field, "Signals are back.")
        .blur(field)
        .emitted(
          OutlineEvents.RequestedEditSentence({ scene: 0, sentence: 0, text: "Signals are back." }),
        );
    }),
  );
});
