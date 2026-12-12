// Shared editor controls at /__workbench/Gallery/default.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Case } from "@effect/ui/testing";
import * as Schema from "effect/Schema";

import { Empty } from "./Empty.ts";
import { Kbd } from "./Kbd.ts";
import { Modal } from "./Modal.ts";
import { closeTip, Tip, TipGroup } from "./Tip.ts";
import * as Layout from "./Layout.ts";
import { DropdownMenu } from "./DropdownMenu.ts";
import { Icon } from "./Icon.ts";
import * as UI from "./Controls.ts";
import "./Gallery.css";

const GalleryMessage = UiSchema.TaggedEnum({
  ChangedTitle: { value: Schema.String },
  ChangedNarration: { value: Schema.String },
  ChangedVolume: { value: Schema.String },
  ChangedCaptions: { checked: Schema.Boolean },
  ChangedMenu: { open: Schema.Boolean },
  PickedAction: { value: Schema.String },
  ChoseShape: { tall: Schema.Boolean },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  ClickedOpenModal: {},
  RequestedCloseModal: {},
});

const initial = {
  volume: "40",
  narration: "What happens when a test fails?",
  title: "A change in four steps",
  tip: null,
  modal: false,
  captions: true,
  menu: false,
  action: "",
  tall: false,
};
export const Gallery = Html.component({
  name: "Gallery",
  restore: false,
  model: Schema.Struct({
    tip: Schema.NullOr(Schema.String),
    title: Schema.String,
    narration: Schema.String,
    volume: Schema.String,
    modal: Schema.Boolean,
    captions: Schema.Boolean,
    menu: Schema.Boolean,
    action: Schema.String,
    tall: Schema.Boolean,
  }),
  message: GalleryMessage,
}).make({
  init: () => initial,
  update: {
    ChangedVolume: ($, { value }) => $.evolve({ volume: value }),
    ChangedNarration: ($, { value }) => $.evolve({ narration: value }),
    ChangedTitle: ($, { value }) => $.evolve({ title: value }),
    ChangedCaptions: ($, { checked }) => $.evolve({ captions: checked }),
    ChangedMenu: ($, { open }) => $.evolve({ menu: open }),
    PickedAction: ($, { value }) => $.evolve({ action: value, menu: false }),
    ChoseShape: ($, { tall }) => $.evolve({ tall }),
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
      h.header.children(
        h.p.class("meta").children("Sketchcast / Effect UI"),
        h.h1("Editor components"),
      ),
      h.h2("Actions and shortcuts"),
      TipGroup(
        h,
        Layout.Toolbar(h, "Video actions").children(
          Tip(h, UI.Button(h).children("Undo"), {
            ...tip("undo"),
            text: "Undo",
            kbds: ["meta", "z"],
          }),
          Tip(h, UI.Button(h).children("Redo"), {
            ...tip("redo"),
            text: "Redo",
            kbds: ["shift", "meta", "z"],
          }),
          Tip(
            h,
            UI.Button(h, "solid")
              .on("click", GalleryMessage.ClickedOpenModal())
              .children("+ New video"),
            { ...tip("new"), text: "Start a new video from an idea" },
          ),
          h.span.class("meta").children("Go to", Kbd(h, "meta"), Kbd(h, "k")),
        ),
      ),
      Layout.Toolbar(h, "Button states").children(
        UI.Button(h, "accent").disabled(true).children("Export"),
        UI.IconButton(h, "Settings").children(Icon(h, "gear")),
        DropdownMenu(h, {
          label: "Scene actions",
          open: model.menu,
          items: [
            { value: "Duplicate", label: "Duplicate" },
            { value: "Remove", label: "Remove" },
          ],
          onOpen: GalleryMessage.ChangedMenu({ open: true }),
          onClose: GalleryMessage.ChangedMenu({ open: false }),
          onPick: (value) => GalleryMessage.PickedAction({ value }),
        }),
        h.span.attr("aria-live", "polite").children(model.action),
      ),
      Layout.Separator(h),
      h.h2("Fields and scrolling"),
      h.div.class("examples").children(
        Layout.Panel(h, "left").children(
          Layout.PanelHeader(h).children("Script", h.span.class("meta").children("24 scenes")),
          Layout.ScrollArea(h, "list")
            .attrs({ role: "region", "aria-label": "Script scenes" })
            .children(
              Array.from({ length: 24 }, (_, i) =>
                h.p
                  .key(String(i))
                  .class("scene")
                  .children(
                    h.span.class("meta").children(String(i + 1).padStart(2, "0")),
                    [
                      "Start with the failing test",
                      "Follow the request",
                      "Review the change",
                      "Run the suite",
                    ][i % 4]!,
                  ),
              ),
            ),
        ),
        h.div.class("fields").children(
          UI.PropertyField(h, "Video title").children(
            UI.Input(h)
              .value(model.title)
              .on("input", ({ value }) => GalleryMessage.ChangedTitle({ value })),
          ),
          UI.PropertyField(h, "Narration").children(
            UI.Textarea(h)
              .attr("rows", "2")
              .value(model.narration)
              .on("input", ({ value }) => GalleryMessage.ChangedNarration({ value })),
          ),
          UI.PropertyField(h, "Camera").children(
            UI.Select(h).children(h.option("Small circle"), h.option("Full screen")),
          ),
          UI.SegmentedControl(h, "Picture format").children(
            UI.Segment(h, !model.tall)
              .on("click", GalleryMessage.ChoseShape({ tall: false }))
              .children("16:9"),
            UI.Segment(h, model.tall)
              .on("click", GalleryMessage.ChoseShape({ tall: true }))
              .children("9:16 Short"),
          ),
          h.label.class("ui-setting").children(UI.Checkbox(h), "Sound effects"),
          UI.Switch(h, {
            label: "Captions",
            checked: model.captions,
            onToggle: (checked) => GalleryMessage.ChangedCaptions({ checked }),
          }),
          UI.PropertyField(h, "Music volume").children(
            UI.Slider(h)
              .value(model.volume)
              .on("input", ({ value }) => GalleryMessage.ChangedVolume({ value })),
          ),
        ),
      ),
      Layout.Separator(h),
      h.h2("Empty states"),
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
          UI.Button(h, "solid")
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
          UI.Textarea(h)
            .attrs({ rows: "5", "aria-label": "The idea", autofocus: "" })
            .attr("placeholder", "Vue 3.6 ships Vapor mode. What is it, and should I switch?"),
          h.footer
            .class("actions")
            .children(
              UI.Button(h, "ghost")
                .on("click", GalleryMessage.RequestedCloseModal())
                .children("Cancel"),
              UI.Button(h, "solid").children("Brainstorm first"),
            ),
        ],
      }),
    );
  },
});

export const GalleryCases = Case.make(Gallery, {
  default: {},
  closed: {},
  modal: { model: { ...initial, tip: null, modal: true } },
  tooltip: { model: { ...initial, tip: "redo", modal: false } },
});
