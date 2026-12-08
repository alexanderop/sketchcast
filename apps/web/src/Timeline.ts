// The docked timeline: parts, scene cards (drag to reorder), voice waveforms and sound effects
// under a ruler to scrub in. `time` moves on every frame while playing: only the playhead and the
// scroller's mount read it. The tracks under the right-click menu are a child (`TimelineTracks`)
// whose props leave `time` out, so such a frame skips it, and the ruler and sounds are `h.lazy`.
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { intoLength } from "@sketchcast/core/pace";

import { deletesFocusedScene } from "./actions.logic.ts";
import { isKeyName, KEYMAP } from "./keys.logic.ts";
import { markOf } from "./App.logic";
import { ItemBars, ROW } from "./ItemBars.ts";
import { timingOf } from "./Layers.logic.ts";
import { laneCount, placedChips, takesMoves, thingsOf, type PlacedChip } from "./Place.logic.ts";
import { SceneData } from "./domain/Draft.ts";
import { MenuDo, Note, PartView } from "./domain/Editor.ts";
import { Peaks, Program, VideoState } from "./domain/State.ts";
import { RightMenu, rightMenuOf } from "./RightMenu.ts";
import { SceneCard } from "./SceneCard.ts";
import {
  Preference,
  Preferences,
  WritePreference,
  writePreference,
} from "./services/Preferences.ts";
import {
  cutRoomOf,
  DOT_WIDTH,
  DOTS_BELOW,
  dropBefore,
  dropSecond,
  FIT,
  followScroll,
  itemsRow,
  minorTicksOf,
  moveKindIn,
  movesScene,
  partBlocks,
  partOfScene,
  sceneAt,
  scaleOf,
  snapOf,
  soundIconOf,
  soundMarkNameOf,
  soundMarksOf,
  spokenOf,
  stampOf,
  TAIL,
  targetKey,
  targetOf,
  ticksOf,
  timelineMenu,
  zoomedIn,
  zoomedOut,
  type PartBlock,
  type TimedWord,
} from "./Timeline.logic";
import { INTO } from "./Transitions.logic.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import "./Timeline.css";

// Wide enough for the longest head, "P Parts 13/13".
const HEAD = 112;

// What the tracks under the menu show: everything the timeline gets but the time.
const TrackFields = {
  state: VideoState,
  // The built video: scene times, voice clips and sound effects. Without it the tracks are empty.
  program: Schema.optional(Program),
  // The draft's scenes in order through all parts, drawn as the scene cards.
  scenes: Schema.Array(SceneData),
  // Waveforms by sentence index.
  peaks: Schema.Array(Peaks),
  selectedLine: Schema.optional(Schema.Number),
  selectedScene: Schema.optional(Schema.Number),
  // What the check and the critic say, by scene.
  notes: Schema.optional(Schema.Array(Schema.Array(Note))),
  parts: Schema.optional(Schema.Array(PartView)),
  // A slow job runs.
  busy: Schema.optional(Schema.Boolean),
  agentWorking: Schema.optional(Schema.Boolean),
  // The version of a sentence that plays now, and the part that plays now.
  auditioning: Schema.optional(Schema.Literals(["", "ai", "recorded"])),
  playingPart: Schema.optional(Schema.Number),
};

export const TimelineProps = Schema.Struct({
  ...TrackFields,
  // Seconds into the video where the playhead is. The owner moves it, on a seek request too.
  time: Schema.Number,
  playing: Schema.Boolean,
  // Pixels per second, as last stored (`Preference.zoom`), or 0 to fit the video to the
  // timeline's width. Read once; the Model owns it after.
  initialZoom: Schema.Number,
  // What is selected in the selected scene, as the field it names, such as `item:box`.
  picked: Schema.optional(Schema.String),
  // Whether the item bars are shown, as last stored (`Preference.itemsOpen`). Read once.
  initialItemsOpen: Schema.optional(Schema.Boolean),
});
export type TimelineProps = typeof TimelineProps.Type;

const TimelineModel = Schema.Struct({
  // Pixels per second, or 0 (`FIT`) to follow the scroller's width.
  scale: Schema.Number,
  tip: Schema.NullOr(Schema.String),
  // The scroller's width in pixels, once measured: "fit" zooms to it.
  room: Schema.NullOr(Schema.Number),
  // The playhead is being dragged in the ruler: the view does not follow it then.
  scrubbing: Schema.Boolean,
  // The item bars of the selected scene are shown, or folded to one row.
  itemsOpen: Schema.Boolean,
});
export type TimelineModel = typeof TimelineModel.Type;

// What the timeline asks of its owner. The tracks ask the same, and the timeline passes it on.
const requests = {
  RequestedSelectScene: { scene: Schema.Number },
  RequestedSelectLine: { line: Schema.Number },
  // Move scene `from` to just before scene `before` (the scene count puts it last).
  RequestedReorder: { from: Schema.Number, before: Schema.Number },
  // Delete or Backspace on the selected scene's own button.
  RequestedRemoveScene: { scene: Schema.Number },
  // An item of the right-click menu.
  ChoseMenuItem: { does: MenuDo },
  // A transition card was dropped on a scene.
  RequestedTransition: { scene: Schema.Number, into: Schema.String },
  // A move was dragged to another moment of its sentence: `after` seconds into it.
  RequestedMoveTiming: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    after: Schema.Number,
    // Set when its right edge was dragged: how long its transition takes now.
    length: Schema.optionalKey(Schema.Number),
  },
  // Delete or Backspace on a move chip.
  RequestedRemoveMove: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
};

export const TimelineEvents = UiSchema.TaggedEnum({
  // The owner owns `time`: it moves the playhead there.
  RequestedSeek: { seconds: Schema.Number },
  // A bar of the item bars was clicked: select its thing, `item:<id>` or `block:<id>`.
  RequestedPick: { place: Schema.String },
  // An end of an item bar was dragged: the scene at `scene` with its moves retimed.
  RequestedChangeScene: { scene: Schema.Number, data: SceneData },
  ...requests,
});
export type TimelineEvents = typeof TimelineEvents.Type;

export const TimelineTracksEvents = UiSchema.TaggedEnum(requests);
export type TimelineTracksEvents = typeof TimelineTracksEvents.Type;

