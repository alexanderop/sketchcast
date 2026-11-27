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

import { markOf } from "./App.logic";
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
  dropBefore,
  dropSecond,
  fittedScale,
  followScroll,
  movesScene,
  partBlocks,
  partOfScene,
  soundNameOf,
  stampOf,
  targetKey,
  targetOf,
  ticksOf,
  timelineMenu,
  zoomedIn,
  zoomedOut,
  type PartBlock,
} from "./Timeline.logic";
import { closeTip, Tip } from "./ui/Tip.ts";
import "./Timeline.css";

const HEAD = 96;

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
  // Pixels per second, as last stored (`Preference.zoom`). Read once; the Model owns it after.
  initialZoom: Schema.Number,
});
export type TimelineProps = typeof TimelineProps.Type;

const TimelineModel = Schema.Struct({
  scale: Schema.Number,
  tip: Schema.NullOr(Schema.String),
  // The scroller's width in pixels, once measured: "fit" zooms to it.
  room: Schema.NullOr(Schema.Number),
  // The playhead is being dragged in the ruler: the view does not follow it then.
  scrubbing: Schema.Boolean,
});
export type TimelineModel = typeof TimelineModel.Type;

// What the timeline asks of its owner. The tracks ask the same, and the timeline passes it on.
const requests = {
  RequestedSelectScene: { scene: Schema.Number },
  RequestedSelectLine: { line: Schema.Number },
  // Move scene `from` to just before scene `before` (the scene count puts it last).
  RequestedReorder: { from: Schema.Number, before: Schema.Number },
  // An item of the right-click menu.
  ChoseMenuItem: { does: MenuDo },
};

export const TimelineEvents = UiSchema.TaggedEnum({
  // The owner owns `time`: it moves the playhead there.
  RequestedSeek: { seconds: Schema.Number },
  ...requests,
});
export type TimelineEvents = typeof TimelineEvents.Type;

export const TimelineTracksEvents = UiSchema.TaggedEnum(requests);
export type TimelineTracksEvents = typeof TimelineTracksEvents.Type;

export const TimelineMessage = UiSchema.TaggedEnum({
  ClickedZoomOut: {},
  ClickedZoomIn: {},
  ClickedFit: {},
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  ResizedScroller: { width: Schema.Number },
  // `x` is in pixels from the start of the tracks.
  PressedRuler: { x: Schema.Number },
  DraggedRuler: { x: Schema.Number },
  ReleasedRuler: {},
  RequestedSelectSceneTracks: { scene: Schema.Number },
  RequestedSelectLineTracks: { line: Schema.Number },
  RequestedReorderTracks: { from: Schema.Number, before: Schema.Number },
  ChoseMenuItemTracks: { does: MenuDo },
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
  ClickedPart: { scene: Schema.Number },
  ClickedClip: { line: Schema.Number },
  RequestedOpenMenu: { target: Schema.String },
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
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
    const lineOf = (index?: number) => (index === undefined ? undefined : props.state.lines[index]);
    return h.div.attr("data-c", "TimelineTracks").children(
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
                  return target(targetKey({ kind: "scene", index: i })).children(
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
                      })
                      .attr(
                        "aria-label",
                        [`Scene ${i + 1}, ${scene.type}`, mark?.label].filter(Boolean).join(", "),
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
                        data && SceneCard(h, { name: props.state.name, scene: data }),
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
                  );
                }),
                dropAt !== undefined && h.span.class("drop").style({ left: px(dropAt * scale) }),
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
                  .attr("title", clip.src ? `${voiceName(line?.source)}: ${line?.say}` : line?.say)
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

// Built again only when one of its arguments changes (`h.lazy`): the ruler and the sound row do
// not depend on the time. `h.lazy` tells calls apart by their first argument, so each takes its
// own name first.
const Ruler = (h: H, _row: "ruler", total: number, scale: number) =>
  h.div
    .class("ruler")
    .onMount(TrackScrub())
    .children(
      ticksOf(scale, total).map((tick) =>
        h.span
          .key(String(tick))
          .class("tick")
          .style({ left: px(tick * scale) })
          .children(stampOf(tick)),
      ),
    );

const SoundLane = (h: H, _row: "sound", program: Program | undefined, scale: number) =>
  h.div.class("lane", "s").children(
    (program?.clips ?? [])
      .filter((clip) => clip.kind === "sound")
      .map((clip, i) =>
        h.span
          .key(String(i))
          .class("sound")
          .style({ left: px(clip.start * scale), width: px(Math.max(4, clip.length * scale)) })
          .attr("title", soundNameOf(clip.src))
          .children(soundNameOf(clip.src)),
      ),
  );

const Heads = (h: H, tip: string | null) => {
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
      h.div.class("head", "p").children(h.b("P"), " Parts"),
      h.div.class("head", "v").children(h.b("V1"), " Scenes"),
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
  init: ($) => ({ scale: $.props.initialZoom, tip: null, room: null, scrubbing: false }),
  update: ($, message) => {
    const zoomTo = (scale: number) =>
      scale === $.model.scale
        ? $.model
        : $.evolve({ scale }).run(writePreference(Preference.zoom, scale));
    return TimelineMessage.match(message, {
      ClickedZoomOut: () => zoomTo(zoomedOut($.model.scale)),
      ClickedZoomIn: () => zoomTo(zoomedIn($.model.scale)),
      ClickedFit: () => zoomTo(fittedScale($.model.room ?? 900, $.props.program?.total ?? 0)),
      RequestedOpenTip: ({ key }) => $.evolve({ tip: key }),
      RequestedCloseTip: ({ key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
      ResizedScroller: ({ width }) => $.evolve({ room: width }),
      PressedRuler: ({ x }) =>
        $.evolve({ scrubbing: true }).emit(
          TimelineEvents.RequestedSeek({ seconds: secondsAt($.model.scale, $.props, x) }),
        ),
      DraggedRuler: ({ x }) =>
        $.model.scrubbing
          ? $.emit(TimelineEvents.RequestedSeek({ seconds: secondsAt($.model.scale, $.props, x) }))
          : $.model,
      ReleasedRuler: () => $.evolve({ scrubbing: false }),
      RequestedSelectSceneTracks: ({ scene }) =>
        $.emit(TimelineEvents.RequestedSelectScene({ scene })),
      RequestedSelectLineTracks: ({ line }) => $.emit(TimelineEvents.RequestedSelectLine({ line })),
      RequestedReorderTracks: ({ from, before }) =>
        $.emit(TimelineEvents.RequestedReorder({ from, before })),
      ChoseMenuItemTracks: ({ does }) => $.emit(TimelineEvents.ChoseMenuItem({ does })),
    });
  },
  view: (h, model) => {
    const props = h.props;
    const total = props.program?.total ?? 0;
    const scale = model.scale;
    return h.section
      .attr("data-c", "Timeline")
      .attr("aria-label", "Timeline")
      .children(
        Heads(h, model.tip),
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
              .style({ width: px(Math.max(1, total) * scale + 120) })
              .children(
                h.lazy(Ruler, "ruler", total, scale),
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
                    ChoseMenuItem: ({ does }) => TimelineMessage.ChoseMenuItemTracks({ does }),
                  },
                }),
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
