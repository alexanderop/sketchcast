import { Component } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { videoOf } from "../test/fixtures";
import { draftOf } from "./domain/Draft.ts";
import { stage } from "./ItemBars.cases.ts";
import { ItemBars, ItemBarsEvents } from "./ItemBars.ts";
import type { PartView } from "./domain/Editor.ts";
import { RightMenu, RightMenuEvents } from "./RightMenu.ts";
import { Preference, writePreference } from "./services/Preferences.ts";
import {
  TimelineEvents,
  TimelineMessage,
  TimelineTracksEvents,
  TimelineTracksMessage,
  type TimelineProps,
  type TimelineTracksProps,
} from "./Timeline.def.ts";
import {
  FollowPlayhead,
  HoverScene,
  TimelineNoDeps,
  TimelineTracks,
  TakeTransition,
  TrackMoveDrag,
  TrackSceneDrag,
  TrackScrub,
} from "./Timeline.ts";

// Every scene of the fixture is four seconds long; at 22 px a second, one scene is 88 px.
const PX = 22;

const tracksOf = (
  count: number,
  fields: Partial<TimelineTracksProps> = {},
): TimelineTracksProps => {
  const { state, program } = videoOf(count);
  return {
    state,
    program,
    scenes: draftOf(state.video).parts.flatMap((part) => part.scenes),
    peaks: [],
    scale: PX,
    ...fields,
  };
};

const propsOf = (count: number, fields: Partial<TimelineProps> = {}): TimelineProps => {
  const { scale: _scale, ...tracks } = tracksOf(count);
  return { ...tracks, time: 0, playing: false, initialZoom: PX, ...fields };
};

const started = (props: TimelineProps) =>
  Effect.map(HtmlScene.make(TimelineNoDeps, props), (s) =>
    s
      .expectMount(
        FollowPlayhead({
          time: props.time,
          scale: props.initialZoom,
          playing: false,
          scrubbing: false,
        }),
      )
      .expectMount(HoverScene())
      .expectMount(TrackScrub()),
  );

const tracks = (props: TimelineTracksProps) =>
  Effect.map(HtmlScene.make(TimelineTracks, props), (s) =>
    s
      .expectMount(TakeTransition())
      .expectMount(TrackSceneDrag())
      .expectMount(TrackMoveDrag({ scale: props.scale, words: [] })),
  );

const scene = (n: number) => HtmlLocator.role("button", { name: new RegExp(`^Scene ${n},`) });

const voiceClip = (line: number, src: string) => ({
  kind: "voice" as const,
  src,
  start: line * 4,
  length: 4,
  volume: 1,
  rate: 1,
  line,
});

const twoParts = (props: TimelineTracksProps) => {
  const partOf = (index: number, name: string, first: number, count: number): PartView => ({
    index,
    name,
    first,
    scenes: props.scenes.slice(first, first + count),
    lines: props.state.lines.slice(first, first + count),
    recorded: 0,
    seconds: count * 4,
  });
  return [partOf(0, "What we build", 0, 2), partOf(1, "Step by step", 2, 3)];
};

const nothingEmitted = ({ emitted }: { readonly emitted: ReadonlyArray<unknown> }) => {
  if (emitted.length !== 0) throw new Error(`expected no event, got ${JSON.stringify(emitted)}`);
};

