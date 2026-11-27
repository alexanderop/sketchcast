// While a file is dragged anywhere over the editor, the monitor says what dropping it there does.
// It covers the monitor's frame, which would otherwise swallow the drag.
import { Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { dropOf, overlayOf } from "./drop.logic.ts";
import "./DropOverlay.css";

const DropOverlayProps = Schema.Struct({
  // The selected scene's type; none when no scene is selected.
  sceneType: Schema.optional(Schema.String),
  // The selected scene's number, counted from 1.
  scene: Schema.Number,
});
export type DropOverlayProps = typeof DropOverlayProps.Type;

// Enters and leaves fire for every element the pointer crosses, so they are counted. `type` is
// the dragged file's type, the only thing the browser tells before the drop.
const DropOverlayModel = Schema.Struct({ depth: Schema.Number, type: Schema.String });

export const DropOverlayMessage = UiSchema.TaggedEnum({
  EnteredWindow: { type: Schema.String },
  LeftWindow: {},
  EndedDrag: {},
  DroppedOnOverlay: { files: Schema.Array(Schema.instanceOf(File)) },
});
type DropOverlayMessage = typeof DropOverlayMessage.Type;

export const DropOverlayEvents = UiSchema.TaggedEnum({
  // A file the selected scene takes was dropped. The owner uploads it into that scene.
  Chose: { file: Schema.instanceOf(File) },
  // A file the selected scene cannot take was dropped; `reason` is the sentence for the note.
  Rejected: { reason: Schema.String },
});
export type DropOverlayEvents = typeof DropOverlayEvents.Type;

const carriesFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");

// The window's drags. A file let go outside the overlay would make the browser leave the editor
// to show it, so those drops are cancelled here too.
const windowDrags = Stream.callback<DropOverlayMessage>((queue) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      if (typeof window === "undefined") return [];
      const listeners = [
        [
          "dragenter",
          (event: DragEvent) => {
            if (!carriesFiles(event)) return;
            const type = event.dataTransfer?.items[0]?.type ?? "";
            Queue.offerUnsafe(queue, DropOverlayMessage.EnteredWindow({ type }));
          },
        ],
        [
          "dragleave",
          (event: DragEvent) => {
            if (carriesFiles(event)) Queue.offerUnsafe(queue, DropOverlayMessage.LeftWindow());
          },
        ],
        [
          "dragover",
          (event: DragEvent) => {
            if (carriesFiles(event)) event.preventDefault();
          },
        ],
        [
          "drop",
          (event: DragEvent) => {
            if (carriesFiles(event)) event.preventDefault();
            Queue.offerUnsafe(queue, DropOverlayMessage.EndedDrag());
          },
        ],
      ] as const;
      for (const [name, listener] of listeners) window.addEventListener(name, listener);
      return listeners;
    }),
    (listeners) =>
      Effect.sync(() => {
        for (const [name, listener] of listeners) window.removeEventListener(name, listener);
      }),
  ),
);

const dropTarget: Html.DropTargetOptions = {
  accepts: ["Files"],
  dropEffect: "copy",
  preventDefault: "always",
};

export const DropOverlay = Html.component({
  name: "DropOverlay",
  restore: false,
  props: DropOverlayProps,
  model: DropOverlayModel,
  message: DropOverlayMessage,
  events: DropOverlayEvents,
}).make({
  init: () => ({ depth: 0, type: "" }),
  update: {
    EnteredWindow: ($, { type }) =>
      $.evolve({ depth: (depth) => depth + 1, type: (old) => ($.model.depth === 0 ? type : old) }),
    LeftWindow: ($) => $.evolve({ depth: (depth) => Math.max(0, depth - 1) }),
    EndedDrag: ($) => $.evolve({ depth: 0 }),
    DroppedOnOverlay: ($, { files: [file] }) => {
      const ended = $.evolve({ depth: 0 });
      if (file === undefined) return ended;
      const decided = dropOf(file, $.props.sceneType);
      if (decided._tag === "Use") return ended.emit(DropOverlayEvents.Chose({ file }));
      // A scene that takes no file was already named while dragging; the drop does nothing.
      if (decided._tag === "WrongScene") return ended;
      return ended.emit(DropOverlayEvents.Rejected({ reason: overlayOf(decided, $.props.scene) }));
    },
  },
  view: (h, model) => {
    if (model.depth === 0) return h.div.attr("data-c", "DropOverlay").attr("hidden", "");
    const drop = dropOf({ type: model.type }, h.props.sceneType);
    return h.div
      .attr("data-c", "DropOverlay")
      .class(drop._tag !== "Use" && "quiet")
      .attr("role", "status")
      .on(
        "drop",
        (payload) => DropOverlayMessage.DroppedOnOverlay({ files: payload.files }),
        dropTarget,
      )
      .children(h.p(overlayOf(drop, h.props.scene)));
  },
  subscriptions: () => [Subscription.make("WatchDrags", windowDrags)],
});
