// Stateless builders need a parent to own their messages, just as they do in the editor.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Case } from "@effect/ui/testing";
import * as Schema from "effect/Schema";
import * as UI from "./Controls.ts";
import * as Layout from "./Layout.ts";
import { DropdownMenu } from "./DropdownMenu.ts";
import { Icon } from "./Icon.ts";
import "./Specimen.css";

const Message = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Toggled: { checked: Schema.Boolean },
  Menu: { open: Schema.Boolean },
  Picked: { value: Schema.String },
});

const Specimen = Html.component({
  name: "Specimen",
  restore: false,
  props: Schema.Struct({
    kind: Schema.Literals([
      "button",
      "iconButton",
      "input",
      "textarea",
      "select",
      "checkbox",
      "switch",
      "slider",
      "menu",
      "segments",
      "scroll",
      "toolbar",
      "colors",
      "type",
      "spacing",
      "icons",
    ]),
    variant: Schema.optional(Schema.Literals(["default", "accent", "solid", "ghost"])),
    label: Schema.optional(Schema.String),
    disabled: Schema.optional(Schema.Boolean),
    small: Schema.optional(Schema.Boolean),
    rows: Schema.optional(Schema.Number),
  }),
  model: Schema.Struct({ value: Schema.String, checked: Schema.Boolean, open: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ value: "", checked: false, open: false }),
  update: {
    Changed: ($, { value }) => $.evolve({ value }),
    Toggled: ($, { checked }) => $.evolve({ checked }),
    Menu: ($, { open }) => $.evolve({ open }),
    Picked: ($, { value }) => $.evolve({ value, open: false }),
  },
  view: (h, model) => {
    const { kind, label, disabled, small, variant, rows } = h.props;
    const change = ({ value }: { value: string }) => Message.Changed({ value });
    const toggle = Message.Toggled({ checked: !model.checked });
    const content = () => {
      switch (kind) {
        case "button":
          return UI.Button(h, variant, small ? "small" : undefined)
            .disabled(disabled ?? false)
            .on("click", toggle)
            .children(label ?? "Save changes");
        case "iconButton":
          return UI.IconButton(h, "Video settings").on("click", toggle).children(Icon(h, "gear"));
        case "input":
          return UI.PropertyField(h, "Video title").children(
            UI.Input(h).attr("placeholder", "Untitled").value(model.value).on("input", change),
          );
        case "textarea":
          return UI.PropertyField(h, "Narration").children(
            UI.Textarea(h).attr("rows", "4").value(model.value).on("input", change),
          );
        case "select":
          return UI.PropertyField(h, "Camera").children(
            UI.Select(h)
              .value(model.value)
              .on("change", change)
              .children(
                h.option.attr("value", "").children("No camera"),
                h.option("Small circle"),
                h.option("Full screen"),
              ),
          );
        case "checkbox":
          return h.label.class("ui-setting").children(
            UI.Checkbox(h)
              .checked(model.checked)
              .on("change", ({ checked }) => Message.Toggled({ checked })),
            "Sound effects",
          );
        case "switch":
          return UI.Switch(h, {
            label: "Captions",
            checked: model.checked,
            onToggle: (checked) => Message.Toggled({ checked }),
          });
        case "slider":
          return UI.PropertyField(h, `Music volume · ${model.value || "40"}%`).children(
            UI.Slider(h)
              .value(model.value || "40")
              .on("input", change),
          );
        case "menu":
          return DropdownMenu(h, {
            label: "Scene actions",
            open: model.open,
            items: [
              { value: "Duplicate", label: "Duplicate" },
              { value: "Delete", label: "Delete", disabled: true },
            ],
            onOpen: Message.Menu({ open: true }),
            onClose: Message.Menu({ open: false }),
            onPick: (value) => Message.Picked({ value }),
          });
        case "segments":
          return UI.SegmentedControl(h, "Picture format").children(
            UI.Segment(h, !model.checked)
              .on("click", Message.Toggled({ checked: false }))
              .children("16:9"),
            UI.Segment(h, model.checked)
              .on("click", Message.Toggled({ checked: true }))
              .children("9:16 Short"),
          );
        case "scroll":
          return Layout.Panel(h, "left").children(
            Layout.PanelHeader(h).children("Script"),
            Layout.ScrollArea(h, "list")
              .attrs({ role: "region", "aria-label": "Script scenes" })
              .children(
                Array.from({ length: rows ?? 32 }, (_, i) =>
                  h.p
                    .key(String(i))
                    .class("example-line")
                    .children(
                      h.span.class("meta").children(String(i + 1).padStart(2, "0")),
                      [
                        "Choose a project",
                        "Write the script",
                        "Record the voice",
                        "Review the cut",
                      ][i % 4]!,
                    ),
                ),
              ),
          );
        case "toolbar":
          return Layout.Toolbar(h, "Playback").children(
            UI.IconButton(h, "Undo").disabled(true).children(Icon(h, "undo")),
            UI.Button(h, "solid")
              .on("click", toggle)
              .children(
                Icon(h, model.checked ? "pause" : "play"),
                model.checked ? "Pause" : "Play",
              ),
            UI.Button(h, "ghost")
              .on("click", Message.Toggled({ checked: false }))
              .children("Stop"),
          );
        case "colors":
          return [
            "deep",
            "sunk",
            "ground",
            "panel",
            "raised",
            "line",
            "ink",
            "ink-soft",
            "dim",
            "accent",
            "good",
            "warn",
            "rec",
          ].map((name) =>
            h.div
              .key(name)
              .class("token")
              .children(
                h.span.class("swatch").style({ background: `var(--${name})` }),
                h.code(`--${name}`),
              ),
          );
        case "type":
          return ["sm", "md", "lg", "xl"].map((size) =>
            h.div
              .key(size)
              .class("token")
              .children(
                h.code(`--text-${size}`),
                h.span.style({ fontSize: `var(--text-${size})` }).children("Record the next scene"),
              ),
          );
        case "spacing":
          return ["xs", "sm", "md", "lg"].map((size) =>
            h.div
              .key(size)
              .class("token")
              .children(
                h.code(`--space-${size}`),
                h.span.class("measure").style({ width: `var(--space-${size})` }),
              ),
          );
        case "icons":
          return (
            [
              "select",
              "rect",
              "ellipse",
              "pen",
              "text",
              "code",
              "image",
              "play",
              "pause",
              "replay",
              "undo",
              "redo",
              "duplicate",
              "gear",
            ] as const
          ).map((name) => h.div.key(name).class("token").children(Icon(h, name), h.code(name)));
      }
    };
    return h.section
      .attr("data-c", "Specimen")
      .children(
        content(),
        kind === "menu" && h.span.attr("aria-live", "polite").children(model.value),
        (kind === "button" || kind === "iconButton") &&
          h.span.attr("aria-live", "polite").children(model.checked ? "Activated" : ""),
      );
  },
});

const examples = {
  button: { props: { kind: "button" } },
  iconButton: { props: { kind: "iconButton" } },
  input: { props: { kind: "input" } },
  textarea: { props: { kind: "textarea" } },
  select: { props: { kind: "select" } },
  checkbox: { props: { kind: "checkbox" } },
  switch: { props: { kind: "switch" } },
  slider: { props: { kind: "slider" } },
  menu: { props: { kind: "menu" } },
  segments: { props: { kind: "segments" } },
  scroll: { props: { kind: "scroll" } },
  toolbar: { props: { kind: "toolbar" } },
  colors: { props: { kind: "colors" } },
  type: { props: { kind: "type" } },
  spacing: { props: { kind: "spacing" } },
  icons: { props: { kind: "icons" } },
} satisfies Record<string, Case.Input<typeof Specimen>>;
export const Specimens = Case.make(Specimen, examples);
