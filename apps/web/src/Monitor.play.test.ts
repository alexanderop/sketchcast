// The monitor with its real Commands and a fake server: the first build, a rebuild after a pause
// in the typing, and a build that fails. Frames never load on the test host, so the test sends
// `LoadedPage` where a page would.
import { Component } from "@effect/ui";
import { HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { TestClock } from "effect/testing";

import type { DraftVideo } from "./domain/Draft.ts";
import type { Program, ProgramFormat } from "./domain/State.ts";
import {
  BuildProgram,
  MonitorEvents,
  MonitorMessage,
  MonitorNoDeps,
  type MonitorProps,
} from "./Monitor.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";
import { EditorClient, EditorError } from "./services/EditorClient.ts";

const video: DraftVideo = {
  title: "Fixture",
  parts: [{ name: "Part", scenes: [{ type: "statement", say: "One.", text: "Hello" }] }],
};
const props: MonitorProps = {
  name: "intro",
  video,
  time: 0,
  playing: false,
  selectedScene: 0,
  tall: false,
  voice: "",
};

// The page names the title it was built from, so a test can tell versions apart.
const programOf = (draft: DraftVideo, format: ProgramFormat): Program => ({
  html: `<p>${draft.title} ${format}</p>`,
  total: 4,
  scenes: [{ start: 0, duration: 4, type: "statement" }],
  clips: [],
});

const MonitorTest = MonitorNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      BuildProgram.layer,
      WritePreference.layer.pipe(Layer.provide(Preferences.layerMemory())),
    ),
  ),
);

const frameA = Locator.attr("title", "Program monitor");
const frameB = Locator.attr("title", "Program monitor, next version");

describe("Monitor as a Play", () => {
  const builds: Array<string> = [];
  it.layer(
    EditorClient.layerTest({
      buildProgram: ({ draft, format }) =>
        Effect.sync(() => {
          builds.push(`${draft?.title} ${format}`);
          return programOf(draft ?? video, format);
        }),
    }).pipe(Layer.provideMerge(TestHost.layer())),
    { buildPerTest: true },
  )("against a server that builds", (it) => {
    it.effect("builds at once, then again once the typing pauses", () =>
      Effect.gen(function* () {
        builds.length = 0;
        const play = yield* HtmlPlay.make(MonitorTest, props);
        yield* play.expect(frameB).toHaveAttribute("srcdoc", "<p>Fixture wide</p>");
        play.root.send(MonitorMessage.LoadedPage({ frame: 1 }));
        yield* TestHost.settle;
        assert.deepStrictEqual(play.root.emitted, [
          MonitorEvents.Built({ program: programOf(video, "wide") }),
        ]);

        // Two edits in a row are one build, of the second.
        play.root.setProps({ ...props, video: { ...video, title: "One" } });
        yield* TestHost.settle;
        yield* TestClock.adjust("200 millis");
        play.root.setProps({ ...props, video: { ...video, title: "Two" } });
        yield* TestHost.settle;
        yield* TestClock.adjust("200 millis");
        assert.deepStrictEqual(builds, ["Fixture wide"]);
        yield* TestClock.adjust("200 millis");
        yield* play.expect(frameA).toHaveAttribute("srcdoc", "<p>Two wide</p>");
        assert.deepStrictEqual(builds, ["Fixture wide", "Two wide"]);
      }),
    );

    it.effect("builds the tall Short at once when the shape changes", () =>
      Effect.gen(function* () {
        builds.length = 0;
        const play = yield* HtmlPlay.make(MonitorTest, props);
        yield* TestHost.settle;
        play.root.setProps({ ...props, tall: true });
        yield* play.expect(frameB).toHaveAttribute("srcdoc", "<p>Fixture tall</p>");
        assert.deepStrictEqual(builds, ["Fixture wide", "Fixture tall"]);
      }),
    );
  });

  it.layer(
    EditorClient.layerTest({
      buildProgram: () => Effect.fail(new EditorError({ message: "Scene 1 needs a sentence" })),
    }).pipe(Layer.provideMerge(TestHost.layer())),
    { buildPerTest: true },
  )("against a server that cannot build", (it) => {
    it.effect("says it cannot draw the draft, and why", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(MonitorTest, props);
        yield* play
          .expect(Locator.text("cannot draw this yet"))
          .toHaveAttribute("title", "Scene 1 needs a sentence");
        yield* play.expect(frameA).toHaveAttribute("srcdoc", "");
      }),
    );
  });
});
