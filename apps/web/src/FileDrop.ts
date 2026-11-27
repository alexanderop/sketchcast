// Where a screenshot or a recording comes in: drop a file on it, or click it (or press Enter) to
// pick one. The file goes up at once; the picture shows in the monitor, not here. No Layers.

// Usage: FileDrop(h, { key: "shot", props: { scene: "shot", accept: SHOT_TYPES, types: "PNG, JPG,
// WebP", label: "Drop a screenshot, or click to pick one", busy: model.uploading }, onEmit: {
// Chose: ({ file }) => Msg.ChoseShotFile({ file }), Rejected: ({ reason }) => Msg.RejectedShotFile({ reason }) } })
import { UiSchema } from "@effect/ui";
import { FileDrop as KitFileDrop, FileDropRejectReason } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { dropOf, reasonOf } from "./drop.logic.ts";
import "./FileDrop.css";

export const FileDropProps = Schema.Struct({
  // The types the picker offers and a drop takes, comma separated (`SHOT_TYPES`, `CLIP_TYPES`).
  accept: Schema.String,
  // The line that says what to do.
  label: Schema.String,
  // The small line under it that names the kinds of file, such as "PNG, JPG, WebP".
  types: Schema.String,
  // The scene type the file is for.
  scene: Schema.Literals(["shot", "clip"]),
  // A file is going up: the zone waits and says so.
  busy: Schema.optional(Schema.Boolean),
});
export type FileDropProps = typeof FileDropProps.Type;

const FileDropModel = Schema.Struct({});

const Files = Schema.Array(Schema.instanceOf(File));

const FileDropMessage = UiSchema.TaggedEnum({
  PickedZoneFiles: { files: Files },
  RejectedZoneFiles: { files: Files, reason: FileDropRejectReason },
});

export const FileDropEvents = UiSchema.TaggedEnum({
  // A file the scene takes was dropped or picked. The owner uploads it.
  Chose: { file: Schema.instanceOf(File) },
  // A file was refused; `reason` is the sentence for the note that says why.
  Rejected: { reason: Schema.String },
});
export type FileDropEvents = typeof FileDropEvents.Type;

const ONE_AT_A_TIME = "Drop one file at a time";

export const FileDrop = Html.component({
  name: "FileDrop",
  restore: false,
  props: FileDropProps,
  model: FileDropModel,
  message: FileDropMessage,
  events: FileDropEvents,
}).make({
  init: () => ({}),
  update: {
    // The kit already checked the type; the size is checked here.
    PickedZoneFiles: ($, { files: [file] }) => {
      if (file === undefined) return $.model;
      const drop = dropOf(file, $.props.scene);
      return drop._tag === "Use"
        ? $.emit(FileDropEvents.Chose({ file }))
        : $.emit(FileDropEvents.Rejected({ reason: reasonOf(drop) }));
    },
    RejectedZoneFiles: ($, { files: [file], reason }) => {
      if (file === undefined) return $.model;
      const said = reasonOf(dropOf(file, $.props.scene));
      return $.emit(
        FileDropEvents.Rejected({
          reason: reason === "too-many-files" || said === "" ? ONE_AT_A_TIME : said,
        }),
      );
    },
  },
  view: (h) => {
    const busy = h.props.busy === true;
    return KitFileDrop(h, {
      props: { accept: h.props.accept.split(","), disabled: busy },
      onEmit: {
        Picked: ({ files }) => FileDropMessage.PickedZoneFiles({ files }),
        Rejected: ({ files, reason }) => FileDropMessage.RejectedZoneFiles({ files, reason }),
      },
      view: (fileDrop) =>
        fileDrop
          .root(fileDrop.trigger(h.button))
          .attr("data-c", "FileDrop")
          .class("file-drop")
          .children(
            h.span.class("label").children(busy ? "Adding the file…" : h.props.label),
            !busy && h.span.class("types").children(h.props.types),
          ),
    });
  },
});
