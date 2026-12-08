// In step with the server and the agent. The poll and the waveforms are Subscriptions, the list
// of videos is the `videos` query, and what the agent asks for (open, adopt, show a scene, report
// a stage) is in the Model.
import { Command, Component, Router, Subscription } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { CheckVersion, LoadChange, ReadPeaks, RunJob } from "./Editor.commands.ts";
import { Activity, EditorMessage, Job, SavePhase, type EditorModel } from "./Editor.def.ts";
import { closed, opened, programOf, props, stateOf, wrote } from "./Editor.fixtures.ts";
import { sceneEndTime, voiceSignature } from "./Editor.logic.ts";
import { AppRoute } from "./routes.ts";
import { EditorNoDeps } from "./Editor.ts";
import { draftOf } from "./domain/Draft.ts";
import type { Peaks } from "./domain/State.ts";
import { RefreshVideos } from "./queries/ListVideos.ts";
import { EditorError } from "./services/EditorClient.ts";
import { Preference, writePreference } from "./services/Preferences.ts";

const vapor = stateOf("vapor");
const ticked = EditorMessage.TickedPoll();
const peaksOf = (seconds: number): Peaks => ({ ai: [seconds] });

const start = (model: EditorModel = opened(vapor)) =>
  Effect.gen(function* () {
    const s = yield* Story.make(EditorNoDeps, props);
    return s.given(model, { videos: ["intro", "vapor"], summaries: [] });
  });

// Nothing listed yet: the first `loaded` of the list sends `ListedVideos`.
const startUnlisted = (model: EditorModel) =>
  Effect.gen(function* () {
    const s = yield* Story.make(EditorNoDeps, props);
    return s.given(model, { summaries: [] });
  });

describe("the poll", () => {
  it.effect("runs while the editor is mounted and asks for the version", () =>
    Effect.gen(function* () {
      const s = yield* start();
      assert.include(s.subscriptions, "poll");

      s.subscription("poll", ticked).expectExact(CheckVersion.make({ name: "vapor" }));
      assert.isTrue(s.model.checking);
      s.resolve(CheckVersion, EditorMessage.FailedCheckVersion());
    }),
  );

  it.effect("loads the script again when an agent in a terminal changed it", () =>
    Effect.gen(function* () {
      const changed = stateOf("vapor", [["ai"]], { version: 4 });
      const s = (yield* start())
        .subscription("poll", ticked)
        .resolve(CheckVersion, EditorMessage.SucceededCheckVersion({ name: "vapor", version: 4 }))
        .expectExact(LoadChange.make({ name: "vapor" }));

      s.resolve(LoadChange, EditorMessage.SucceededLoadChange({ state: changed }));
      assert.strictEqual(s.model.state, changed);
      assert.deepStrictEqual(s.model.draft, draftOf(changed.video));
      assert.isFalse(s.model.checking);
    }),
  );

  it.effect("does nothing more when the version is the one shown", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .subscription("poll", ticked)
        .resolve(CheckVersion, EditorMessage.SucceededCheckVersion({ name: "vapor", version: 3 }));
      s.expectNone();
      assert.isFalse(s.model.checking);
    }),
  );

  it.effect("tries again on the next tick when the check failed", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .subscription("poll", ticked)
        .resolve(CheckVersion, EditorMessage.FailedCheckVersion())
        .subscription("poll", ticked);
      s.expectExact(CheckVersion);
      s.resolve(CheckVersion, EditorMessage.FailedCheckVersion());
    }),
  );

  it.effect("does not start a second check while one is going", () =>
    Effect.gen(function* () {
      const s = (yield* start()).subscription("poll", ticked).subscription("poll", ticked);
      s.expectExact(CheckVersion);
      s.resolve(CheckVersion, EditorMessage.FailedCheckVersion());
    }),
  );

  const skipped: ReadonlyArray<[string, EditorModel]> = [
    ["you have unsaved changes", opened(vapor, { saving: SavePhase.Changed() })],
    ["a job runs", opened(vapor, { activity: Activity.Running({ job: Job.Undo(), waited: 0 }) })],
    ["the agent works", opened(vapor, { drafting: { ...closed.drafting, agentWorking: true } })],
    ["no video is open", closed],
  ];
  it.effect("skips while you edit, a job runs, the agent works, or nothing is open", () =>
    Effect.gen(function* () {
      for (const [, model] of skipped) {
        const s = (yield* start(model)).subscription("poll", ticked);
        s.expectNone();
      }
    }),
  );

  it.effect("asks for the videos again while the server is unreachable", () =>
    Effect.gen(function* () {
      const s = (yield* startUnlisted(closed)).loadFailed(
        "videos",
        new EditorError({ message: "down" }),
      );
      s.subscription("poll", ticked).expectExact(RefreshVideos);
      s.resolve(RefreshVideos, Component.noop);
    }),
  );

  it.effect("drops a change that arrives for a video no longer open", () =>
    Effect.gen(function* () {
      const s = (yield* start(opened(vapor, { checking: true }))).send(
        EditorMessage.SucceededLoadChange({ state: stateOf("other") }),
      );
      s.expectNone();
      assert.strictEqual(s.model.state, vapor);
      assert.isFalse(s.model.checking);
    }),
  );
});

