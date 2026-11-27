// SceneForm has a slot, and a component that places a slot cannot be a root. This host stands in
// for the editor in the workbench and in tests: it owns the scene, takes every edit the form asks
// for, passes the new scene back, and fills the slot with an "Ask Claude" chip.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { SceneData } from "../src/domain/Draft.ts";
import { SceneForm, SceneFormProps } from "../src/SceneForm.ts";

const SceneFormHostModel = Schema.Struct({
  scene: SceneData,
  uploads: Schema.Array(Schema.String),
  rejected: Schema.Array(Schema.String),
});

const SceneFormHostMessage = UiSchema.TaggedEnum({
  RequestedChangeForm: { scene: SceneData },
  RequestedUploadForm: { file: Schema.instanceOf(File) },
  RejectedFormFile: { reason: Schema.String },
});

export const SceneFormHost = Html.component({
  name: "SceneFormHost",
  restore: false,
  props: SceneFormProps,
  model: SceneFormHostModel,
  message: SceneFormHostMessage,
}).make({
  // The scene prop is where the host starts; after that it owns the scene.
  init: ($) => ({ scene: $.props.scene, uploads: [], rejected: [] }),
  update: {
    RequestedChangeForm: ($, { scene }) => $.evolve({ scene }),
    RequestedUploadForm: ($, { file }) => $.evolve({ uploads: (all) => [...all, file.name] }),
    RejectedFormFile: ($, { reason }) => $.evolve({ rejected: (all) => [...all, reason] }),
  },
  view: (h, model) =>
    h.div.attr("data-c", "SceneFormHost").children(
      SceneForm(h, {
        props: {
          name: h.props.name,
          scene: model.scene,
          index: h.props.index,
          shots: h.props.shots,
          clips: h.props.clips,
          notes: h.props.notes,
          ...(h.props.uploading === undefined ? {} : { uploading: h.props.uploading }),
          ...(h.props.picked === undefined ? {} : { picked: h.props.picked }),
        },
        // A one-element array: with TypeScript 6 a bare element here is "excessively deep".
        slots: {
          actions: [
            h.div
              .class("ask")
              .attr("role", "group")
              .attr("aria-label", "Ask Claude about this scene")
              .children(h.button.attr("type", "button").class("ask-chip").children("Rewrite")),
          ],
        },
        onEmit: {
          RequestedChange: ({ scene }) => SceneFormHostMessage.RequestedChangeForm({ scene }),
          RequestedUpload: ({ file }) => SceneFormHostMessage.RequestedUploadForm({ file }),
          RejectedFile: ({ reason }) => SceneFormHostMessage.RejectedFormFile({ reason }),
        },
      }),
    ),
});
