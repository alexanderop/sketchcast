// The notes of work that finished or failed, as toasts at the top right of the monitor, newest on
// top. The owner keeps the list and removes a note when told. A done note leaves after a while,
// unless the pointer or the focus is on the notes; a failure waits to be closed. A slow job that
// ended while the tab was hidden marks the tab's title until you come back.
import { Command, Component, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlCommand, HtmlSubscription } from "@effect/ui/html";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { ShownNotice } from "./domain/Editor.ts";
import { markedTitle, DONE_MS } from "./Notices.logic.ts";
import { isKey, KEYMAP } from "./keys.logic.ts";
import "./Notices.css";

const NoticesProps = Schema.Struct({
  // In the order they came; the owner keeps at most three.
  notices: Schema.Array(ShownNotice),
});
export type NoticesProps = typeof NoticesProps.Type;

const NoticesModel = Schema.Struct({
  // The tab is on screen, as `onVisibility` last said.
  visible: Schema.Boolean,
  // The title before the mark, while the tab is marked.
  plain: Schema.NullOr(Schema.String),
  // A done note waits while the pointer or the focus is on the notes, or the window is in the back.
  hovered: Schema.Boolean,
  focused: Schema.Boolean,
  away: Schema.Boolean,
});
type NoticesModel = typeof NoticesModel.Type;

export const NoticesMessage = UiSchema.TaggedEnum({
  ShowedNotice: { id: Schema.Number },
  TimedOutNotice: { id: Schema.Number },
  ClickedClose: { id: Schema.Number },
  ClickedShow: { id: Schema.Number },
  PressedEscape: {},
  PressedF8: {},
  ChangedVisibility: { visible: Schema.Boolean },
  CompletedMarkTabTitle: { plain: Schema.String },
  EnteredNotes: {},
  LeftNotes: {},
  FocusedNotes: {},
  BlurredNotes: {},
  BlurredWindow: {},
  FocusedWindow: {},
});
export type NoticesMessage = typeof NoticesMessage.Type;

export const NoticesEvents = UiSchema.TaggedEnum({
  // Remove this note: closed, timed out, or Escape on the notes.
  Dismissed: { id: Schema.Number },
  // The "Show" button of a render's note: open the rendered video.
  RequestedShowRender: {},
});
export type NoticesEvents = typeof NoticesEvents.Type;

// The tab's title. Its own service, so a test can read what was written without a document.
export interface TabTitleShape {
  readonly get: Effect.Effect<string>;
  readonly set: (title: string) => Effect.Effect<void>;
}

export class TabTitle extends Context.Service<TabTitle, TabTitleShape>()(
  "@sketchcast/web/Notices/TabTitle",
) {
  static readonly layerBrowser = Layer.succeed(
    TabTitle,
    TabTitle.of({
      get: Effect.sync(() => document.title),
      set: Effect.fn("TabTitle.set")((title: string) =>
        Effect.sync(() => {
          document.title = title;
        }),
      ),
    }),
  );

  static readonly layerMemory = (initial: string) =>
    Layer.sync(TabTitle, () => {
      let title = initial;
      return TabTitle.of({
        get: Effect.sync(() => title),
        set: Effect.fn("TabTitle.set")((next: string) =>
          Effect.sync(() => {
            title = next;
          }),
        ),
      });
    });
}

// Marks the title with how a job ended. `plain` is the title before an earlier mark, if the tab
// is marked already, so a second note does not mark the mark.
export class MarkTabTitle extends Command.Service<MarkTabTitle>()("notices/MarkTabTitle", {
  args: { plain: Schema.NullOr(Schema.String), tone: Schema.Literals(["done", "failed", "tip"]) },
  success: NoticesMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const title = yield* TabTitle;
      return ({ plain, tone }) =>
        Effect.gen(function* () {
          const before = plain ?? (yield* title.get);
          yield* title.set(markedTitle(before, tone));
          return NoticesMessage.CompletedMarkTabTitle({ plain: before });
        });
    }),
  );
}

export class RestoreTabTitle extends Command.Service<RestoreTabTitle>()("notices/RestoreTabTitle", {
  args: { plain: Schema.String },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const title = yield* TabTitle;
      return ({ plain }) => title.set(plain);
    }),
  );
}

// F8 moves the focus here.
const Region = Html.ref("Notices.region", "section");

const paused = (model: NoticesModel) => model.hovered || model.focused || model.away;

const findNotice = (notices: ReadonlyArray<ShownNotice>, id: number) =>
  notices.find((shown) => shown.id === id);

const CLOSE = "M18 6 6 18M6 6l12 12";

const NoticesDef = Html.component({
  name: "Notices",
  props: NoticesProps,
  model: NoticesModel,
  message: NoticesMessage,
  events: NoticesEvents,
  restore: (model) => ({ ...model, hovered: false, focused: false, away: false }),
});

// Every note on screen leaves: Escape on the notes closes them all.
const dismissAll = NoticesDef.update(($) =>
  $.props.notices.reduce(
    (step, { id }) => step.emit(NoticesEvents.Dismissed({ id })),
    $.evolve({ focused: false }),
  ),
);