describe("opening a video", () => {
  const load = (name: string) => RunJob.make({ name: "", job: Job.Load({ name }) });

  it.effect("opens the one that was open last time once the list arrives", () =>
    Effect.gen(function* () {
      const s = (yield* startUnlisted({ ...closed, lastVideo: "vapor" })).loaded("videos", [
        "intro",
        "vapor",
      ]);
      s.expectExact(load("vapor"));
      s.resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: vapor } }));
      assert.strictEqual(s.model.state, vapor);
      wrote(s);
    }),
  );

  it.effect("opens the first video when the remembered one is gone", () =>
    Effect.gen(function* () {
      const s = (yield* startUnlisted({ ...closed, lastVideo: "gone" })).loaded("videos", [
        "intro",
      ]);
      s.expectExact(load("intro"));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );

  it.effect("opens nothing while the list is empty", () =>
    Effect.gen(function* () {
      const s = (yield* startUnlisted(closed)).loaded("videos", []);
      s.expectNone();
    }),
  );

  it.effect("leaves the open video alone when the list changes, or while a job runs", () =>
    Effect.gen(function* () {
      const open = (yield* start()).send(EditorMessage.ListedVideos({ names: ["intro"] }));
      open.expectNone();
      const busy = (yield* start({
        ...closed,
        activity: Activity.Running({ job: Job.Undo(), waited: 0 }),
      })).send(EditorMessage.ListedVideos({ names: ["intro"] }));
      busy.expectNone();
    }),
  );

  it.effect("remembers the video and watches what the agent shows in it", () =>
    Effect.gen(function* () {
      const s = (yield* start(closed))
        .send(EditorMessage.ChangedVideoSelect({ name: "vapor" }))
        .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: vapor } }));
      assert.include(s.subscriptions, Subscription.keyOf("watchView", "vapor"));
      assert.strictEqual(s.model.lastVideo, "vapor");
      s.expectExact(writePreference(Preference.lastVideo, "vapor"));
      wrote(s);
    }),
  );

  it.effect("replaces the stream and drops a running check when another video opens", () =>
    Effect.gen(function* () {
      const intro = stateOf("intro");
      const s = (yield* start())
        .subscription("poll", ticked)
        .send(EditorMessage.ChangedVideoSelect({ name: "intro" }))
        .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: intro } }));
      assert.deepStrictEqual(
        s.interrupted.map((command) => command.name),
        ["editor/CheckVersion"],
      );
      assert.include(s.subscriptions, Subscription.keyOf("watchView", "intro"));
      assert.notInclude(s.subscriptions, Subscription.keyOf("watchView", "vapor"));
      assert.isFalse(s.model.checking);
      wrote(s);
    }),
  );
});

