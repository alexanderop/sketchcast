import { Component } from "@effect/ui";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { videoOf } from "../test/fixtures";
import { draftOf } from "./domain/Draft.ts";
import type { PartView } from "./domain/Editor.ts";
import { RightMenu, RightMenuEvents } from "./RightMenu.ts";
import { Preference, writePreference } from "./services/Preferences.ts";
import {
  FollowPlayhead,
  TimelineEvents,
  TimelineMessage,
  TimelineNoDeps,
  TimelineTracks,
  TimelineTracksEvents,
  TimelineTracksMessage,
  TrackSceneDrag,
  TrackScrub,
  type TimelineProps,
  type TimelineTracksProps,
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
      .expectMount(TrackScrub()),
  );

const tracks = (props: TimelineTracksProps) =>
  Effect.map(HtmlScene.make(TimelineTracks, props), (s) => s.expectMount(TrackSceneDrag()));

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

  it.effect("zooms in, stores the zoom, and stops at its smallest", () =>
    Effect.gen(function* () {
      const s = yield* started(propsOf(3));
      s.click(HtmlLocator.role("button", { name: "Zoom in" }))
        .expectExact(writePreference(Preference.zoom, 30))
        .resolve(writePreference(Preference.zoom, 30), Component.noop)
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
      // (500 - 40) / 12 seconds.
      s.mounted(FollowPlayhead, TimelineMessage.ResizedScroller({ width: 500 }))
        .click(HtmlLocator.role("button", { name: "fit" }))
        .expectExact(writePreference(Preference.zoom, 38))
        .resolve(writePreference(Preference.zoom, 38), Component.noop)
        .expectMount(FollowPlayhead({ time: 0, scale: 38, playing: false, scrubbing: false }));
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
        .emitted(TimelineEvents.ChoseMenuItem({ does: { _tag: "PlayFrom", scene: 1 } }));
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
        .expect(Locator.text("Sentence 1"))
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