describe("Timeline", () => {
  it.effect("a press in the ruler seeks, dragging keeps seeking, clamped to the video", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      s.mounted(TrackScrub, TimelineMessage.PressedRuler({ x: 5 * PX }))
        .emitted(TimelineEvents.RequestedSeek({ seconds: 5 }))
        .expectMount(FollowPlayhead({ time: 0, scale: PX, playing: false, scrubbing: true }))
        .mounted(TrackScrub, TimelineMessage.DraggedRuler({ x: 14 * PX }))
        .emitted(TimelineEvents.RequestedSeek({ seconds: 12 }))
        .mounted(TrackScrub, TimelineMessage.DraggedRuler({ x: -40 }))
        .emitted(TimelineEvents.RequestedSeek({ seconds: 0 }))
        .mounted(TrackScrub, TimelineMessage.ReleasedRuler())
        .expectMount(FollowPlayhead({ time: 0, scale: PX, playing: false, scrubbing: false }))
        .mounted(TrackScrub, TimelineMessage.DraggedRuler({ x: 3 * PX }))
        .check(nothingEmitted);
    }),
  );

  it.effect("the ? of the moves track asks for the help sheet", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      s.click(HtmlLocator.role("button", { name: "How moves work" })).emitted(
        TimelineEvents.RequestedHelp(),
      );
    }),
  );

  it.effect("zooms in, reports the zoom, and stops at its smallest", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      s.click(HtmlLocator.role("button", { name: "Zoom in" }))
        .emitted(TimelineEvents.Zoomed({ zoom: 30 }))
        // At 30 px a second the ruler marks every two seconds.
        .expect(Locator.text("0:02"))
        .toHaveStyle({ left: "60px" })
        .expectMount(FollowPlayhead({ time: 0, scale: 30, playing: false, scrubbing: false }));

      const smallest = yield* started(propsOf(3, { initialZoom: 6 }));
      smallest.click(HtmlLocator.role("button", { name: "Zoom out" })).expectNone();
    }),
  );

  it.effect("fits the whole video into the measured scroller", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      // (500 - 48) / 12 seconds. A fit is stored as 0, so it follows the next resize too.
      s.mounted(FollowPlayhead, TimelineMessage.ResizedScroller({ width: 500 }))
        .click(HtmlLocator.role("button", { name: "fit" }))
        .emitted(TimelineEvents.Zoomed({ zoom: 0 }))
        .expectMount(FollowPlayhead({ time: 0, scale: 37, playing: false, scrubbing: false }))
        .mounted(FollowPlayhead, TimelineMessage.ResizedScroller({ width: 1000 }))
        .expectMount(FollowPlayhead({ time: 0, scale: 79, playing: false, scrubbing: false }));
    }),
  );

  it.effect("marks a scene with a problem on the ruler, and a click selects that scene", () =>
    Effect.gen(function* () {
      const notes = [[], [{ kind: "problem" as const, text: "Too long" }], []];
      const s = yield* started(propsOf(3, { notes }));
      s.expect(HtmlLocator.role("button", { name: "Scene 2: 1 problem" }))
        .toHaveStyle({ left: `${4 * PX + 8}px` })
        .click(HtmlLocator.role("button", { name: "Scene 2: 1 problem" }))
        .emitted(TimelineEvents.RequestedSelectScene({ scene: 1 }));
    }),
  );

  it.effect("moves only the playhead when only the time changes", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      s.props((props) => ({ ...props, time: 2, playing: true }))
        .expectMount(FollowPlayhead({ time: 2, scale: PX, playing: true, scrubbing: false }))
        .expect(Locator.attr("class", "playhead"))
        .toHaveStyle({ left: `${2 * PX}px` })
        .expectLazyReused();
    }),
  );

  it.effect("passes on what the tracks ask for", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      s.childEmit(TimelineTracks, TimelineTracksEvents.RequestedSelectScene({ scene: 1 }))
        .emitted(TimelineEvents.RequestedSelectScene({ scene: 1 }))
        .childEmit(TimelineTracks, TimelineTracksEvents.RequestedSelectLine({ line: 2 }))
        .emitted(TimelineEvents.RequestedSelectLine({ line: 2 }))
        .childEmit(TimelineTracks, TimelineTracksEvents.RequestedReorder({ from: 0, before: 3 }))
        .emitted(TimelineEvents.RequestedReorder({ from: 0, before: 3 }))
        .childEmit(
          TimelineTracks,
          TimelineTracksEvents.ChoseMenuItem({ does: { _tag: "PlayFrom", scene: 1 } }),
        )
        .emitted(TimelineEvents.ChoseMenuItem({ does: { _tag: "PlayFrom", scene: 1 } }))
        .childEmit(TimelineTracks, TimelineTracksEvents.RequestedRemoveScene({ scene: 2 }))
        .emitted(TimelineEvents.RequestedRemoveScene({ scene: 2 }));
    }),
  );
});