describe("the agent steering the editor", () => {
  const stream = Subscription.keyOf("watchView", "vapor");
  const watching = (patch: Partial<EditorModel> = {}) =>
    start(opened(vapor, { program: programOf(vapor), ...patch }));

  it.effect("shows the scene the agent names, within the scenes there are", () =>
    Effect.gen(function* () {
      const s = (yield* watching()).subscription(
        stream,
        EditorMessage.Viewed({ view: { type: "showScene", scene: 9 } }),
      );
      assert.strictEqual(s.model.selectedScene, 3);
      assert.strictEqual(s.model.time, sceneEndTime(programOf(vapor), 3));
      assert.isFalse(s.model.playing);
      // It never takes you away from the chat.
      assert.strictEqual(s.model.tab, "edit");
      assert.include(s.subscriptions, stream);
    }),
  );

  it.effect("plays from a scene unless the video already plays", () =>
    Effect.gen(function* () {
      const playFrom = EditorMessage.Viewed({ view: { type: "playFrom", scene: 1 } });
      const still = (yield* watching()).subscription(stream, playFrom);
      assert.isTrue(still.model.playing);
      assert.strictEqual(still.model.selectedScene, 1);

      const playing = (yield* watching({ playing: true })).subscription(stream, playFrom);
      assert.isTrue(playing.model.playing);
    }),
  );

  it.effect("loads the agent's change at once, goes to its scene and outlines what changed", () =>
    Effect.gen(function* () {
      const changed = { ...vapor, version: 4 };
      const s = (yield* watching())
        .subscription(
          stream,
          EditorMessage.Viewed({
            view: {
              type: "edited",
              by: "claude",
              edits: [
                { scene: 2, path: "text", mark: "text", before: '"A"', after: '"B"' },
                { scene: 2, path: "say", before: '"One."', after: '"Two."' },
                { scene: 3, path: "text", mark: "text", before: '"C"', after: '"D"' },
              ],
            },
          }),
        )
        .expectExact(LoadChange.make({ name: "vapor" }));
      assert.deepStrictEqual(s.model.agentEdit, { scene: 2, marks: ["text"] });
      assert.isNull(s.model.flash);

      s.resolve(LoadChange, EditorMessage.SucceededLoadChange({ state: changed }));
      assert.deepStrictEqual(s.model.flash, { id: 1, scene: 2, marks: ["text"] });
      assert.isNull(s.model.agentEdit);
      assert.strictEqual(s.model.selectedScene, 2);
      // It never takes you away from the chat.
      assert.strictEqual(s.model.tab, "edit");
      wrote(s);
    }),
  );

  it.effect("never outlines your own change, nor loads it over what you are typing", () =>
    Effect.gen(function* () {
      const edits = [{ scene: 1, path: "text", mark: "text", before: '"A"', after: '"B"' }];
      const yours = (yield* watching()).subscription(
        stream,
        EditorMessage.Viewed({ view: { type: "edited", by: "you", edits } }),
      );
      assert.isNull(yours.model.agentEdit);
      assert.isNull(yours.model.flash);

      const typing = (yield* watching({ saving: SavePhase.Changed() })).subscription(
        stream,
        EditorMessage.Viewed({ view: { type: "edited", by: "claude", edits } }),
      );
      // It waits for the chat to end, which brings the new script.
      assert.deepStrictEqual(typing.model.agentEdit, { scene: 1, marks: ["text"] });
      assert.isNull(typing.model.flash);
    }),
  );

  it.effect("passes on the stage the agent reports", () =>
    Effect.gen(function* () {
      const s = (yield* watching()).subscription(
        stream,
        EditorMessage.Viewed({ view: { type: "stage", stage: "sources", note: "3 of 5" } }),
      );
      assert.deepStrictEqual(s.model.drafting.stage, { stage: "sources", note: "3 of 5" });
    }),
  );
});

describe("the waveforms", () => {
  const voice = Subscription.keyOf("voice", voiceSignature(vapor));

  it.effect("are read again when a voice file may have changed, and the newest read counts", () =>
    Effect.gen(function* () {
      const s = yield* start();
      assert.include(s.subscriptions, voice);
      s.subscription(voice, EditorMessage.ChangedVoice()).subscription(
        voice,
        EditorMessage.ChangedVoice(),
      );
      assert.deepStrictEqual(
        s.interrupted.map((command) => command.args),
        [{ name: "vapor" }],
      );

      s.resolve(
        ReadPeaks,
        EditorMessage.SucceededReadPeaks({ name: "vapor", peaks: [peaksOf(1)] }),
      );
      assert.deepStrictEqual(s.model.peaks, [peaksOf(1)]);
    }),
  );

  it.effect("are read again when a recording replaces a voice", () =>
    Effect.gen(function* () {
      const s = yield* start();
      const take = stateOf(
        "vapor",
        [
          ["recorded", "none"],
          ["none", "none"],
        ],
        { version: 4 },
      );
      s.send(EditorMessage.UpdatedTeleprompterVideo({ state: take }));
      assert.include(s.subscriptions, Subscription.keyOf("voice", voiceSignature(take)));
      assert.notInclude(s.subscriptions, voice);
    }),
  );

  it.effect("are not read without an open video", () =>
    Effect.gen(function* () {
      const s = yield* start(closed);
      assert.isFalse(s.subscriptions.some((key) => key.startsWith("voice")));
      s.send(EditorMessage.ChangedVoice()).expectNone();
    }),
  );

  it.effect("ignore an answer for a video no longer open", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(
        EditorMessage.SucceededReadPeaks({ name: "intro", peaks: [peaksOf(1)] }),
      );
      assert.deepStrictEqual(s.model.peaks, []);
    }),
  );

  it.effect("keep the old ones when the read failed", () =>
    Effect.gen(function* () {
      const s = (yield* start(opened(vapor, { peaks: [peaksOf(2)] })))
        .subscription(voice, EditorMessage.ChangedVoice())
        .resolve(ReadPeaks, EditorMessage.FailedReadPeaks());
      assert.deepStrictEqual(s.model.peaks, [peaksOf(2)]);
    }),
  );
});