export const TimelineMessage = UiSchema.TaggedEnum({
  ClickedZoomOut: {},
  ClickedZoomIn: {},
  ClickedFit: {},
  // A problem or tip marker on the ruler: select the scene it is about.
  ClickedNote: { scene: Schema.Number },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  ResizedScroller: { width: Schema.Number },
  ClickedItemsToggle: {},
  PickedItemBars: { place: Schema.String },
  RequestedChangeItemBars: { scene: Schema.Number, data: SceneData },
  // `x` is in pixels from the start of the tracks.
  PressedRuler: { x: Schema.Number },
  DraggedRuler: { x: Schema.Number },
  ReleasedRuler: {},
  RequestedSelectSceneTracks: { scene: Schema.Number },
  RequestedSelectLineTracks: { line: Schema.Number },
  RequestedReorderTracks: { from: Schema.Number, before: Schema.Number },
  RequestedRemoveSceneTracks: { scene: Schema.Number },
  ChoseMenuItemTracks: { does: MenuDo },
  RequestedTransitionTracks: { scene: Schema.Number, into: Schema.String },
  RequestedRemoveMoveTracks: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
  RequestedMoveTimingTracks: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    after: Schema.Number,
    // Set when its right edge was dragged: how long its transition takes now.
    length: Schema.optionalKey(Schema.Number),
  },
});
export type TimelineMessage = typeof TimelineMessage.Type;

export const TimelineTracksProps = Schema.Struct({
  ...TrackFields,
  // Pixels per second.
  scale: Schema.Number,
});
export type TimelineTracksProps = typeof TimelineTracksProps.Type;

// A scene being dragged: where it was pressed, how far it moved, and where it would land.
const Drag = Schema.Struct({
  from: Schema.Number,
  startX: Schema.Number,
  dx: Schema.Number,
  before: Schema.Number,
  // Past a few pixels it is a drag and no longer a click.
  moved: Schema.Boolean,
});
type Drag = typeof Drag.Type;

const TimelineTracksModel = Schema.Struct({
  drag: Schema.NullOr(Drag),
  menuOpen: Schema.Boolean,
  // What the menu was last opened on, as a target key: it stays while the menu closes.
  menuTarget: Schema.NullOr(Schema.String),
});
export type TimelineTracksModel = typeof TimelineTracksModel.Type;

export const TimelineTracksMessage = UiSchema.TaggedEnum({
  PressedScene: { scene: Schema.Number, x: Schema.Number },
  DraggedScene: { x: Schema.Number },
  ReleasedScene: {},
  CancelledScene: {},
  // Enter or Space on a scene card: the pointer selects on release instead (`TrackSceneDrag`).
  ClickedSceneWithKeyboard: { scene: Schema.Number },
  PressedDeleteOnScene: { scene: Schema.Number },
  ClickedPart: { scene: Schema.Number },
  ClickedClip: { line: Schema.Number },
  RequestedOpenMenu: { target: Schema.String },
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
  // A move chip was let go `seconds` from the start of its sentence, or only clicked.
  DroppedMove: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    seconds: Schema.Number,
    length: Schema.optionalKey(Schema.Number),
  },
  ClickedMove: { scene: Schema.Number },
  PressedDeleteOnMove: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
  DroppedTransition: { scene: Schema.Number, into: Schema.String },
});
export type TimelineTracksMessage = typeof TimelineTracksMessage.Type;

type H = Html.H<TimelineMessage>;

// Pointer work on the ruler: a press seeks, and dragging keeps seeking while the button is held.
export const TrackScrub = Mount.makeStream("TrackScrub", {}, (node: HTMLElement) =>
  Stream.callback<TimelineMessage>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let pressed = false;
        const xOf = (event: PointerEvent) => event.clientX - node.getBoundingClientRect().left;
        const down = (event: PointerEvent) => {
          // A marker on the ruler is a button of its own: it selects, it does not seek.
          if (event.target instanceof Element && event.target.closest("[data-note]")) return;
          event.preventDefault();
          pressed = true;
          node.setPointerCapture(event.pointerId);
          Queue.offerUnsafe(queue, TimelineMessage.PressedRuler({ x: xOf(event) }));
        };
        const move = (event: PointerEvent) => {
          if (pressed) Queue.offerUnsafe(queue, TimelineMessage.DraggedRuler({ x: xOf(event) }));
        };
        const up = () => {
          if (!pressed) return;
          pressed = false;
          Queue.offerUnsafe(queue, TimelineMessage.ReleasedRuler());
        };
        node.addEventListener("pointerdown", down);
        node.addEventListener("pointermove", move);
        node.addEventListener("pointerup", up);
        node.addEventListener("pointercancel", up);
        return () => {
          node.removeEventListener("pointerdown", down);
          node.removeEventListener("pointermove", move);
          node.removeEventListener("pointerup", up);
          node.removeEventListener("pointercancel", up);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

// A transition card dragged from the transitions panel lands on the scene under the pointer, which
// is marked while the card is over it. The first scene has nothing to come in from, so it takes none.
export const TakeTransition = Mount.makeStream("TakeTransition", {}, (node: HTMLElement) =>
  Stream.callback<TimelineTracksMessage>((queue) =>
    Effect.gen(function* () {
      let over: HTMLElement | undefined;
      const mark = (scene: HTMLElement | undefined) => {
        if (scene === over) return;
        over?.classList.remove("taking");
        scene?.classList.add("taking");
        over = scene;
      };
      const sceneOf = (event: DragEvent) => {
        if (!event.dataTransfer?.types.includes(INTO) || !(event.target instanceof Element)) return;
        const scene = event.target.closest<HTMLElement>(".scene[data-scene]") ?? undefined;
        return scene?.dataset["scene"] === "0" ? undefined : scene;
      };
      const hover = (event: DragEvent) => {
        const scene = sceneOf(event);
        mark(scene);
        if (scene) event.preventDefault();
      };
      const leave = () => mark(undefined);
      const drop = (event: DragEvent) => {
        const scene = sceneOf(event);
        mark(undefined);
        const into = event.dataTransfer?.getData(INTO);
        if (!scene || !into) return;
        event.preventDefault();
        Queue.offerUnsafe(
          queue,
          TimelineTracksMessage.DroppedTransition({ scene: Number(scene.dataset["scene"]), into }),
        );
      };
      // A drag called off with Escape, or let go somewhere else, sends no dragleave here. The card
      // that was dragged still hears that its drag ended, and it is in this document.
      const ended = () => mark(undefined);
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          node.addEventListener("dragover", hover);
          node.addEventListener("dragleave", leave);
          node.addEventListener("drop", drop);
          node.ownerDocument.addEventListener("dragend", ended);
        }),
        () =>
          Effect.sync(() => {
            node.removeEventListener("dragover", hover);
            node.removeEventListener("dragleave", leave);
            node.removeEventListener("drop", drop);
            node.ownerDocument.removeEventListener("dragend", ended);
          }),
      );
    }),
  ),
);

const TimedWordSchema = Schema.Struct({ word: Schema.String, at: Schema.Number });

// How close a dragged move comes to a spoken word, in pixels, before it snaps to it.
const SNAP_REACH = 10;

