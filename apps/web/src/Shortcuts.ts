// How to edit on the picture and which keys the editor knows, behind one "?" button. The owner
// decides whether the sheet is open: the "?" key toggles it from anywhere, so the sheet only asks.
// Escape, a press outside and the window losing focus ask to close it; the focus then goes back to
// the button.
import { Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { keysOf } from "./actions.logic.ts";
import { Action } from "./domain/Editor.ts";
import { filterSheet, sheetOf } from "./Shortcuts.logic.ts";
import { Kbd } from "./ui/Kbd.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import * as UI from "./ui/Controls.ts";
import "./Shortcuts.css";

const ShortcutsProps = Schema.Struct({
  // The same list that binds the keys, so the sheet never names a key that does something else.
  actions: Schema.Array(Action),
  open: Schema.Boolean,
});
export type ShortcutsProps = typeof ShortcutsProps.Type;

const ShortcutsModel = Schema.Struct({
  tip: Schema.NullOr(Schema.String),
  // The sheet just closed and gave the focus back to its button: that focus is not a request for
  // the button's tooltip, which would then stay over the editor.
  hushed: Schema.Boolean,
  // Whether the sheet was open, so its closing can be told from the first look at it.
  wasOpen: Schema.Boolean,
  // What the filter at the top of the sheet says. Each opening starts with an empty one.
  filter: Schema.String,
});

export const ShortcutsMessage = UiSchema.TaggedEnum({
  RequestedOpenSheet: {},
  RequestedCloseSheet: {},
  // A click into the monitor lands in its frame, which the page cannot see. The window loses
  // focus then, so that closes the sheet too.
  BlurredWindow: {},
  // The owner opened the sheet, by the button or by the "?" key.
  OpenedSheet: {},
  // The owner closed it the same way. The first look, while it was never open, is not a close.
  ClosedSheet: {},
  ClickedTour: {},
  TypedFilter: { text: Schema.String },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
});

export const ShortcutsEvents = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  RequestedTour: {},
});
export type ShortcutsEvents = typeof ShortcutsEvents.Type;

const LABEL = "Shortcuts and how to edit on the picture";

export const Shortcuts = Html.component({
  name: "Shortcuts",
  restore: false,
  props: ShortcutsProps,
  model: ShortcutsModel,
  message: ShortcutsMessage,
  events: ShortcutsEvents,
}).make({
  init: () => ({ tip: null, hushed: false, wasOpen: false, filter: "" }),
  update: {
    RequestedOpenSheet: ($) => $.emit(ShortcutsEvents.RequestedOpen()),
    RequestedCloseSheet: ($) => $.emit(ShortcutsEvents.RequestedClose()),
    BlurredWindow: ($) => ($.props.open ? $.emit(ShortcutsEvents.RequestedClose()) : $.model),
    OpenedSheet: ($) => $.evolve({ tip: null, wasOpen: true, filter: "" }),
    ClosedSheet: ($) =>
      $.model.wasOpen ? $.evolve({ tip: null, hushed: true, wasOpen: false }) : $.model,
    // The sheet closes first, so the tour's first popover is not covered by it.
    ClickedTour: ($) =>
      $.emit(ShortcutsEvents.RequestedClose()).emit(ShortcutsEvents.RequestedTour()),
    TypedFilter: ($, { text }) => $.evolve({ filter: text }),
    // No tooltip over the open sheet, nor for the focus the closed sheet gives back.
    RequestedOpenTip: ($, { key }) =>
      $.props.open || $.model.hushed ? $.evolve({ hushed: false }) : $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) =>
      $.evolve({ tip: (tip) => closeTip(tip, key), hushed: false }),
  },
  view: (h, model) => {
    const groups = filterSheet(sheetOf(h.props.actions), model.filter);
    return h.span.attr("data-c", "Shortcuts").children(
      Popover(h, {
        props: {
          open: h.props.open,
          side: "bottom",
          align: "end",
          sideOffset: 6,
          collisionPadding: 8,
          // The sheet is long: it stays below its button and scrolls, rather than jumping above it.
          collisionAvoidance: { side: "none" },
        },
        onEmit: {
          RequestedOpen: () => ShortcutsMessage.RequestedOpenSheet(),
          RequestedClose: () => ShortcutsMessage.RequestedCloseSheet(),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.span.class("anchor").children(
            Tip(
              h,
              popover
                .trigger({ element: h.button.class("help").attr("aria-label", LABEL) })
                .children("?"),
              {
                key: "help",
                text: LABEL,
                kbds: keysOf("shortcuts"),
                open: model.tip === "help" && !h.props.open,
                onRequestedOpen: ShortcutsMessage.RequestedOpenTip({ key: "help" }),
                onRequestedClose: ShortcutsMessage.RequestedCloseTip({ key: "help" }),
              },
            ),
            popover.portal(h.dialog.class("portal"))?.children(
              popover.positioner(h.div.class("positioner")).children(
                popover.popup(h.div.class("sheet").attr("aria-label", "Shortcuts")).children(
                  h.header.class("top").children(
                    popover.title(h.h2.class("title")).children("Shortcuts"),
                    popover.initialFocus(
                      UI.Input(h)
                        .class("filter")
                        .attr("type", "search")
                        .attr("aria-label", "Filter the shortcuts")
                        .attr("placeholder", "Filter by what it does or a key")
                        .value(model.filter)
                        .on("input", ({ value }) => ShortcutsMessage.TypedFilter({ text: value })),
                    ),
                  ),
                  groups.length === 0
                    ? h.p.class("none").children(`No shortcut says “${model.filter.trim()}”.`)
                    : h.div
                        .class("groups")
                        .children(
                          groups.map((group) =>
                            h.section
                              .key(group.title)
                              .children(
                                h.h3.children(group.title),
                                h.dl.children(
                                  group.rows.flatMap((row) => [
                                    row.how === undefined
                                      ? h.dt
                                          .key(`${row.key}-dt`)
                                          .children(row.kbds.map((key) => Kbd(h, key)))
                                      : h.dt
                                          .key(`${row.key}-dt`)
                                          .class("pointer")
                                          .children(row.how),
                                    h.dd.key(`${row.key}-dd`).children(row.does),
                                  ]),
                                ),
                              ),
                          ),
                        ),
                  h.button
                    .class("tour")
                    .on("click", ShortcutsMessage.ClickedTour())
                    .children("Take the tour"),
                ),
              ),
            ),
          ),
      }),
    );
  },
  subscriptions: ({ props }) => [
    Subscription.make("open", props.open, (open) =>
      Stream.make(open ? ShortcutsMessage.OpenedSheet() : ShortcutsMessage.ClosedSheet()),
    ),
    props.open && HtmlSubscription.onWindow("blur", ShortcutsMessage.BlurredWindow()),
  ],
});
