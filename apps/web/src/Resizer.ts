// The edge between two panels. Drag it, use the arrow keys on it, or double-click it to put the
// panel back. The owner keeps the size; the edge asks for a new one and remembers it in this
// browser itself, so the owner never writes the preference.
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { dragSize, keySize } from "./Resizer.logic.ts";
import {
  Preference,
  Preferences,
  WritePreference,
  writePreference,
} from "./services/Preferences.ts";
import "./Resizer.css";

const Orientation = Schema.Literals(["vertical", "horizontal"]);
export type Orientation = typeof Orientation.Type;

const Limits = Schema.Struct({
  min: Schema.Number,
  max: Schema.Number,
  initial: Schema.Number,
});

// The three sizes the editor remembers, by their name in `Preference`.
const SizePreference = Schema.Literals([
  "sceneListWidth",
  "inspectorWidth",
  "compactHeight",
  "timingHeight",
  "timelineHeight",
]);
export type SizePreference = typeof SizePreference.Type;

export const ResizerProps = Schema.Struct({
  label: Schema.String,
  orientation: Orientation,
  limits: Limits,
  // +1 when moving the edge right or down makes the panel larger, -1 when left or up does.
  grows: Schema.Literals([1, -1]),
  // The panel's size now, as the owner stores it.
  size: Schema.Number,
  // Where the size is remembered. Also on the root as `data-edge`, for the owner's CSS.
  preference: SizePreference,
});
export type ResizerProps = typeof ResizerProps.Type;

// A drag under way: the size and the pointer where it started, and the last size asked for.
const Drag = Schema.Struct({ start: Schema.Number, from: Schema.Number, next: Schema.Number });

const ResizerModel = Schema.Struct({ drag: Schema.NullOr(Drag) });

export const ResizerMessage = UiSchema.TaggedEnum({
  PressedHandle: { at: Schema.Number },
  MovedPointer: { at: Schema.Number },
  ReleasedPointer: {},
  PressedKey: { key: Schema.String, shift: Schema.Boolean },
  DoubleClickedHandle: {},
});
export type ResizerMessage = typeof ResizerMessage.Type;

// While dragging and on every key: the owner stores the size and passes it back.
export const ResizerEvents = UiSchema.TaggedEnum({ RequestedSize: { size: Schema.Number } });
export type ResizerEvents = typeof ResizerEvents.Type;

// Presses on the handle, then the pointer's moves until the press ends. The pointer is captured,
// so the monitor's iframe cannot swallow the drag on its way across, and the page is marked
// `data-resizing` for the cursor and the iframes while it lasts.
export const TrackDrag = Mount.makeStream(
  "TrackDrag",
  { args: { orientation: Orientation } },
  (node: HTMLElement, args, changes) =>
    Stream.callback<ResizerMessage>((queue) =>
      Effect.gen(function* () {
        const root = node.ownerDocument.documentElement;
        let orientation = args.orientation;
        const along = (event: PointerEvent) =>
          orientation === "vertical" ? event.clientX : event.clientY;
        const onMove = (event: PointerEvent) =>
          Queue.offerUnsafe(queue, ResizerMessage.MovedPointer({ at: along(event) }));
        const onLost = () => {
          node.removeEventListener("pointermove", onMove);
          delete root.dataset.resizing;
          Queue.offerUnsafe(queue, ResizerMessage.ReleasedPointer());
        };
        const onDown = (event: PointerEvent) => {
          if (event.button !== 0) return;
          event.preventDefault();
          node.setPointerCapture(event.pointerId);
          root.dataset.resizing = orientation;
          node.addEventListener("pointermove", onMove);
          node.addEventListener("lostpointercapture", onLost, { once: true });
          Queue.offerUnsafe(queue, ResizerMessage.PressedHandle({ at: along(event) }));
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => node.addEventListener("pointerdown", onDown)),
          () =>
            Effect.sync(() => {
              node.removeEventListener("pointerdown", onDown);
              node.removeEventListener("pointermove", onMove);
              node.removeEventListener("lostpointercapture", onLost);
              delete root.dataset.resizing;
            }),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            orientation = next.orientation;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

const ResizerDef = Html.component({
  name: "Resizer",
  props: ResizerProps,
  model: ResizerModel,
  message: ResizerMessage,
  events: ResizerEvents,
  restore: () => ({ drag: null }),
});

const ResizerNoDeps = ResizerDef.make({
  init: () => ({ drag: null }),
  update: {
    PressedHandle: ($, { at }) =>
      $.evolve({ drag: { start: $.props.size, from: at, next: $.props.size } }),
    MovedPointer: ($, { at }) => {
      const drag = $.model.drag;
      if (drag === null) return $.model;
      const next = dragSize($.props.limits, drag.start, at - drag.from, $.props.grows);
      if (next === drag.next) return $.model;
      return $.evolve({ drag: { ...drag, next } }).emit(
        ResizerEvents.RequestedSize({ size: next }),
      );
    },
    // The size is remembered once the drag ends, not on every move.
    ReleasedPointer: ($) => {
      const drag = $.model.drag;
      if (drag === null) return $.model;
      return $.evolve({ drag: null }).run(
        writePreference(Preference[$.props.preference], drag.next),
      );
    },
    PressedKey: ($, { key, shift }) => {
      const next = keySize(
        $.props.limits,
        $.props.size,
        key,
        $.props.orientation,
        $.props.grows,
        shift,
      );
      return next === undefined
        ? $.model
        : $.emit(ResizerEvents.RequestedSize({ size: next })).run(
            writePreference(Preference[$.props.preference], next),
          );
    },
    DoubleClickedHandle: ($) => {
      const next = $.props.limits.initial;
      return $.emit(ResizerEvents.RequestedSize({ size: next })).run(
        writePreference(Preference[$.props.preference], next),
      );
    },
  },
  view: (h, model) =>
    h.div
      .attr("data-c", "Resizer")
      .attr(
        "data-edge",
        h.props.orientation === "horizontal" ? "timelineHeight" : h.props.preference,
      )
      .class(h.props.orientation, model.drag !== null && "dragging")
      .attrs({
        role: "separator",
        tabindex: "0",
        "aria-label": h.props.label,
        "aria-orientation": h.props.orientation,
        "aria-valuenow": String(h.props.size),
        "aria-valuemin": String(h.props.limits.min),
        "aria-valuemax": String(h.props.limits.max),
      })
      // The arrows, Home and End also move the playhead: on a handle they only move the edge, and
      // the cancelled default tells the editor's shortcuts so.
      .on(
        "keydown",
        ({ key, shift }) =>
          keySize(h.props.limits, h.props.size, key, h.props.orientation, h.props.grows, shift) ===
          undefined
            ? undefined
            : ResizerMessage.PressedKey({ key, shift }),
        { preventDefault: true },
      )
      .on("dblclick", ResizerMessage.DoubleClickedHandle())
      .onMount(TrackDrag({ orientation: h.props.orientation })),
});

export const Resizer = ResizerNoDeps.pipe(
  Component.provide(WritePreference.layer.pipe(Layer.provide(Preferences.layerBrowser))),
);