describe("Timeline's item bars", () => {
  // Scene 2 of three is a canvas with three things.
  const withCanvas = (fields: Partial<TimelineProps> = {}) => {
    const props = propsOf(3, fields);
    const scenes = [...props.scenes];
    scenes[1] = stage;
    return { ...props, scenes, ...fields };
  };
  const fold = HtmlLocator.role("button", { name: "Fold the item bars" });
  const show = HtmlLocator.role("button", { name: "Show the item bars" });

  it.effect(
    "shows a row per thing of a selected canvas, and nothing for a scene without things",
    () =>
      Effect.gen(function* () {
        const s = yield* started(withCanvas({ selectedScene: 1 }));
        s.expect(Locator.text("Items"))
          .toExist()
          .expect(Locator.attr("data-c", "Timeline"))
          .toHaveStyle({ "--items": "minmax(clamp(20px, 100cqh - 190px, 54px), 54px)" })
          .expect(fold)
          .toHaveAttribute("aria-expanded", "true");

        const plain = yield* started(withCanvas({ selectedScene: 0 }));
        plain
          .expect(Locator.attr("data-c", "Timeline"))
          .toHaveStyle({ "--items": "0px" })
          .expect(Locator.text("Items"))
          .toBeAbsent();
      }),
  );

  it.effect("folds to one row and opens again, and stores the choice", () =>
    Effect.gen(function* () {
      const s = yield* started(withCanvas({ selectedScene: 1 }));
      s.click(fold)
        .expectExact(writePreference(Preference.itemsOpen, false))
        .resolve(writePreference(Preference.itemsOpen, false), Component.noop)
        .expect(Locator.attr("data-c", "Timeline"))
        .toHaveStyle({ "--items": "20px" })
        .expect(Locator.text("3 item bars folded"))
        .toExist()
        .click(show)
        .expectExact(writePreference(Preference.itemsOpen, true))
        .resolve(writePreference(Preference.itemsOpen, true), Component.noop);

      const folded = yield* started(withCanvas({ selectedScene: 1, initialItemsOpen: false }));
      folded.expect(show).toHaveAttribute("aria-expanded", "false");
    }),
  );

  it.effect("passes on what the bars ask for", () =>
    Effect.gen(function* () {
      const s = yield* started(withCanvas({ selectedScene: 1 }));
      s.childEmit(ItemBars, "items-1", ItemBarsEvents.Picked({ place: "item:word" }))
        .emitted(TimelineEvents.RequestedPick({ place: "item:word" }))
        .childEmit(ItemBars, "items-1", ItemBarsEvents.RequestedChange({ scene: 1, data: stage }))
        .emitted(TimelineEvents.RequestedChangeScene({ scene: 1, data: stage }));
    }),
  );
});

