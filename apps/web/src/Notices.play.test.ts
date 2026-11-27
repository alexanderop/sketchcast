import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { TestClock } from "effect/testing";
import { Component } from "@effect/ui";

import type { ShownNotice } from "./domain/Editor.ts";
import {
  MarkTabTitle,
  NoticesEvents,
  NoticesNoDeps,
  RestoreTabTitle,
  TabTitle,
} from "./Notices.ts";

const done: ShownNotice = { id: 1, notice: { tone: "done", title: "Voice ready", inTab: true } };
const failed: ShownNotice = {
  id: 2,
  notice: { tone: "failed", title: "Render failed", inTab: true },
};

// The real Commands over a title kept in memory.
const NoticesTest = NoticesNoDeps.pipe(
  Component.provide(Layer.mergeAll(MarkTabTitle.layer, RestoreTabTitle.layer)),
);

describe("Notices on the clock", () => {
  it.layer(TabTitle.layerMemory("sketchcast").pipe(Layer.provideMerge(TestHost.layer())), {
    buildPerTest: true,
  })("timers and the title", (it) => {
    it.effect("dismisses a done note after six seconds, and leaves a failure", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(NoticesTest, { notices: [failed, done] });
        yield* TestClock.adjust("5999 millis");
        yield* play.expect(HtmlLocator.role("status")).toHaveText("Voice ready");
        assert.deepStrictEqual(play.root.emitted, []);
        yield* TestClock.adjust("1 millis");
        yield* play.expect(HtmlLocator.role("alert")).toHaveText("Render failed");
        assert.deepStrictEqual(play.root.emitted, [NoticesEvents.Dismissed({ id: 1 })]);
        yield* TestClock.adjust("1 minute");
        yield* play.expect(HtmlLocator.role("alert")).toExist();
        assert.deepStrictEqual(play.root.emitted, [NoticesEvents.Dismissed({ id: 1 })]);
      }),
    );

    it.effect("starts the timer over once the pointer leaves the notes", () =>
      Effect.gen(function* () {
        const region = HtmlLocator.role("region", { name: "Notifications (F8)" });
        const play = yield* HtmlPlay.make(NoticesTest, { notices: [done] });
        yield* TestClock.adjust("4 seconds");
        yield* play.fire(region, "mouseenter", { x: 0, y: 0 });
        yield* TestClock.adjust("10 seconds");
        assert.deepStrictEqual(play.root.emitted, []);
        yield* play.fire(region, "mouseleave", { x: 0, y: 0 });
        yield* TestClock.adjust("5 seconds");
        assert.deepStrictEqual(play.root.emitted, []);
        yield* TestClock.adjust("1 second");
        yield* play.expect(region).toExist();
        assert.deepStrictEqual(play.root.emitted, [NoticesEvents.Dismissed({ id: 1 })]);
      }),
    );

    it.effect("marks the title while the tab is hidden, and puts it back when it shows", () =>
      Effect.gen(function* () {
        const title = yield* TabTitle;
        const play = yield* HtmlPlay.make(NoticesTest, { notices: [] });
        yield* TestHost.setVisible(false);
        play.root.setProps({ notices: [failed] });
        yield* TestHost.settle;
        assert.strictEqual(yield* title.get, "✗ sketchcast");
        play.root.setProps({ notices: [failed, done] });
        yield* TestHost.settle;
        assert.strictEqual(yield* title.get, "✓ sketchcast");
        yield* TestHost.setVisible(true);
        yield* play.expect(HtmlLocator.role("alert")).toExist();
        assert.strictEqual(yield* title.get, "sketchcast");
      }),
    );
  });
});
