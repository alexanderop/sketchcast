import { Component } from "@effect/ui";
import { HtmlCommand } from "@effect/ui/html";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { ShownNotice } from "./domain/Editor.ts";
import {
  MarkTabTitle,
  Notices,
  NoticesEvents,
  NoticesMessage,
  RestoreTabTitle,
} from "./Notices.ts";

const done: ShownNotice = { id: 1, notice: { tone: "done", title: "Voice ready", inTab: true } };
const failed: ShownNotice = {
  id: 2,
  notice: { tone: "failed", title: "Render failed", description: "Chrome crashed", inTab: true },
};
const saved: ShownNotice = {
  id: 3,
  notice: { tone: "failed", title: "Could not save", inTab: false },
};
const rendered: ShownNotice = {
  id: 4,
  notice: { tone: "done", title: "Rendered", action: "ShowRender", inTab: true },
};

const VISIBILITY = "@effect/ui/html/visibility";
const F8 = '@effect/ui/html/document:"keydown"';
const BLUR = '@effect/ui/html/window:"blur"';
const FOCUS = '@effect/ui/html/window:"focus"';

describe("Notices", () => {
  it.effect("times out a done note, never a failure", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [done, failed] });
      assert.deepStrictEqual(s.subscriptions, [
        VISIBILITY,
        "shown:1",
        "shown:2",
        "timeout:1",
        F8,
        BLUR,
        FOCUS,
      ]);
      s.subscription("timeout:1", NoticesMessage.TimedOutNotice({ id: 1 })).emitted(
        NoticesEvents.Dismissed({ id: 1 }),
      );
    }),
  );

  it.effect("times out a tip, which is guidance and not a failure", () =>
    Effect.gen(function* () {
      const tip: ShownNotice = {
        id: 3,
        notice: { tone: "tip", title: "A terminal has no lines to highlight", inTab: false },
      };
      const s = yield* Story.make(Notices, { notices: [tip] });
      assert.include(s.subscriptions, "timeout:3");
      s.subscription("timeout:3", NoticesMessage.TimedOutNotice({ id: 3 })).emitted(
        NoticesEvents.Dismissed({ id: 3 }),
      );
    }),
  );

  it.effect(
    "holds the timers while the pointer or the focus is on the notes, or the window is away",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(Notices, { notices: [done] });
        const timers = () => s.subscriptions.filter((key) => key.startsWith("timeout"));
        s.send(NoticesMessage.EnteredNotes());
        assert.deepStrictEqual(timers(), []);
        s.send(NoticesMessage.LeftNotes());
        assert.deepStrictEqual(timers(), ["timeout:1"]);
        s.send(NoticesMessage.FocusedNotes());
        assert.deepStrictEqual(timers(), []);
        s.send(NoticesMessage.BlurredNotes()).send(NoticesMessage.BlurredWindow());
        assert.deepStrictEqual(timers(), []);
        s.send(NoticesMessage.FocusedWindow());
        assert.deepStrictEqual(timers(), ["timeout:1"]);
      }),
  );

  it.effect("listens for nothing but the tab while there are no notes", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [] });
      assert.deepStrictEqual(s.subscriptions, [VISIBILITY]);
    }),
  );

  it.effect("closes a note from its button", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [failed] });
      s.send(NoticesMessage.ClickedClose({ id: 2 })).emitted(NoticesEvents.Dismissed({ id: 2 }));
    }),
  );

  it.effect("asks to show the render, and closes that note", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [rendered] });
      s.send(NoticesMessage.ClickedShow({ id: 4 })).emitted(
        NoticesEvents.RequestedShowRender(),
        NoticesEvents.Dismissed({ id: 4 }),
      );
    }),
  );

  it.effect("closes every note on Escape", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [done, failed] });
      s.send(NoticesMessage.FocusedNotes())
        .send(NoticesMessage.PressedEscape())
        .emitted(NoticesEvents.Dismissed({ id: 1 }), NoticesEvents.Dismissed({ id: 2 }));
      assert.isFalse(s.model.focused);
    }),
  );

  it.effect("moves the focus to the notes on F8", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [failed] });
      s.send(NoticesMessage.PressedF8())
        .expectExact(HtmlCommand.Focus)
        .resolve(HtmlCommand.Focus, { found: true });
    }),
  );

  it.effect("marks the hidden tab for a note that asks for it, and puts the title back", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [] });
      s.subscription(VISIBILITY, NoticesMessage.ChangedVisibility({ visible: false }))
        .props({ notices: [failed] })
        .subscription("shown:2", NoticesMessage.ShowedNotice({ id: 2 }))
        .expectExact(MarkTabTitle.make({ plain: null, tone: "failed" }))
        .resolve(MarkTabTitle, NoticesMessage.CompletedMarkTabTitle({ plain: "sketchcast" }));
      assert.strictEqual(s.model.plain, "sketchcast");
      // A second note keeps the title from before the first mark.
      s.props({ notices: [failed, done] })
        .subscription("shown:1", NoticesMessage.ShowedNotice({ id: 1 }))
        .expectExact(MarkTabTitle.make({ plain: "sketchcast", tone: "done" }))
        .resolve(MarkTabTitle, NoticesMessage.CompletedMarkTabTitle({ plain: "sketchcast" }))
        .subscription(VISIBILITY, NoticesMessage.ChangedVisibility({ visible: true }))
        .expectExact(RestoreTabTitle.make({ plain: "sketchcast" }))
        .resolve(RestoreTabTitle, Component.noop);
      assert.isNull(s.model.plain);
    }),
  );

  it.effect(
    "leaves the title alone while the tab is on screen, or for a note that does not ask",
    () =>
      Effect.gen(function* () {
        const s = yield* Story.make(Notices, { notices: [done, saved] });
        assert.notInclude(s.subscriptions, "shown:3");
        s.send(NoticesMessage.ShowedNotice({ id: 1 }))
          .expectNone()
          .send(NoticesMessage.ChangedVisibility({ visible: false }))
          .send(NoticesMessage.ShowedNotice({ id: 3 }))
          .expectNone();
      }),
  );

  it.effect("puts the title back at once when the tab came back during the mark", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Notices, { notices: [failed] });
      s.send(NoticesMessage.ChangedVisibility({ visible: false }))
        .send(NoticesMessage.ShowedNotice({ id: 2 }))
        .expectExact(MarkTabTitle)
        .keepPending(MarkTabTitle)
        .send(NoticesMessage.ChangedVisibility({ visible: true }))
        .resolve(MarkTabTitle, NoticesMessage.CompletedMarkTabTitle({ plain: "sketchcast" }))
        .expectExact(RestoreTabTitle.make({ plain: "sketchcast" }))
        .resolve(RestoreTabTitle, Component.noop);
      assert.isNull(s.model.plain);
    }),
  );
});