describe("TimelineTracks", () => {
  it.effect("names the scenes, marks the selected one and its notes", () =>
    Effect.gen(function* () {
      const s = yield* tracks(
        tracksOf(3, { selectedScene: 1, notes: [[], [{ kind: "problem", text: "Too long" }], []] }),
      );
      s.expect(HtmlLocator.role("button", { name: "Scene 2, statement, 1 problem" }))
        .toHaveAttribute("aria-pressed", "true")
        .expect(HtmlLocator.role("button", { name: "Scene 1, statement" }))
        .toHaveAttribute("aria-pressed", "false");
    }),
  );

  it.effect("a move is a chip in its own row: dropped later it asks for that moment", () =>
    Effect.gen(function* () {
      const scenes = [...tracksOf(3).scenes];
      scenes[1] = {
        type: "canvas",
        items: [{ id: "box", is: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
        steps: [{ say: "One.", moves: [{ on: "box", do: "enter", how: "fade", after: 0.5 }] }],
      };
      const s = yield* tracks(tracksOf(3, { scenes }));
      // Scene 2 starts at 4 s, and the move happens half a second into its sentence.
      s.expect(HtmlLocator.role("button", { name: "Move of box: fade" }))
        .toHaveStyle({ left: `${4.5 * PX}px` })
        .mounted(
          TrackMoveDrag,
          TimelineTracksMessage.DroppedMove({ scene: 1, step: 0, index: 0, seconds: 1.25 }),
        )
        .emitted(
          TimelineTracksEvents.RequestedMoveTiming({ scene: 1, step: 0, index: 0, after: 1.25 }),
        )
        // Its right edge was dragged: the transition takes that long now.
        .mounted(
          TrackMoveDrag,
          TimelineTracksMessage.DroppedMove({
            scene: 1,
            step: 0,
            index: 0,
            seconds: 0.5,
            length: 0.9,
          }),
        )
        .emitted(
          TimelineTracksEvents.RequestedMoveTiming({
            scene: 1,
            step: 0,
            index: 0,
            after: 0.5,
            length: 0.9,
          }),
        )
        .mounted(TrackMoveDrag, TimelineTracksMessage.ClickedMove({ scene: 1 }))
        .emitted(TimelineTracksEvents.RequestedSelectScene({ scene: 1 }));
    }),
  );

  it.effect("Delete or Backspace on a move chip asks to remove that move", () =>
    Effect.gen(function* () {
      const scenes = [...tracksOf(3).scenes];
      const go = (after: number) => ({ on: "box", do: "move", after, place: { x: 0.3 } });
      scenes[1] = {
        type: "canvas",
        items: [{ id: "box", is: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }],
        steps: [{ say: "One.", moves: [go(0.5), go(2)] }],
      };
      const chips = HtmlLocator.role("button", { name: "Move of box: move" });
      const chip = (index: number) => Locator.attr("data-index", String(index));
      const s = yield* tracks(tracksOf(3, { scenes }));
      // Two moves of one thing in one sentence are two chips.
      s.expect(chips)
        .toHaveCount(2)
        .keydown(chip(1), "Delete")
        .emitted(TimelineTracksEvents.RequestedRemoveMove({ scene: 1, step: 0, index: 1 }))
        .keydown(chip(0), "Backspace")
        .emitted(TimelineTracksEvents.RequestedRemoveMove({ scene: 1, step: 0, index: 0 }))
        .keydown(chip(0), "d")
        .expectIgnored()
        // The key waits while Claude changes the script.
        .props(tracksOf(3, { scenes, agentWorking: true }))
        .keydown(chip(0), "Delete")
        .check(nothingEmitted);
    }),
  );

  it.effect("a transition card dropped on a scene asks for that transition", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3));
      s.mounted(
        TakeTransition,
        TimelineTracksMessage.DroppedTransition({ scene: 2, into: "push" }),
      ).emitted(TimelineTracksEvents.RequestedTransition({ scene: 2, into: "push" }));
    }),
  );

  it.effect("a press and release on a scene without moving selects it", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3));
      s.mounted(TrackSceneDrag, TimelineTracksMessage.PressedScene({ scene: 1, x: 100 }))
        .mounted(TrackSceneDrag, TimelineTracksMessage.DraggedScene({ x: 104 }))
        .mounted(TrackSceneDrag, TimelineTracksMessage.ReleasedScene())
        .emitted(TimelineTracksEvents.RequestedSelectScene({ scene: 1 }));
    }),
  );

  it.effect("dragging a scene past another shows where it lands and reorders on release", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3));
      s.mounted(TrackSceneDrag, TimelineTracksMessage.PressedScene({ scene: 0, x: 40 }))
        // Past the middle of scene 3 (at 10 s): it lands at the end.
        .mounted(TrackSceneDrag, TimelineTracksMessage.DraggedScene({ x: 11 * PX }))
        .expect(scene(1))
        .toHaveAttribute("class", "scene statement dragged")
        .expect(Locator.attr("class", "drop"))
        .toHaveStyle({ left: `${12 * PX}px` })
        .mounted(TrackSceneDrag, TimelineTracksMessage.ReleasedScene())
        .emitted(TimelineTracksEvents.RequestedReorder({ from: 0, before: 3 }))
        .expect(Locator.attr("class", "drop"))
        .toBeAbsent();
    }),
  );

  it.effect("dropping a scene next to itself, or a cancelled drag, changes nothing", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3));
      s.mounted(TrackSceneDrag, TimelineTracksMessage.PressedScene({ scene: 1, x: 100 }))
        .mounted(TrackSceneDrag, TimelineTracksMessage.DraggedScene({ x: 120 }))
        .mounted(TrackSceneDrag, TimelineTracksMessage.ReleasedScene())
        .mounted(TrackSceneDrag, TimelineTracksMessage.PressedScene({ scene: 0, x: 40 }))
        .mounted(TrackSceneDrag, TimelineTracksMessage.DraggedScene({ x: 11 * PX }))
        .mounted(TrackSceneDrag, TimelineTracksMessage.CancelledScene())
        .mounted(TrackSceneDrag, TimelineTracksMessage.ReleasedScene())
        .check(nothingEmitted);
    }),
  );

  it.effect(
    "a click from the keyboard selects a scene; a pointer's click is left to the drag",
    () =>
      Effect.gen(function* () {
        const s = yield* tracks(tracksOf(3));
        s.fire(scene(3), "click", { button: 0, x: 0, y: 0, pointerId: -1, pointerType: "mouse" })
          .emitted(TimelineTracksEvents.RequestedSelectScene({ scene: 2 }))
          .fire(scene(3), "click", { button: 0, x: 9, y: 9, pointerId: 1, pointerType: "mouse" })
          .expectIgnored();
      }),
  );

  it.effect("Delete or Backspace on a scene that is not the selected one keeps it", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3, { selectedScene: 1 }));
      s.keydown(scene(3), "Delete")
        .keydown(scene(1), "Backspace")
        .keydown(scene(2), "d")
        .expectIgnored()
        .props(tracksOf(3, { selectedScene: 1, agentWorking: true }))
        .keydown(scene(2), "Delete")
        .check(nothingEmitted);
    }),
  );

  it.effect("Delete or Backspace on the selected scene's own button asks to delete it", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3, { selectedScene: 1 }));
      s.keydown(scene(2), "Delete")
        .emitted(TimelineTracksEvents.RequestedRemoveScene({ scene: 1 }))
        .keydown(scene(2), "Backspace")
        .emitted(TimelineTracksEvents.RequestedRemoveScene({ scene: 1 }));
    }),
  );

  it.effect("a click on a part selects its first scene, a click on a voice clip its sentence", () =>
    Effect.gen(function* () {
      const props = tracksOf(5);
      const program = { ...props.program!, clips: [voiceClip(0, "")] };
      const s = yield* tracks({ ...props, parts: twoParts(props), program, selectedScene: 3 });
      s.expect(HtmlLocator.role("button", { name: /^Part 2, Step by step/ }))
        .toHaveAttribute("aria-pressed", "true")
        .click(HtmlLocator.role("button", { name: /^Part 2,/ }))
        .emitted(TimelineTracksEvents.RequestedSelectScene({ scene: 2 }))
        .expect(Locator.text("no voice"))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Voice of sentence 1" }))
        .emitted(TimelineTracksEvents.RequestedSelectLine({ line: 0 }));
    }),
  );

  it.effect("a right-click on a scene selects it, opens its menu and passes on a choice", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3, { selectedScene: 0 }));
      s.childEmit(RightMenu, RightMenuEvents.RequestedOpen({ target: "scene-2" }))
        .emitted(TimelineTracksEvents.RequestedSelectScene({ scene: 2 }))
        .expect(Locator.text("Play from here"))
        .toExist()
        .childEmit(RightMenu, RightMenuEvents.Chose({ does: { _tag: "PlayFrom", scene: 2 } }))
        .emitted(TimelineTracksEvents.ChoseMenuItem({ does: { _tag: "PlayFrom", scene: 2 } }))
        .childEmit(RightMenu, RightMenuEvents.RequestedClose());
    }),
  );

  it.effect("a right-click on the selected scene opens its menu without selecting again", () =>
    Effect.gen(function* () {
      const s = yield* tracks(tracksOf(3, { selectedScene: 2 }));
      s.childEmit(RightMenu, RightMenuEvents.RequestedOpen({ target: "scene-2" }))
        .expect(Locator.text("Play from here"))
        .toExist()
        .check(nothingEmitted);
    }),
  );

  it.effect("a right-click on a voice clip without any voice opens nothing", () =>
    Effect.gen(function* () {
      const props = tracksOf(3);
      const program = { ...props.program!, clips: [voiceClip(0, "")] };
      const s = yield* tracks({ ...props, program });
      s.childEmit(RightMenu, RightMenuEvents.RequestedOpen({ target: "line-0" }))
        .expect(HtmlLocator.role("menu"))
        .toBeAbsent()
        .check(nothingEmitted);
    }),
  );

  it.effect("a right-click on a recorded clip selects its sentence and offers its versions", () =>
    Effect.gen(function* () {
      const props = tracksOf(3);
      const state = {
        ...props.state,
        lines: props.state.lines.map((line) =>
          line.index === 1
            ? { ...line, source: "recorded" as const, hasRecorded: true, hasAi: true }
            : line,
        ),
      };
      const program = { ...props.program!, clips: [voiceClip(1, "voice/1.mp3")] };
      const s = yield* tracks({ ...props, state, program, auditioning: "recorded" });
      s.childEmit(RightMenu, RightMenuEvents.RequestedOpen({ target: "line-1" }))
        .emitted(TimelineTracksEvents.RequestedSelectLine({ line: 1 }))
        .expect(Locator.text("Stop playing"))
        .toExist()
        .expect(Locator.text("Use the AI draft"))
        .toExist();
    }),
  );

  it.effect("a right-click on a part offers to listen, or to stop while it plays", () =>
    Effect.gen(function* () {
      const props = tracksOf(5);
      const s = yield* tracks({ ...props, parts: twoParts(props), playingPart: 1 });
      s.childEmit(RightMenu, RightMenuEvents.RequestedOpen({ target: "part-1" }))
        .expect(Locator.text("2 · Step by step"))
        .toExist()
        .expect(Locator.text("Stop"))
        .toExist()
        .check(nothingEmitted);
    }),
  );
});
