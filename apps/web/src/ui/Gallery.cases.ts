// The shared view functions on one page, for the workbench at /__workbench/Gallery/<case>. It is
// also the smallest example of a component that uses them: one `tip` field and one `modal` field
// in the Model, and a message for each request.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Case } from "@effect/ui/testing";
import * as Schema from "effect/Schema";

import { Empty } from "./Empty.ts";
import { Kbd } from "./Kbd.ts";
import { Modal } from "./Modal.ts";
import { closeTip, Tip, TipGroup } from "./Tip.ts";
import "./Gallery.css";

const GalleryMessage = UiSchema.TaggedEnum({
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  ClickedOpenModal: {},
  RequestedCloseModal: {},
});

export const Gallery = Html.component({
  name: "Gallery",
  restore: false,
  model: Schema.Struct({ tip: Schema.NullOr(Schema.String), modal: Schema.Boolean }),
  message: GalleryMessage,
}).make({
  init: () => ({ tip: null, modal: false }),
  update: {
    RequestedOpenTip: ($, { key }) => $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
    ClickedOpenModal: ($) => $.evolve({ modal: true }),
    RequestedCloseModal: ($) => $.evolve({ modal: false }),
  },
  view: (h, model) => {
    const tip = (key: string) => ({
      key,
      open: model.tip === key,
      onRequestedOpen: GalleryMessage.RequestedOpenTip({ key }),
      onRequestedClose: GalleryMessage.RequestedCloseTip({ key }),
    });
    return h.main.attr("data-c", "Gallery").children(
      TipGroup(
        h,
        h.div.class("row").children(
          Tip(h, h.button.class("btn").children("Undo"), {
            ...tip("undo"),
            text: "Undo",
            kbds: ["meta", "z"],
          }),
          Tip(h, h.button.class("btn").children("Redo"), {
            ...tip("redo"),
            text: "Redo",
            kbds: ["shift", "meta", "z"],
          }),
          Tip(
            h,
            h.button
              .class("btn solid")
              .on("click", GalleryMessage.ClickedOpenModal())
              .children("+ New video"),
            { ...tip("new"), text: "Start a new video from an idea" },
          ),
          h.span.class("meta").children("Go to", Kbd(h, "meta"), Kbd(h, "k")),
        ),
      ),
      Empty(h, {
        title: "The editor's server is not answering",
        description: [
          "It is started with ",
          h.code("pnpm editor"),
          ". The editor connects again by itself.",
        ],
      }),
      Empty(h, {
        title: "No videos yet",
        description: "A video starts with an idea: a topic, a release or an article.",
        actions: [
          h.button
            .class("btn solid")
            .on("click", GalleryMessage.ClickedOpenModal())
            .children("New video"),
        ],
      }),
      Empty(h, { size: "small", description: "No scenes in this part yet" }),
      Modal(h, {
        open: model.modal,
        title: "What is the video about?",
        description:
          "A release, a feature, a library, a question, or a link to an article to share.",
        panelClass: "idea-panel",
        onRequestedClose: GalleryMessage.RequestedCloseModal(),
        children: [
          h.textarea
            .attrs({ rows: "5", "aria-label": "The idea", autofocus: "" })
            .attr("placeholder", "Vue 3.6 ships Vapor mode. What is it, and should I switch?"),
          h.footer
            .class("actions")
            .children(
              h.button
                .class("btn ghost")
                .on("click", GalleryMessage.RequestedCloseModal())
                .children("Cancel"),
              h.button.class("btn solid").children("Brainstorm first"),
            ),
        ],
      }),
    );
  },
});

export const GalleryCases = Case.make(Gallery, {
  closed: {},
  modal: { model: { tip: null, modal: true } },
  tooltip: { model: { tip: "redo", modal: false } },
});