describe("the address", () => {
  const pending = (s: { pending: ReadonlyArray<{ command: { name: string } }> }) =>
    s.pending.map((each) => each.command.name);
  const video = (name: string, scene = 1) =>
    AppRoute.Video({ params: { name }, search: { scene } });

  it.effect("opens the video an address names in place of the remembered one", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(EditorNoDeps, { ...props, route: video("intro", 2) });
      assert.strictEqual(s.model.lastVideo, "intro");
      s.loaded("summaries", [])
        .loaded("videos", ["intro", "vapor"])
        .expectExact(RunJob.make({ name: "", job: Job.Load({ name: "intro" }) }));
      // The video opens on the scene the address names.
      s.resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: stateOf("intro") } }));
      assert.strictEqual(wrote(s).model.selectedScene, 1);
    }),
  );

  it.effect("opens no video on the plain address: that is the library", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(EditorNoDeps, { ...props, route: AppRoute.Home() });
      s.loaded("summaries", []).loaded("videos", ["intro", "vapor"]).expectNone();
      assert.isNull(s.model.state);
    }),
  );

  it.effect("goes to a video from its card, and back to the library with the video kept", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ClickedLibrary());
      assert.deepStrictEqual(pending(s), [Command.nameOf(Router.Push)]);
      s.resolve(Router.Push, "navigated");

      // In the library the open video stays loaded, and its address is not written back.
      s.send(EditorMessage.ChangedRoute({ route: AppRoute.Home() })).send(
        EditorMessage.MovedPlace(),
      );
      assert.strictEqual(s.model.left, "vapor");
      assert.strictEqual(s.model.state?.name, "vapor");
      s.expectNone();

      s.send(EditorMessage.PickedLibraryVideo({ name: "intro" }));
      assert.deepStrictEqual(pending(s), [Command.nameOf(Router.Push)]);
      s.resolve(Router.Push, "navigated");
    }),
  );

  it.effect(
    "writes a video that opens in the library as a new entry, and a scene over its own",
    () =>
      Effect.gen(function* () {
        // A new video was made from the library: nothing was open before it.
        const s = (yield* start(opened(vapor, { route: AppRoute.Home(), left: null }))).send(
          EditorMessage.MovedPlace(),
        );
        assert.deepStrictEqual(pending(s), [Command.nameOf(Router.Push)]);
        s.resolve(Router.Push, "navigated");

        // The Router reports the new address, and nothing more is written for it.
        s.send(EditorMessage.ChangedRoute({ route: video("vapor") })).send(
          EditorMessage.MovedPlace(),
        );
        s.expectNone();

        s.send(EditorMessage.SelectedOutlineScene({ index: 2 })).send(EditorMessage.MovedPlace());
        assert.deepStrictEqual(pending(s), [Command.nameOf(Router.Replace)]);
        s.resolve(Router.Replace, "navigated");
      }),
  );

  it.effect("makes another video a new entry, so Back returns to the one before", () =>
    Effect.gen(function* () {
      const s = (yield* start(opened(stateOf("intro"), { route: video("vapor") }))).send(
        EditorMessage.MovedPlace(),
      );
      assert.deepStrictEqual(pending(s), [Command.nameOf(Router.Push)]);
      s.resolve(Router.Push, "navigated");
    }),
  );

  it.effect("follows an address from outside: another scene is selected, another video opens", () =>
    Effect.gen(function* () {
      const s = (yield* start(opened(vapor, { route: video("vapor") }))).send(
        EditorMessage.ChangedRoute({ route: video("vapor", 3) }),
      );
      assert.strictEqual(s.model.selectedScene, 2);
      // A scene past the end is the last one.
      s.send(EditorMessage.ChangedRoute({ route: video("vapor", 99) }));
      assert.strictEqual(s.model.selectedScene, 3);
      s.expectNone();

      s.send(EditorMessage.ChangedRoute({ route: video("intro") })).expectExact(
        RunJob.make({ name: "vapor", job: Job.Load({ name: "intro" }) }),
      );
      s.resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: stateOf("intro") } }));
      assert.strictEqual(wrote(s).model.state?.name, "intro");
    }),
  );
});
