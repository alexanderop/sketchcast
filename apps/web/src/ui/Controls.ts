// Return typed builders so refs, messages, kit triggers and form submission stay with the caller.
import type { Html } from "@effect/ui/html";
import { Switch as KitSwitch } from "@effect/ui-kit";
import "./Controls.css";

export const Button = <M>(
  h: Html.H<M>,
  variant: "default" | "solid" | "accent" | "ghost" = "default",
  size?: "small",
) => h.button.attr("type", "button").class("btn", variant !== "default" && variant, size);

export const IconButton = <M>(h: Html.H<M>, label: string) =>
  h.button.class("ui-icon-button").attrs({ type: "button", "aria-label": label });

export const Input = <M>(h: Html.H<M>) => h.input.attr("data-ui", "input");
export const Textarea = <M>(h: Html.H<M>) => h.textarea.attr("data-ui", "textarea");
export const Select = <M>(h: Html.H<M>) => h.select.attr("data-ui", "select");
export const Checkbox = <M>(h: Html.H<M>) => h.input.attr("type", "checkbox").class("ui-checkbox");
export const Slider = <M>(h: Html.H<M>) => h.input.attr("type", "range").class("ui-slider");
export const PropertyField = <M>(h: Html.H<M>, label: string) =>
  h.label.class("ui-field").children(h.span(label));

export const Switch = <M>(
  h: Html.H<M>,
  options: {
    readonly label: string;
    readonly checked: boolean;
    readonly onToggle: (checked: boolean) => M;
  },
) =>
  KitSwitch(h, {
    props: { checked: options.checked },
    onToggle: ({ checked }) => options.onToggle(checked),
    view: (parts) =>
      h.label
        .class("ui-setting")
        .children(
          parts.root(h.button.class("ui-switch")).children(parts.thumb(h.span.class("ui-thumb"))),
          options.label,
        ),
  });

export const SegmentedControl = <M>(h: Html.H<M>, label: string) =>
  h.span.class("ui-segments").attrs({ role: "group", "aria-label": label });
export const Segment = <M>(h: Html.H<M>, selected: boolean) =>
  h.button.attrs({ type: "button", "aria-pressed": String(selected) });