// Pointer work on the moves row: a chip follows the pointer inside its own sentence, and says
// where it was let go. The chip is moved here and not by the view, so a drag redraws nothing.
// Near a spoken word it snaps to the second the word starts, with a guide naming the word; Alt
// held drags freely.
export const TrackMoveDrag = Mount.makeStream(
  "TrackMoveDrag",
  { args: { scale: Schema.Number, words: Schema.Array(TimedWordSchema) } },
  (node: HTMLElement, args, changes) =>
    Stream.callback<TimelineTracksMessage>((queue) =>
      Effect.gen(function* () {
        let scale = args.scale;
        let words: ReadonlyArray<TimedWord> = args.words;
        const guide = node.ownerDocument.createElement("span");
        guide.className = "snap";
        guide.setAttribute("aria-hidden", "true");
        const showGuide = (word: TimedWord | undefined) => {
          if (word === undefined) return guide.remove();
          guide.style.left = `${word.at * scale}px`;
          guide.textContent = `“${word.word}”`;
          if (!guide.isConnected) node.append(guide);
        };
        // `grip` is set while the right edge is dragged: the chip then grows and stays in place.
        let held: { chip: HTMLElement; x: number; dx: number; grip: boolean } | undefined;
        // A transition takes a tenth of a second to three seconds.
        const lengthAt = (chip: HTMLElement, dx: number) =>
          Math.min(3, Math.max(0.1, number(chip, "length") + dx / scale));
        const number = (chip: HTMLElement, key: string) => Number(chip.dataset[key]);
        // How far the chip may go: back to the start of its sentence, on to its end.
        const within = (chip: HTMLElement, dx: number) =>
          Math.min(
            (number(chip, "until") - number(chip, "at")) * scale,
            Math.max((number(chip, "from") - number(chip, "at")) * scale, dx),
          );
        const down = (event: PointerEvent) => {
          if (event.button !== 0 || !(event.target instanceof Element)) return;
          const chip = event.target.closest<HTMLElement>("[data-move]");
          if (!chip) return;
          const grip = event.target.closest("[data-grip]") !== null;
          held = { chip, x: event.clientX, dx: 0, grip };
          chip.setPointerCapture(event.pointerId);
        };
        const move = (event: PointerEvent) => {
          if (!held) return;
          if (held.grip) {
            held.dx = event.clientX - held.x;
            held.chip.style.setProperty("--len", `${lengthAt(held.chip, held.dx) * scale}px`);
            return;
          }
          const dx = within(held.chip, event.clientX - held.x);
          const at = number(held.chip, "at");
          const snap = event.altKey
            ? undefined
            : snapOf(words, at + dx / scale, {
                from: number(held.chip, "from"),
                until: number(held.chip, "until"),
                reach: SNAP_REACH / scale,
              });
          held.dx = snap === undefined ? dx : (snap.at - at) * scale;
          showGuide(snap);
          held.chip.style.translate = `${held.dx}px 0`;
        };
        const up = () => {
          if (!held) return;
          const { chip, dx, grip } = held;
          held = undefined;
          showGuide(undefined);
          chip.style.translate = "";
          const place = { scene: number(chip, "scene") };
          const move = { ...place, step: number(chip, "step"), index: number(chip, "index") };
          const after = number(chip, "at") - number(chip, "from");
          Queue.offerUnsafe(
            queue,
            Math.abs(dx) < 3
              ? TimelineTracksMessage.ClickedMove(place)
              : grip
                ? TimelineTracksMessage.DroppedMove({
                    ...move,
                    seconds: after,
                    length: lengthAt(chip, dx),
                  })
                : TimelineTracksMessage.DroppedMove({ ...move, seconds: after + dx / scale }),
          );
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            node.addEventListener("pointerdown", down);
            node.addEventListener("pointermove", move);
            node.addEventListener("pointerup", up);
            node.addEventListener("pointercancel", up);
          }),
          () =>
            Effect.sync(() => {
              node.removeEventListener("pointerdown", down);
              node.removeEventListener("pointermove", move);
              node.removeEventListener("pointerup", up);
              node.removeEventListener("pointercancel", up);
            }),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            scale = next.scale;
            words = next.words;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// Whatever the pointer is over that belongs to a scene (its card, a move, a voice clip, a sound)
// lights up that scene's column through every row. It only changes a class, so nothing redraws.
export const HoverScene = Mount.makeStream("HoverScene", {}, (node: HTMLElement) =>
  Stream.callback<TimelineMessage>(() =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let hot: string | undefined;
        const light = (scene: string | undefined) => {
          if (scene === hot) return;
          node.querySelector(".col.hot")?.classList.remove("hot");
          if (scene !== undefined)
            node.querySelector(`.col[data-col="${scene}"]`)?.classList.add("hot");
          hot = scene;
        };
        const over = (event: PointerEvent) =>
          light(
            event.target instanceof Element
              ? event.target.closest<HTMLElement>("[data-scene]")?.dataset["scene"]
              : undefined,
          );
        const leave = () => light(undefined);
        node.addEventListener("pointerover", over);
        node.addEventListener("pointerleave", leave);
        return () => {
          node.removeEventListener("pointerover", over);
          node.removeEventListener("pointerleave", leave);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

// Pointer work on the scene track: a press on a scene card with the main button starts what is a
// click or a drag; `update` tells them apart. The card keeps the pointer until it is let go.
export const TrackSceneDrag = Mount.makeStream("TrackSceneDrag", {}, (node: HTMLElement) =>
  Stream.callback<TimelineTracksMessage>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let pressed = false;
        const xOf = (event: PointerEvent) => event.clientX - node.getBoundingClientRect().left;
        const down = (event: PointerEvent) => {
          // A right-click opens the menu; only the main button drags.
          if (event.button !== 0 || !(event.target instanceof Element)) return;
          const card = event.target.closest<HTMLElement>("[data-scene]");
          if (!card) return;
          pressed = true;
          card.setPointerCapture(event.pointerId);
          Queue.offerUnsafe(
            queue,
            TimelineTracksMessage.PressedScene({
              scene: Number(card.dataset.scene),
              x: xOf(event),
            }),
          );
        };
        const move = (event: PointerEvent) => {
          if (pressed)
            Queue.offerUnsafe(queue, TimelineTracksMessage.DraggedScene({ x: xOf(event) }));
        };
        const up = () => {
          if (!pressed) return;
          pressed = false;
          Queue.offerUnsafe(queue, TimelineTracksMessage.ReleasedScene());
        };
        const cancel = () => {
          if (!pressed) return;
          pressed = false;
          Queue.offerUnsafe(queue, TimelineTracksMessage.CancelledScene());
        };
        node.addEventListener("pointerdown", down);
        node.addEventListener("pointermove", move);
        node.addEventListener("pointerup", up);
        node.addEventListener("pointercancel", cancel);
        return () => {
          node.removeEventListener("pointerdown", down);
          node.removeEventListener("pointermove", move);
          node.removeEventListener("pointerup", up);
          node.removeEventListener("pointercancel", cancel);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

// The scroller follows the playhead when `time` changes, a page at a time while playing, but not
// while the ruler is being dragged. It reports its own width, which "fit" zooms to.
export const FollowPlayhead = Mount.makeStream(
  "FollowPlayhead",
  {
    args: {
      time: Schema.Number,
      scale: Schema.Number,
      playing: Schema.Boolean,
      scrubbing: Schema.Boolean,
    },
  },
  (node: HTMLElement, args, changes) =>
    Stream.callback<TimelineMessage>((queue) =>
      Effect.gen(function* () {
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            const observer = new ResizeObserver(() =>
              Queue.offerUnsafe(
                queue,
                TimelineMessage.ResizedScroller({ width: node.clientWidth }),
              ),
            );
            observer.observe(node);
            return observer;
          }),
          (observer) => Effect.sync(() => observer.disconnect()),
        );
        // Only a new time scrolls, as a zoom or a resize leaves the view where it is.
        let last = args.time;
        yield* Stream.runForEach(changes, ({ time, scale, playing, scrubbing }) =>
          Effect.sync(() => {
            if (time === last) return;
            last = time;
            if (scrubbing) return;
            const left = followScroll({
              x: time * scale,
              scrollLeft: node.scrollLeft,
              width: node.clientWidth,
              playing,
            });
            if (left !== undefined) node.scrollLeft = left;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

const recordedOf = (block: PartBlock) =>
  `${block.recorded} of ${block.total} ${block.total === 1 ? "sentence" : "sentences"} recorded`;
const voiceName = (source?: string) => (source === "recorded" ? "Your recording" : "AI draft");
const px = (value: number) => `${value}px`;

// The chips of the moves row, worked out once per program, draft and zoom: the timeline is drawn on
// every frame while it plays, and the tracks and the height of the row both need them.
let lastChips:
  | {
      program: Program | undefined;
      scenes: ReadonlyArray<SceneData>;
      scale: number;
      chips: ReadonlyArray<PlacedChip>;
    }
  | undefined;
const chipsOf = (program: Program | undefined, scenes: ReadonlyArray<SceneData>, scale: number) => {
  if (
    lastChips === undefined ||
    lastChips.program !== program ||
    lastChips.scenes !== scenes ||
    lastChips.scale !== scale
  )
    lastChips = {
      program,
      scenes,
      scale,
      chips: placedChips(program, scenes, scale, scale < DOTS_BELOW ? DOT_WIDTH : undefined),
    };
  return lastChips.chips;
};

// Every spoken word at its second, worked out once per program and lines, for snapping.
let lastWords:
  | {
      program: Program | undefined;
      lines: VideoState["lines"];
      words: ReadonlyArray<TimedWord>;
    }
  | undefined;
const wordsOf = (program: Program | undefined, lines: VideoState["lines"]) => {
  if (lastWords === undefined || lastWords.program !== program || lastWords.lines !== lines)
    lastWords = { program, lines, words: spokenOf(program, lines) };
  return lastWords.words;
};

// The height of the moves row: a row of chips each, as many as stand over each other. It gives
// up height down to two rows when the timeline is small, and scrolls then.
const movesRow = (chips: ReadonlyArray<PlacedChip>) =>
  `minmax(40px, ${laneCount(chips) * 18 + 4}px)`;

const blocksOf = (props: TimelineTracksProps) =>
  partBlocks(props.parts ?? [], props.state.scenes, props.program).filter(
    (block) => block.end > block.start,
  );

const menuOf = (props: TimelineTracksProps, key: string | null) => {
  const target = key === null ? undefined : targetOf(key);
  return target === undefined
    ? undefined
    : timelineMenu(target, {
        scenes: props.scenes,
        parts: props.parts ?? [],
        blocks: blocksOf(props),
        lines: props.state.lines,
        notes: props.notes ?? [],
        busy: props.busy === true,
        agentWorking: props.agentWorking === true,
        auditioning: props.auditioning ?? "",
        playingPart: props.playingPart,
      });
};

// The parts, scenes and voice rows, with the right-click menu over them. It renders when what it
// shows changes, not on every frame of playback.
export const TimelineTracks = Html.component({
  name: "TimelineTracks",
  restore: false,
  props: TimelineTracksProps,
  model: TimelineTracksModel,
  message: TimelineTracksMessage,
  events: TimelineTracksEvents,
}).make({
  init: () => ({ drag: null, menuOpen: false, menuTarget: null }),
  update: {
    PressedScene: ($, { scene, x }) =>
      $.evolve({ drag: { from: scene, startX: x, dx: 0, before: scene, moved: false } }),
    DraggedScene: ($, { x }) => {
      const drag = $.model.drag;
      if (drag === null) return $.model;
      const dx = x - drag.startX;
      return $.evolve({
        drag: {
          ...drag,
          dx,
          moved: drag.moved || Math.abs(dx) > 8,
          before: dropBefore($.props.program?.scenes ?? [], x / $.props.scale),
        },
      });
    },
    ReleasedScene: ($) => {
      const drag = $.model.drag;
      if (drag === null) return $.model;
      const step = $.evolve({ drag: null });
      if (!drag.moved)
        return step.emit(TimelineTracksEvents.RequestedSelectScene({ scene: drag.from }));
      return movesScene(drag.from, drag.before)
        ? step.emit(TimelineTracksEvents.RequestedReorder({ from: drag.from, before: drag.before }))
        : step;
    },
    CancelledScene: ($) => $.evolve({ drag: null }),
    ClickedSceneWithKeyboard: ($, { scene }) =>
      $.emit(TimelineTracksEvents.RequestedSelectScene({ scene })),
    PressedDeleteOnScene: ($, { scene }) =>
      deletesFocusedScene({
        index: scene,
        selected: $.props.selectedScene,
        total: $.props.scenes.length,
        agentWorking: $.props.agentWorking === true,
      })
        ? $.emit(TimelineTracksEvents.RequestedRemoveScene({ scene }))
        : $.model,
    ClickedPart: ($, { scene }) => $.emit(TimelineTracksEvents.RequestedSelectScene({ scene })),
    ClickedClip: ($, { line }) => $.emit(TimelineTracksEvents.RequestedSelectLine({ line })),
    // A right-click selects what it is on first, so the menu and the inspector agree. Where there
    // is nothing to offer, the menu stays closed.
    RequestedOpenMenu: ($, { target }) => {
      const at = targetOf(target);
      if (at === undefined || menuOf($.props, target) === undefined) return $.model;
      const step = $.evolve({ menuOpen: true, menuTarget: target });
      if (
        at.kind === "scene" &&
        ($.props.selectedScene !== at.index || $.props.selectedLine !== undefined)
      )
        return step.emit(TimelineTracksEvents.RequestedSelectScene({ scene: at.index }));
      if (at.kind === "line" && $.props.selectedLine !== at.index)
        return step.emit(TimelineTracksEvents.RequestedSelectLine({ line: at.index }));
      return step;
    },
    RequestedCloseMenu: ($) => $.evolve({ menuOpen: false }),
    ChoseMenuItem: ($, { does }) => $.emit(TimelineTracksEvents.ChoseMenuItem({ does })),
    DroppedMove: ($, { scene, step, index, seconds, length }) =>
      $.emit(
        TimelineTracksEvents.RequestedMoveTiming({
          scene,
          step,
          index,
          after: seconds,
          ...(length === undefined ? {} : { length }),
        }),
      ),
    ClickedMove: ($, { scene }) => $.emit(TimelineTracksEvents.RequestedSelectScene({ scene })),
    // The key waits while Claude changes the script, as it does on a scene.
    PressedDeleteOnMove: ($, { scene, step, index }) =>
      $.props.agentWorking === true
        ? $.model
        : $.emit(TimelineTracksEvents.RequestedRemoveMove({ scene, step, index })),
    DroppedTransition: ($, { scene, into }) =>
      $.emit(TimelineTracksEvents.RequestedTransition({ scene, into })),
  },
  view: (h, model) => {
    const props = h.props;
    const scale = props.scale;
    const blocks = blocksOf(props);
    const current = partOfScene(blocks, props.selectedScene);
    const list = props.program?.scenes ?? [];
    const drag = model.drag;
    const dropAt = drag?.moved ? dropSecond(list, drag.before) : undefined;
    const voices = (props.program?.clips ?? []).filter((clip) => clip.kind === "voice");
    // Zoomed out, a move is a diamond: a chip would be too narrow to read.
    const dots = scale < DOTS_BELOW;
    const lineOf = (index?: number) => (index === undefined ? undefined : props.state.lines[index]);
    return h.div
      .attr("data-c", "TimelineTracks")
      .onMount(TakeTransition())
      .children(
        RightMenu(h, {
          props: {
            open: model.menuOpen,
            menu: rightMenuOf(menuOf(props, model.menuTarget) ?? []),
          },
          onEmit: {
            RequestedOpen: ({ target }) => TimelineTracksMessage.RequestedOpenMenu({ target }),
            RequestedClose: () => TimelineTracksMessage.RequestedCloseMenu(),
            Chose: ({ does }) => TimelineTracksMessage.ChoseMenuItem({ does }),
          },
          view: (rightMenu) => {
            // A right-click lands on the target around a part, a scene or a clip button.
            // The button inside takes the focus, so the wrapper is no tab stop of its own.
            const target = (key: string) =>
              rightMenu.target(h.div.key(key).class("target").attr("tabindex", "-1"), key);
            return h.div.class("menu-area").children(
              h.div.class("lane", "p").children(
                blocks.map((block) => {
                  const done = block.total > 0 && block.recorded === block.total;
                  return target(targetKey({ kind: "part", index: block.index })).children(
                    h.button
                      .class("part", current === block.index && "on", done && "done")
                      .style({
                        left: px(block.start * scale),
                        width: px((block.end - block.start) * scale - 2),
                        "--recorded": `${block.total ? (block.recorded / block.total) * 100 : 0}%`,
                      })
                      .attr("title", `${block.index + 1} · ${block.name}: ${recordedOf(block)}`)
                      .attr(
                        "aria-label",
                        `Part ${block.index + 1}, ${block.name}, ${recordedOf(block)}`,
                      )
                      .attr("aria-pressed", String(current === block.index))
                      .attr("data-part", String(block.index))
                      .on("click", TimelineTracksMessage.ClickedPart({ scene: block.first }))
                      .children(
                        h.span.class("name").children(`${block.index + 1} · ${block.name}`),
                        h.span
                          .class("count")
                          .children(done ? "✓" : `${block.recorded}/${block.total}`),
                        // One mark per sentence, green once recorded.
                        h.span
                          .class("bits")
                          .attr("aria-hidden", "true")
                          .children(
                            Array.from({ length: block.total }, (_, k) =>
                              h.i.key(String(k)).class(k < block.recorded && "done"),
                            ),
                          ),
                      ),
                  );
                }),
              ),
              h.div
                .class("lane", "v")
                .onMount(TrackSceneDrag())
                .children(
                  list.map((scene, i) => {
                    const mark = markOf(props.notes?.[i]);
                    const dragged = drag !== null && drag.moved && drag.from === i;
                    const data = props.scenes[i];
                    return (
                      target(targetKey({ kind: "scene", index: i }))
                        // On the target, so the menu's own keys on it still work.
                        .on("keydown", ({ key }) =>
                          isKeyName(KEYMAP.timeline.delete, key)
                            ? TimelineTracksMessage.PressedDeleteOnScene({ scene: i })
                            : undefined,
                        )
                        .children(
                          h.button
                            .class(
                              "scene",
                              scene.type,
                              props.selectedScene === i && "on",
                              dragged && "dragged",
                            )
                            .style({
                              left: px(scene.start * scale),
                              width: px(scene.duration * scale - 2),
                              translate: dragged ? `${drag.dx}px 0` : undefined,
                              // Half of the transition and its badge over its left edge, which its
                              // insides keep clear of, so the badge covers no picture and no words.
                              "--in":
                                i > 0 && typeof data?.["into"] === "string"
                                  ? px(cutRoomOf(data["into"], intoLength(data["into"]), scale))
                                  : undefined,
                              // And of the next scene's transition over its right edge.
                              "--out": (() => {
                                const next = props.scenes[i + 1]?.["into"];
                                return typeof next === "string"
                                  ? px(cutRoomOf(next, intoLength(next), scale))
                                  : undefined;
                              })(),
                            })
                            .attr(
                              "aria-label",
                              [`Scene ${i + 1}, ${scene.type}`, mark?.label]
                                .filter(Boolean)
                                .join(", "),
                            )
                            .attr("aria-pressed", String(props.selectedScene === i))
                            .attr("data-scene", String(i))
                            .attr(
                              "title",
                              "Click to select. Drag sideways to reorder. Right-click for more.",
                            )
                            // A keydown handler here would keep Shift+F10 from the menu's target around it, so
                            // the keyboard selects through the button's own click, which has no pointer.
                            .on("click", ({ pointerId }) =>
                              pointerId === -1
                                ? TimelineTracksMessage.ClickedSceneWithKeyboard({ scene: i })
                                : undefined,
                            )
                            .children(
                              // A 16:9 picture of the scene, then its first sentence in the room left.
                              h.span
                                .class("thumb")
                                .children(
                                  data && SceneCard(h, { name: props.state.name, scene: data }),
                                ),
                              h.span
                                .class("say")
                                .children(
                                  props.state.lines.find((line) => line.scene === i)?.say ?? "",
                                ),
                              h.span
                                .class("tag")
                                .children(
                                  String(i + 1),
                                  mark &&
                                    h.i
                                      .class("mark", mark.kind)
                                      .attr("title", mark.label)
                                      .attr("aria-hidden", "true"),
                                ),
                            ),
                        )
                    );
                  }),
                  // A transition stands over the cut it eases, as long as it takes.
                  list.map((scene, i) => {
                    const into = props.scenes[i]?.["into"];
                    return (
                      i > 0 &&
                      typeof into === "string" &&
                      h.span
                        .key(`into-${i}`)
                        .class("wedge")
                        .style({
                          left: px(scene.start * scale),
                          width: px(Math.max(16, intoLength(into) * scale)),
                        })
                        .attr("title", `Scene ${i + 1} comes in with a ${into}`)
                        .children(h.i(into))
                    );
                  }),
                  dropAt !== undefined && h.span.class("drop").style({ left: px(dropAt * scale) }),
                ),
              h.div
                .class("lane", "m", dots && "dots")
                .onMount(TrackMoveDrag({ scale, words: wordsOf(props.program, props.state.lines) }))
                .children(
                  chipsOf(props.program, props.scenes, scale).map((chip) =>
                    h.button
                      .key(`${chip.scene}-${chip.step}-${chip.index}`)
                      .attr("type", "button")
                      .class(
                        "move",
                        chip.does,
                        `k-${moveKindIn(props.scenes[chip.scene], chip)}`,
                        dots && "dot",
                        props.selectedScene === chip.scene && "on",
                      )
                      .style({
                        left: px(chip.at * scale),
                        top: px(2 + chip.lane * 18),
                        "--len": px(chip.length * scale),
                      })
                      .attrs({
                        "data-move": "",
                        "data-length": String(chip.length),
                        "data-scene": String(chip.scene),
                        "data-step": String(chip.step),
                        "data-index": String(chip.index),
                        "data-at": String(chip.at),
                        "data-from": String(chip.from),
                        "data-until": String(chip.until),
                      })
                      .attr(
                        "title",
                        `${chip.on}: ${chip.does}, ${(chip.at - chip.from).toFixed(2)} s into its sentence, ${chip.length.toFixed(2)} s long. Drag sideways to change when it happens${chip.paced ? ", or its right edge to change how long it takes" : ""}. Click it and press Delete to remove it.`,
                      )
                      .on("keydown", ({ key }) =>
                        isKeyName(KEYMAP.timeline.delete, key)
                          ? TimelineTracksMessage.PressedDeleteOnMove({
                              scene: chip.scene,
                              step: chip.step,
                              index: chip.index,
                            })
                          : undefined,
                      )
                      .attr("aria-label", `Move of ${chip.on}: ${chip.does}`)
                      .children(
                        dots
                          ? h.i.class("ramp")
                          : [
                              h.b(chip.does),
                              ` ${chip.on}`,
                              chip.paced && h.i.class("grip").attr("data-grip", ""),
                            ],
                      ),
                  ),
                ),
              h.div.class("lane", "a").children(
                voices.map((clip, i) => {
                  const line = lineOf(clip.line);
                  const wave =
                    clip.line === undefined
                      ? undefined
                      : line?.source === "recorded"
                        ? props.peaks[clip.line]?.recorded
                        : props.peaks[clip.line]?.ai;
                  const on = props.selectedLine !== undefined && props.selectedLine === clip.line;
                  const button = h.button
                    .class(
                      "clip",
                      clip.src ? (line?.source ?? "ai") : "none",
                      on && "on",
                      line?.hasAi === true && line.hasRecorded && "both",
                    )
                    .style({
                      left: px(clip.start * scale),
                      width: px(Math.max(6, clip.length * scale)),
                    })
                    .attr(
                      "title",
                      clip.src ? `${voiceName(line?.source)}: ${line?.say}` : line?.say,
                    )
                    .attr(
                      "aria-label",
                      [
                        `Voice of sentence ${(clip.line ?? 0) + 1}`,
                        clip.src && voiceName(line?.source),
                      ]
                        .filter(Boolean)
                        .join(", "),
                    )
                    .attr("aria-pressed", String(on))
                    .attr("data-line", clip.line === undefined ? undefined : String(clip.line))
                    .attr("data-scene", line === undefined ? undefined : String(line.scene))
                    .on("click", () =>
                      clip.line === undefined
                        ? undefined
                        : TimelineTracksMessage.ClickedClip({ line: clip.line }),
                    )
                    .children(
                      clip.src
                        ? h.svg
                            .attrs({
                              viewBox: "0 0 48 20",
                              preserveAspectRatio: "none",
                              "aria-hidden": "true",
                            })
                            .children(
                              (wave ?? []).map((peak, bucket) =>
                                h.rect.key(String(bucket)).attrs({
                                  x: String(bucket + 0.15),
                                  y: String(10 - Math.max(0.4, peak * 9.5)),
                                  width: "0.7",
                                  height: String(Math.max(0.8, peak * 19)),
                                }),
                              ),
                            )
                        : h.span.class("novoice").children("no voice"),
                    );
                  return clip.line === undefined
                    ? h.div.key(`clip-${i}`).class("target").children(button)
                    : target(targetKey({ kind: "line", index: clip.line })).children(button);
                }),
              ),
              rightMenu.popup(h),
            );
          },
        }),
      );
  },
});

// The ruler, columns and sound row do not depend on the time, so they are `h.lazy`, each named by
// its first argument. The ruler has a tick per second between labels, and a marker where the
// check or the critic has something to say about a scene: a marker selects that scene.
const Ruler = (
  h: H,
  _row: "ruler",
  total: number,
  scale: number,
  program: Program | undefined,
  notes: ReadonlyArray<ReadonlyArray<Note>> | undefined,
) =>
  h.div
    .class("ruler")
    .onMount(TrackScrub())
    .children(
      minorTicksOf(scale, total).map((tick) =>
        h.span
          .key(`m${tick}`)
          .class("mtick")
          .style({ left: px(tick * scale) }),
      ),
      ticksOf(scale, total).map((tick) =>
        h.span
          .key(String(tick))
          .class("tick")
          .style({ left: px(tick * scale) })
          .children(stampOf(tick)),
      ),
      (program?.scenes ?? []).map((scene, i) => {
        const mark = markOf(notes?.[i]);
        return (
          mark &&
          h.button
            .key(`note-${i}`)
            .attr("type", "button")
            .class("note", mark.kind)
            .attr("data-note", "")
            .attr("data-scene", String(i))
            .style({ left: px(scene.start * scale + 8) })
            .attr("title", `Scene ${i + 1}: ${mark.label}`)
            .attr("aria-label", `Scene ${i + 1}: ${mark.label}`)
            .on("click", TimelineMessage.ClickedNote({ scene: i }))
        );
      }),
    );

// The scenes as columns behind every row: every other one a shade lighter, the selected one lit.
const Columns = (
  h: H,
  _row: "columns",
  program: Program | undefined,
  scale: number,
  selected: number | undefined,
) =>
  h.div
    .class("columns")
    .attr("aria-hidden", "true")
    .children(
      (program?.scenes ?? []).map((scene, i) =>
        h.span
          .key(String(i))
          .class("col", i % 2 === 1 && "alt", selected === i && "on")
          .attr("data-col", String(i))
          .style({ left: px(scene.start * scale), width: px(scene.duration * scale) }),
      ),
    );

// Sounds that would cover each other at this zoom share one mark, with their count on it.
const SoundLane = (h: H, _row: "sound", program: Program | undefined, scale: number) =>
  h.div.class("lane", "s").children(
    soundMarksOf(
      (program?.clips ?? []).flatMap((clip) =>
        clip.kind === "sound" ? [{ start: clip.start, src: clip.src }] : [],
      ),
      scale,
    ).map((mark, i) =>
      h.span
        .key(String(i))
        .class("sound", mark.srcs.length > 1 && "many")
        .style({ left: px(mark.start * scale) })
        .attr("data-scene", String(sceneAt(program?.scenes ?? [], mark.start)))
        .attr("title", soundMarkNameOf(mark))
        .children(
          soundIconOf(mark.srcs[0] ?? ""),
          mark.srcs.length > 1 &&
            h.b.attr("aria-hidden", "true").children(String(mark.srcs.length)),
        ),
    ),
  );

// The selected scene's things and the times of its sentences, when it has things to show bars for.
const itemsOf = (props: TimelineProps) => {
  const index = props.selectedScene;
  const scene = index === undefined ? undefined : props.scenes[index];
  if (index === undefined || scene === undefined || !takesMoves(scene)) return undefined;
  const count = thingsOf(scene).length;
  const timing = timingOf(props.program ?? null, props.scenes, index);
  return count === 0 || timing === undefined ? undefined : { index, scene, count, timing };
};

// What the moves row's colours and shapes say, on its head.
const MOVES_LEGEND =
  "Moves. Blue diamond: comes in. Teal: changes, moves or morphs. Violet: swaps for another. Grey hollow diamond: goes away. Zoomed in, each is a chip with its name.";

const Heads = (
  h: H,
  tip: string | null,
  items: { count: number; open: boolean } | undefined,
  recorded: { done: number; total: number },
) => {
  const zoom = (key: string, text: string, label: string | undefined, message: TimelineMessage) =>
    Tip(
      h,
      h.button
        .class("mini")
        .attr("aria-label", label)
        .on("click", message)
        .children(key === "zoomOut" ? "−" : key === "zoomIn" ? "+" : "fit"),
      {
        key,
        text,
        describes: label === undefined,
        open: tip === key,
        onRequestedOpen: TimelineMessage.RequestedOpenTip({ key }),
        onRequestedClose: TimelineMessage.RequestedCloseTip({ key }),
      },
    );
  return h.div
    .class("heads")
    .style({ width: px(HEAD) })
    .children(
      h.div
        .class("corner")
        .children(
          zoom("zoomOut", "Zoom out", "Zoom out", TimelineMessage.ClickedZoomOut()),
          zoom("fit", "Show the whole video", undefined, TimelineMessage.ClickedFit()),
          zoom("zoomIn", "Zoom in", "Zoom in", TimelineMessage.ClickedZoomIn()),
        ),
      h.div.class("head", "p").children(
        h.b("P"),
        " Parts",
        recorded.total > 0 &&
          h.span
            .class("sum", recorded.done === recorded.total && "done")
            .attr("title", `${recorded.done} of ${recorded.total} sentences recorded`)
            .children(`${recorded.done}/${recorded.total}`),
      ),
      h.div.class("head", "v").children(h.b("V1"), " Scenes"),
      h.div.class("head", "m").attr("title", MOVES_LEGEND).children(h.b("M"), " Moves", h.i("?")),
      // Always there, so every head keeps its row; without things it has no height.
      h.div.class("head", "i", items === undefined && "none").children(
        items && h.b("I"),
        items && " Items",
        items &&
          h.button
            .class("mini", "fold")
            .attr("type", "button")
            .attr("aria-expanded", String(items.open))
            .attr("aria-label", items.open ? "Fold the item bars" : "Show the item bars")
            .attr(
              "title",
              items.open
                ? "Fold the item bars of this scene"
                : `Show a bar for each of the ${items.count} things of this scene`,
            )
            .on("click", TimelineMessage.ClickedItemsToggle())
            .children(items.open ? "▾" : "▸"),
      ),
      h.div
        .class("head", "a")
        .children(
          h.b("A1"),
          " Voice",
          h.span
            .class("legend")
            .attr("aria-hidden", "true")
            .children(
              h.i.class("key", "you").attr("title", "Your recording"),
              h.i.class("key", "ai").attr("title", "AI draft"),
            ),
        ),
      h.div.class("head", "s").children(h.b("A2"), " Sound"),
    );
};

const secondsAt = (scale: number, props: TimelineProps, x: number) =>
  Math.min(props.program?.total ?? 0, Math.max(0, x / scale));

export const TimelineNoDeps = Html.component({
  name: "Timeline",
  restore: false,
  props: TimelineProps,
  model: TimelineModel,
  message: TimelineMessage,
  events: TimelineEvents,
}).make({
  init: ($) => ({
    scale: $.props.initialZoom,
    tip: null,
    room: null,
    scrubbing: false,
    itemsOpen: $.props.initialItemsOpen ?? true,
  }),
  update: ($, message) => {
    const zoomTo = (scale: number) =>
      scale === $.model.scale
        ? $.model
        : $.evolve({ scale }).run(writePreference(Preference.zoom, scale));
    // The zoom the timeline is drawn at: a fit follows the scroller's width.
    const shown = scaleOf($.model.scale, $.model.room, $.props.program?.total ?? 0);
    return TimelineMessage.match(message, {
      ClickedZoomOut: () => zoomTo(zoomedOut(shown)),
      ClickedZoomIn: () => zoomTo(zoomedIn(shown)),
      ClickedFit: () => zoomTo(FIT),
      ClickedNote: ({ scene }) => $.emit(TimelineEvents.RequestedSelectScene({ scene })),
      RequestedOpenTip: ({ key }) => $.evolve({ tip: key }),
      RequestedCloseTip: ({ key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
      ResizedScroller: ({ width }) => $.evolve({ room: width }),
      ClickedItemsToggle: () => {
        const itemsOpen = !$.model.itemsOpen;
        return $.evolve({ itemsOpen }).run(writePreference(Preference.itemsOpen, itemsOpen));
      },
      PickedItemBars: ({ place }) => $.emit(TimelineEvents.RequestedPick({ place })),
      RequestedChangeItemBars: ({ scene, data }) =>
        $.emit(TimelineEvents.RequestedChangeScene({ scene, data })),
      PressedRuler: ({ x }) =>
        $.evolve({ scrubbing: true }).emit(
          TimelineEvents.RequestedSeek({ seconds: secondsAt(shown, $.props, x) }),
        ),
      DraggedRuler: ({ x }) =>
        $.model.scrubbing
          ? $.emit(TimelineEvents.RequestedSeek({ seconds: secondsAt(shown, $.props, x) }))
          : $.model,
      ReleasedRuler: () => $.evolve({ scrubbing: false }),
      RequestedSelectSceneTracks: ({ scene }) =>
        $.emit(TimelineEvents.RequestedSelectScene({ scene })),
      RequestedSelectLineTracks: ({ line }) => $.emit(TimelineEvents.RequestedSelectLine({ line })),
      RequestedReorderTracks: ({ from, before }) =>
        $.emit(TimelineEvents.RequestedReorder({ from, before })),
      RequestedRemoveSceneTracks: ({ scene }) =>
        $.emit(TimelineEvents.RequestedRemoveScene({ scene })),
      ChoseMenuItemTracks: ({ does }) => $.emit(TimelineEvents.ChoseMenuItem({ does })),
      RequestedMoveTimingTracks: ({ _tag: _, ...timing }) =>
        $.emit(TimelineEvents.RequestedMoveTiming(timing)),
      RequestedRemoveMoveTracks: ({ _tag: _, ...move }) =>
        $.emit(TimelineEvents.RequestedRemoveMove(move)),
      RequestedTransitionTracks: ({ scene, into }) =>
        $.emit(TimelineEvents.RequestedTransition({ scene, into })),
    });
  },
  view: (h, model) => {
    const props = h.props;
    const total = props.program?.total ?? 0;
    const scale = scaleOf(model.scale, model.room, total);
    const items = itemsOf(props);
    const recorded = {
      done: (props.parts ?? []).reduce((sum, part) => sum + part.recorded, 0),
      total: props.state.lines.length,
    };
    const open = model.itemsOpen;
    return h.section
      .attr("data-c", "Timeline")
      .attr("aria-label", "Timeline")
      .style({
        "--items": itemsRow(items?.count, open, ROW),
        "--moves": movesRow(chipsOf(props.program, props.scenes, scale)),
      })
      .children(
        Heads(h, model.tip, items && { count: items.count, open }, recorded),
        h.div
          .class("scroller")
          .onMount(
            FollowPlayhead({
              time: props.time,
              scale,
              playing: props.playing,
              scrubbing: model.scrubbing,
            }),
          )
          .children(
            h.div
              .class("lanes")
              .style({ width: px(Math.max(1, total) * scale + TAIL) })
              .onMount(HoverScene())
              .children(
                h.lazy(Columns, "columns", props.program, scale, props.selectedScene),
                h.lazy(Ruler, "ruler", total, scale, props.program, props.notes),
                TimelineTracks(h, {
                  props: {
                    state: props.state,
                    program: props.program,
                    scenes: props.scenes,
                    peaks: props.peaks,
                    selectedLine: props.selectedLine,
                    selectedScene: props.selectedScene,
                    notes: props.notes,
                    parts: props.parts,
                    busy: props.busy,
                    agentWorking: props.agentWorking,
                    auditioning: props.auditioning,
                    playingPart: props.playingPart,
                    scale,
                  },
                  onEmit: {
                    RequestedSelectScene: ({ scene }) =>
                      TimelineMessage.RequestedSelectSceneTracks({ scene }),
                    RequestedSelectLine: ({ line }) =>
                      TimelineMessage.RequestedSelectLineTracks({ line }),
                    RequestedReorder: ({ from, before }) =>
                      TimelineMessage.RequestedReorderTracks({ from, before }),
                    RequestedRemoveScene: ({ scene }) =>
                      TimelineMessage.RequestedRemoveSceneTracks({ scene }),
                    ChoseMenuItem: ({ does }) => TimelineMessage.ChoseMenuItemTracks({ does }),
                    RequestedMoveTiming: ({ _tag: _, ...timing }) =>
                      TimelineMessage.RequestedMoveTimingTracks(timing),
                    RequestedRemoveMove: ({ _tag: _, ...move }) =>
                      TimelineMessage.RequestedRemoveMoveTracks(move),
                    RequestedTransition: ({ scene, into }) =>
                      TimelineMessage.RequestedTransitionTracks({ scene, into }),
                  },
                }),
                // In the row under the moves (`grid-row` in the CSS), whatever comes before it.
                items && open
                  ? ItemBars(h, {
                      key: `items-${items.index}`,
                      props: {
                        scene: items.scene,
                        index: items.index,
                        timing: items.timing,
                        scale,
                        ...(props.picked === undefined ? {} : { picked: props.picked }),
                      },
                      onEmit: {
                        Picked: ({ place }) => TimelineMessage.PickedItemBars({ place }),
                        RequestedChange: ({ scene, data }) =>
                          TimelineMessage.RequestedChangeItemBars({ scene, data }),
                      },
                    })
                  : h.div.class("items-off").children(
                      items &&
                        h.span
                          .class("hint")
                          .style({ left: px((items.timing.starts[0] ?? 0) * scale) })
                          .children(`${items.count} item bars folded`),
                    ),
                h.lazy(SoundLane, "sound", props.program, scale),
                h.span.class("playhead").style({ left: px(props.time * scale) }),
              ),
          ),
      );
  },
});

export const Timeline = TimelineNoDeps.pipe(
  Component.provide(WritePreference.layer.pipe(Layer.provide(Preferences.layerBrowser))),
);
