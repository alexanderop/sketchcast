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
import { keyRowsOf, ON_THE_PICTURE, PICTURE_KEYS } from "./Shortcuts.logic.ts";
import { Kbd } from "./ui/Kbd.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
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
  init: () => ({ tip: null, hushed: false, wasOpen: false }),
  update: {
    RequestedOpenSheet: ($) => $.emit(ShortcutsEvents.RequestedOpen()),
    RequestedCloseSheet: ($) => $.emit(ShortcutsEvents.RequestedClose()),
    BlurredWindow: ($) => ($.props.open ? $.emit(ShortcutsEvents.RequestedClose()) : $.model),
    OpenedSheet: ($) => $.evolve({ tip: null, wasOpen: true }),
    ClosedSheet: ($) =>
      $.model.wasOpen ? $.evolve({ tip: null, hushed: true, wasOpen: false }) : $.model,
    // The sheet closes first, so the tour's first popover is not covered by it.
    ClickedTour: ($) =>
      $.emit(ShortcutsEvents.RequestedClose()).emit(ShortcutsEvents.RequestedTour()),
    // No tooltip over the open sheet, nor for the focus the closed sheet gives back.
    RequestedOpenTip: ($, { key }) =>
      $.props.open || $.model.hushed ? $.evolve({ hushed: false }) : $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) =>
      $.evolve({ tip: (tip) => closeTip(tip, key), hushed: false }),
  },
  view: (h, model) =>
    h.span.attr("data-c", "Shortcuts").children(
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
            popover
              .portal(h.dialog.class("portal"))
              ?.children(
                popover
                  .positioner(h.div.class("positioner"))
                  .children(
                    popover
                      .popup(h.div.class("sheet").attr("aria-label", "Shortcuts"))
                      .children(
                        h.section.children(
                          h.h2.children("On the picture"),
                          h.dl.children(
                            ON_THE_PICTURE.flatMap((row) => [
                              h.dt.key(`how-${row.how}`).class("pointer").children(row.how),
                              h.dd.key(`does-${row.how}`).children(row.does),
                            ]),
                          ),
                        ),
                        h.section.children(
                          h.h2.children("Keys, with something selected on the picture"),
                          h.dl.children(
                            PICTURE_KEYS.flatMap((row) => [
                              h.dt
                                .key(`picture-${row.does}`)
                                .children(row.kbds.map((key) => Kbd(h, key))),
                              h.dd.key(`picture-does-${row.does}`).children(row.does),
                            ]),
                          ),
                        ),
                        h.section.children(
                          h.h2.children("Keys, when you are not typing in a field"),
                          h.dl.children(
                            keyRowsOf(h.props.actions).flatMap((row) => [
                              h.dt
                                .key(`keys-${row.id}`)
                                .children(row.kbds.map((key) => Kbd(h, key))),
                              h.dd.key(`does-${row.id}`).children(row.does),
                            ]),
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
    ),
  subscriptions: ({ props }) => [
    Subscription.make("open", props.open, (open) =>
      Stream.make(open ? ShortcutsMessage.OpenedSheet() : ShortcutsMessage.ClosedSheet()),
    ),
    props.open && HtmlSubscription.onWindow("blur", ShortcutsMessage.BlurredWindow()),
  ],
});