export const NoticesNoDeps = NoticesDef.make({
  init: () => ({ visible: true, plain: null, hovered: false, focused: false, away: false }),
  update: {
    ShowedNotice: ($, { id }) => {
      const shown = findNotice($.props.notices, id);
      if (shown === undefined || !shown.notice.inTab || $.model.visible) return $.model;
      return $.set($.model).run(
        MarkTabTitle.make({ plain: $.model.plain, tone: shown.notice.tone }),
      );
    },
    TimedOutNotice: ($, { id }) => $.emit(NoticesEvents.Dismissed({ id })),
    ClickedClose: ($, { id }) => $.emit(NoticesEvents.Dismissed({ id })),
    ClickedShow: ($, { id }) =>
      $.emit(NoticesEvents.RequestedShowRender()).emit(NoticesEvents.Dismissed({ id })),
    PressedEscape: dismissAll,
    PressedF8: ($) => $.set($.model).run(HtmlCommand.focus(Region, () => Component.noop)),
    ChangedVisibility: ($, { visible }) =>
      visible && $.model.plain !== null
        ? $.evolve({ visible, plain: null }).run(RestoreTabTitle.make({ plain: $.model.plain }))
        : $.evolve({ visible }),
    // The tab may have come back while the title was being marked: put it back at once then.
    CompletedMarkTabTitle: ($, { plain }) =>
      $.model.visible ? $.set($.model).run(RestoreTabTitle.make({ plain })) : $.evolve({ plain }),
    EnteredNotes: ($) => $.evolve({ hovered: true }),
    LeftNotes: ($) => $.evolve({ hovered: false }),
    FocusedNotes: ($) => $.evolve({ focused: true }),
    BlurredNotes: ($) => $.evolve({ focused: false }),
    BlurredWindow: ($) => $.evolve({ away: true }),
    FocusedWindow: ($) => $.evolve({ away: false }),
  },
  subscriptions: ({ props, model }) => [
    HtmlSubscription.onVisibility((visible) => NoticesMessage.ChangedVisibility({ visible })),
    // Each note says once that it is on screen, so a hidden tab can be marked for it.
    ...props.notices.map(({ id, notice }) =>
      notice.inTab
        ? Subscription.make("shown", id, (id) => Stream.make(NoticesMessage.ShowedNotice({ id })))
        : false,
    ),
    // One timer per done note or tip while nothing holds the notes. A pause starts it over.
    ...(paused(model)
      ? []
      : props.notices.map(({ id, notice }) =>
          notice.tone !== "failed"
            ? Subscription.make("timeout", id, (id) =>
                Stream.fromEffect(
                  Effect.as(Effect.sleep(DONE_MS), NoticesMessage.TimedOutNotice({ id })),
                ),
              )
            : false,
        )),
    props.notices.length > 0 &&
      HtmlSubscription.onDocument(
        "keydown",
        (pressed) =>
          isKey(KEYMAP.notices.focus, pressed) ? NoticesMessage.PressedF8() : undefined,
        { preventDefault: true },
      ),
    props.notices.length > 0 && HtmlSubscription.onWindow("blur", NoticesMessage.BlurredWindow()),
    props.notices.length > 0 && HtmlSubscription.onWindow("focus", NoticesMessage.FocusedWindow()),
  ],
  view: (h) =>
    h.section
      .attr("data-c", "Notices")
      .ref(Region)
      .class(h.props.notices.length === 0 && "empty")
      .attrs({ role: "region", "aria-label": "Notifications (F8)", tabindex: "-1" })
      .on(
        "keydown",
        (pressed) =>
          isKey(KEYMAP.notices.dismiss, pressed) ? NoticesMessage.PressedEscape() : undefined,
        { preventDefault: true },
      )
      .on("mouseenter", NoticesMessage.EnteredNotes())
      .on("mouseleave", NoticesMessage.LeftNotes())
      .on("focusin", ({ within }) => (within ? undefined : NoticesMessage.FocusedNotes()))
      .on("focusout", ({ within }) => (within ? undefined : NoticesMessage.BlurredNotes()))
      .children(
        h.ol.children(
          [...h.props.notices].reverse().map(({ id, notice }) =>
            h.li
              .key(String(id))
              .class("note", notice.tone)
              .attrs(
                notice.tone === "failed"
                  ? { role: "alert", "aria-live": "assertive" }
                  : { role: "status", "aria-live": "polite" },
              )
              .attr("aria-atomic", "true")
              .children(
                h.div
                  .class("wrapper")
                  .children(
                    h.p.class("title").children(notice.title),
                    notice.description !== undefined &&
                      notice.description !== "" &&
                      h.p.class("description").children(notice.description),
                    notice.action === "ShowRender" &&
                      h.div
                        .class("actions")
                        .children(
                          h.button
                            .class("show")
                            .attr("type", "button")
                            .on("click", NoticesMessage.ClickedShow({ id }))
                            .children("Show"),
                        ),
                  ),
                h.button
                  .class("close")
                  .attrs({ type: "button", "aria-label": "Close" })
                  .on("click", NoticesMessage.ClickedClose({ id }))
                  .children(
                    h.svg
                      .attrs({
                        viewBox: "0 0 24 24",
                        fill: "none",
                        stroke: "currentColor",
                        "stroke-width": "2",
                        "stroke-linecap": "round",
                        "stroke-linejoin": "round",
                        "aria-hidden": "true",
                      })
                      .children(h.path.attr("d", CLOSE)),
                  ),
              ),
          ),
        ),
      ),
});

export const Notices = NoticesNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(MarkTabTitle.layer, RestoreTabTitle.layer).pipe(
      Layer.provide(TabTitle.layerBrowser),
    ),
  ),
);
