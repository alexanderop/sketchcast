// Saving the draft, the slow jobs, exports, files you add and the notes they leave. An edit is a
// change from the scene form, a rearrangement a move in the outline, and what a job adopts or
// reports is what the Model shows.
import { Subscription } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { DownloadRender, RunJob, SaveScript, UploadMedia } from "./Editor.commands.ts";
import { EditorMessage, Job, type EditorModel } from "./Editor.def.ts";
import { closed, opened, props, stateOf, wrote } from "./Editor.fixtures.ts";
import { busyLabel, savedLabel } from "./Editor.logic.ts";
import { EditorNoDeps } from "./Editor.ts";
import { draftOf, type DraftVideo, type SceneData } from "./domain/Draft.ts";
import type { Notice } from "./domain/Editor.ts";
import type { VideoState } from "./domain/State.ts";
import { textsOf } from "./i18n/texts.ts";

const english = textsOf("en");
const deutsch = textsOf("de");
const onDisk = stateOf("vapor", undefined, { version: 4 });
const changedScene: SceneData = { type: "statement", text: "Changed", say: "Changed." };
const edit = EditorMessage.RequestedChangeSceneForm({ scene: changedScene });
const rearrange = EditorMessage.RequestedMoveOutlineScene({ index: 0, by: 1 });
const waited = EditorMessage.WaitedLongEnough();
const saved = (problems: ReadonlyArray<string> = [], state: VideoState = onDisk) =>
  EditorMessage.SucceededSaveScript({ problems, state });
const pause = (edits: number) => Subscription.keyOf("pause", edits);

const start = (model: EditorModel = opened()) =>
  Effect.gen(function* () {
    const s = yield* Story.make(EditorNoDeps, props);
    return s.given(model, { videos: ["vapor"], summaries: [] });
  });

const noticesOf = (model: EditorModel): ReadonlyArray<Notice> =>
  model.notices.map((shown) => shown.notice);

const runJob = (job: Job, name = "vapor") => RunJob.make({ name, job });
const saveOf = (model: EditorModel) =>
  SaveScript.make({ name: model.state!.name, draft: model.draft as DraftVideo });
const undo = Job.Undo();
const render = Job.Render({ thenExport: false });

describe("saving after an edit", () => {
  it.effect("waits for a pause, then saves and shows the saved state", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit);
      assert.strictEqual(savedLabel(s.model, english), "saving…");
      assert.strictEqual(savedLabel(s.model, deutsch), "speichert…");
      assert.include(s.subscriptions, pause(1));
      s.expectNone();

      s.subscription(pause(1), waited).expectExact(saveOf(s.model));
      s.resolve(SaveScript, saved());
      assert.strictEqual(savedLabel(s.model, english), "saved");
      assert.strictEqual(s.model.state, onDisk);
      s.expectNone();
    }),
  );

  it.effect("starts the pause again on each edit, so typing is one save", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).send(edit).send(edit);
      assert.include(s.subscriptions, pause(3));
      assert.notInclude(s.subscriptions, pause(1));
      s.expectNone();
    }),
  );

  it.effect("drops the save that is going when you edit again", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).subscription(pause(1), waited);
      const going = saveOf(s.model);
      s.send(edit);
      assert.deepStrictEqual(
        s.interrupted.map((command) => command.args),
        [going.args],
      );
      s.expectNone();
      assert.strictEqual(s.model.saving._tag, "Changed");
    }),
  );

  it.effect("ignores a save that answers after a newer edit", () =>
    Effect.gen(function* () {
      const s = yield* start(opened(undefined, { saving: { _tag: "Changed" } }));
      s.send(saved([], stateOf("vapor", undefined, { version: 1 })));
      assert.strictEqual(s.model.saving._tag, "Changed");
      assert.strictEqual(s.model.state?.version, 3);
      s.expectNone();
    }),
  );

  it.effect("saves at once when scenes are rearranged, and drops the pause", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).send(rearrange);
      assert.notInclude(s.subscriptions, pause(1));
      s.expectExact(SaveScript);
      assert.strictEqual(s.model.saving._tag, "Saving");
      s.resolve(SaveScript, saved());
    }),
  );

  it.effect("does nothing while no video is open", () =>
    Effect.gen(function* () {
      const s = (yield* start(closed)).send(edit).send(rearrange);
      assert.deepStrictEqual(s.model, closed);
      s.expectNone();
    }),
  );

  it.effect("keeps a draft that breaks a rule, with the reasons", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(rearrange).resolve(SaveScript, saved(["Scene 2: too long"]));
      assert.strictEqual(savedLabel(s.model, english), "not saved: fix the marked fields");
      assert.deepStrictEqual(s.model.problems, ["Scene 2: too long"]);
      assert.strictEqual(
        savedLabel(s.model, deutsch),
        "nicht gespeichert: markierte Felder korrigieren",
      );
      // The draft stays as you made it; the server's state is not taken.
      assert.strictEqual(s.model.state?.version, 3);
      s.expectNone();
    }),
  );

  it.effect("keeps showing the problems while the fix is being saved", () =>
    Effect.gen(function* () {
      const s = (yield* start(
        opened(undefined, { saving: { _tag: "Unsaved" }, problems: ["Scene 2: too long"] }),
      )).send(edit);
      assert.strictEqual(savedLabel(s.model, english), "not saved: fix the marked fields");

      s.subscription(pause(1), waited).resolve(SaveScript, saved());
      assert.deepStrictEqual(s.model.problems, []);
      assert.strictEqual(savedLabel(s.model, english), "saved");
    }),
  );

  it.effect("shows why a save failed and keeps the draft unsaved", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(rearrange)
        .resolve(SaveScript, EditorMessage.FailedSaveScript({ message: "The server is gone" }));
      assert.deepStrictEqual(noticesOf(s.model), [
        {
          tone: "failed",
          title: "Could not save the script",
          description: "The server is gone",
          inTab: false,
        },
      ]);
      assert.strictEqual(s.model.saving._tag, "Unsaved");
    }),
  );

  it.effect("says nothing when a save only found problems with the rules", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(rearrange).resolve(SaveScript, saved(["bad"]));
      assert.deepStrictEqual(s.model.notices, []);
    }),
  );
});

describe("a new state from elsewhere", () => {
  it.effect("replaces the draft and drops a save that is still waiting", () =>
    Effect.gen(function* () {
      const fromChat = stateOf("vapor", [["ai"]], { version: 9 });
      const s = (yield* start(
        opened(undefined, { saving: { _tag: "Changed" }, problems: ["old"] }),
      )).send(EditorMessage.UpdatedChatVideo({ state: fromChat }));
      assert.strictEqual(s.model.saving._tag, "Saved");
      assert.deepStrictEqual(s.model.problems, []);
      assert.strictEqual(s.model.state, fromChat);
      assert.deepStrictEqual(s.model.draft, draftOf(fromChat.video));
      assert.notInclude(s.subscriptions, pause(0));
    }),
  );

  it.effect("leaves your edits alone when it keeps the draft", () =>
    Effect.gen(function* () {
      const take = stateOf(
        "vapor",
        [
          ["recorded", "none"],
          ["none", "none"],
        ],
        { version: 5 },
      );
      const s = (yield* start()).send(edit);
      const mine = s.model.draft;
      s.send(EditorMessage.UpdatedTeleprompterVideo({ state: take }));
      assert.strictEqual(s.model.saving._tag, "Changed");
      assert.strictEqual(s.model.draft, mine);
      assert.strictEqual(s.model.state, take);
      assert.include(s.subscriptions, pause(1));
    }),
  );

  it.effect("replaces the draft anyway when there is none yet", () =>
    Effect.gen(function* () {
      const first = stateOf("first");
      const s = (yield* start(closed)).send(
        EditorMessage.UpdatedTeleprompterVideo({ state: first }),
      );
      assert.deepStrictEqual(s.model.draft, draftOf(first.video));
      wrote(s);
    }),
  );
});

describe("a slow job", () => {
  it.effect("shows what it does and counts the seconds until it ends", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ClickedUndo());
      assert.strictEqual(busyLabel(s.model.activity, english), "Undoing");
      s.expectExact(runJob(undo));
      assert.include(s.subscriptions, "jobClock");

      s.subscription("jobClock", EditorMessage.TickedJob());
      s.subscription("jobClock", EditorMessage.TickedJob());
      assert.deepStrictEqual(s.model.activity, { _tag: "Running", job: undo, waited: 2 });

      const undone = stateOf("vapor", [["none"]], { version: 2 });
      s.resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: undone } }));
      assert.strictEqual(busyLabel(s.model.activity, english), "");
      assert.notInclude(s.subscriptions, "jobClock");
      assert.strictEqual(s.model.state, undone);
      assert.deepStrictEqual(s.model.draft, draftOf(undone.video));
    }),
  );

  it.effect("names the version it switches to", () =>
    Effect.gen(function* () {
      const menu = (source: "ai" | "recorded") =>
        EditorMessage.ChoseTimelineMenu({ does: { _tag: "UseVoice", line: 3, source } });
      const toAi = (yield* start()).send(menu("ai"));
      assert.strictEqual(busyLabel(toAi.model.activity, english), "Switching to the AI draft");
      assert.strictEqual(busyLabel(toAi.model.activity, deutsch), "Wechsel zum KI-Entwurf");
      toAi.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
      const toYours = (yield* start()).send(menu("recorded"));
      assert.strictEqual(busyLabel(toYours.model.activity, english), "Switching to your recording");
      assert.strictEqual(busyLabel(toYours.model.activity, deutsch), "Wechsel zu deiner Aufnahme");
      toYours.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
    }),
  );

  it.effect("keeps your edits when it only changes the voice of a sentence", () =>
    Effect.gen(function* () {
      const after = stateOf(
        "vapor",
        [
          ["none", "none"],
          ["none", "none"],
        ],
        { version: 7 },
      );
      const s = (yield* start())
        .send(edit)
        .send(EditorMessage.ChoseTimelineMenu({ does: { _tag: "RemoveTake", line: 3 } }));
      const mine = s.model.draft;
      s.resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: after } }));
      assert.strictEqual(s.model.draft, mine);
      assert.strictEqual(s.model.state, after);
    }),
  );

  it.effect("ends without a new state, as a Short does, and says where the file is", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.RequestedShortVideoSettings({ part: 2 }))
        .resolve(SaveScript, saved())
        .expectExact(runJob(Job.Short({ part: 2 })))
        .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { file: "/out/short.mp4" } }));
      assert.deepStrictEqual(s.model.activity, { _tag: "Idle" });
      assert.strictEqual(s.model.short, "/out/short.mp4");
      assert.deepStrictEqual(noticesOf(s.model), [
        {
          tone: "done",
          title: "The Short of part 2 is ready",
          description: "/out/short.mp4",
          inTab: true,
        },
      ]);
    }),
  );

  it.effect("shows why it failed", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedUndo())
        .resolve(RunJob, EditorMessage.FailedRunJob({ message: "Nothing to undo" }));
      assert.deepStrictEqual(noticesOf(s.model), [
        { tone: "failed", title: "Could not undo", description: "Nothing to undo", inTab: false },
      ]);
      assert.deepStrictEqual(s.model.activity, { _tag: "Idle" });
      assert.notInclude(s.subscriptions, "jobClock");
    }),
  );

  it.effect("says nothing when a quick job worked", () =>
    Effect.gen(function* () {
      const chosen = opened(stateOf("vapor", [["recorded", "ai"]]), { selectedLine: 0 });
      const quick = [
        EditorMessage.ChangedVideoSelect({ name: "vapor" }),
        EditorMessage.ClickedUndo(),
        EditorMessage.ClickedRedo(),
        EditorMessage.ClickedPartBackToAi(),
        EditorMessage.ClickedUseVoice({ source: "ai" }),
        EditorMessage.ClickedRemoveTake(),
      ];
      for (const message of quick) {
        const s = (yield* start(chosen))
          .send(message)
          .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: chosen.state! } }));
        assert.deepStrictEqual(s.model.notices, [], message._tag);
      }
    }),
  );

  it.effect("says when the AI voice is ready, and marks the tab", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ChoseStep({ id: "voice" }))
        .expectExact(runJob(Job.Voice()))
        .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: onDisk } }));
      assert.deepStrictEqual(noticesOf(s.model), [
        { tone: "done", title: "The AI voice is ready", inTab: true },
      ]);
    }),
  );

  it.effect("says that the AI voice failed, and why", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ChoseStep({ id: "voice" }))
        .resolve(RunJob, EditorMessage.FailedRunJob({ message: "No voice sample" }));
      assert.deepStrictEqual(noticesOf(s.model), [
        {
          tone: "failed",
          title: "The AI voice failed",
          description: "No voice sample",
          inTab: true,
        },
      ]);
    }),
  );

  it.effect("does not start a second job while one runs", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedUndo())
        .send(EditorMessage.ClickedRedo());
      s.expectExact(runJob(undo));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
    }),
  );

  it.effect("ignores a tick or an answer that arrives after it ended", () =>
    Effect.gen(function* () {
      const model = opened();
      const s = (yield* start(model))
        .send(EditorMessage.TickedJob())
        .send(EditorMessage.SucceededRunJob({ result: { state: stateOf("late") } }))
        .send(EditorMessage.FailedRunJob({ message: "late" }));
      assert.deepStrictEqual(s.model, model);
      s.expectNone();
    }),
  );
});

describe("a job that reads the script from disk", () => {
  it.effect("saves the draft first and renders once the save answered", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).send(EditorMessage.ClickedRenderAgain());
      assert.strictEqual(busyLabel(s.model.activity, english), "Rendering the video");
      assert.notInclude(s.subscriptions, pause(1));
      s.expectExact(SaveScript);

      s.resolve(SaveScript, saved());
      assert.strictEqual(s.model.activity._tag, "Running");
      assert.strictEqual(s.model.state, onDisk);
      s.expectExact(runJob(render));

      s.resolve(
        RunJob,
        EditorMessage.SucceededRunJob({
          result: { state: stateOf("vapor", undefined, { rendered: 5 }), warnings: ["slow"] },
        }),
      );
      assert.deepStrictEqual(s.model.warnings, ["slow"]);
      assert.deepStrictEqual(noticesOf(s.model), [
        { tone: "done", title: "The render is ready", action: "ShowRender", inTab: true },
      ]);
    }),
  );

  it.effect("says where the thumbnail is once it is made", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.RequestedThumbnailVideoSettings())
        .resolve(SaveScript, saved())
        .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { file: "/out/thumbnail.png" } }));
      assert.strictEqual(s.model.thumbnail, "/out/thumbnail.png");
      assert.deepStrictEqual(noticesOf(s.model), [
        {
          tone: "done",
          title: "The thumbnail is ready",
          description: "/out/thumbnail.png",
          inTab: true,
        },
      ]);
    }),
  );

  it.effect("saves even when nothing changed, so the file is surely current", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedThumbnailVideoSettings());
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved()).resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );

  it.effect("waits for the newest save when you edit while it waits", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ClickedRenderAgain()).send(edit);
      assert.strictEqual(s.interrupted.length, 1);
      assert.strictEqual(s.model.activity._tag, "Queued");

      s.subscription(pause(1), waited).resolve(SaveScript, saved());
      s.expectExact(runJob(render));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );

  it.effect("still starts when the save failed", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedRenderAgain())
        .resolve(SaveScript, EditorMessage.FailedSaveScript({ message: "offline" }));
      s.expectExact(runJob(render));
      assert.strictEqual(s.model.notices.length, 1);
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );

  it.effect("still starts when the save found problems", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedRenderAgain())
        .resolve(SaveScript, saved(["bad"]));
      s.expectExact(runJob(render));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );

  it.effect("still starts when a new state replaced the draft it waited for", () =>
    Effect.gen(function* () {
      const loaded = stateOf("vapor", [["ai"]], { version: 8 });
      const s = (yield* start())
        .send(EditorMessage.ClickedRenderAgain())
        .send(EditorMessage.UpdatedChatVideo({ state: loaded }));
      assert.strictEqual(s.interrupted.length, 1);
      assert.strictEqual(s.model.state, loaded);
      s.expectExact(runJob(render));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );
});

describe("exporting", () => {
  const rendered = stateOf("vapor", undefined, {
    rendered: 5,
    file: { path: "/out/a.mp4", megabytes: 3, seconds: 16 },
  });

  it.effect("downloads at once when the render is current", () =>
    Effect.gen(function* () {
      const s = (yield* start(opened(rendered))).send(EditorMessage.ClickedExport());
      s.expectExact(
        DownloadRender.make({
          name: "vapor",
          rendered: 5,
          title: "Video vapor",
          path: "/out/a.mp4",
        }),
      );
      s.resolve(
        DownloadRender,
        EditorMessage.CompletedDownloadRender({ title: "Intro", path: "/out/a.mp4" }),
      );
      assert.deepStrictEqual(noticesOf(s.model), [
        {
          tone: "done",
          title: "Exported",
          description: "Intro.mp4 is in your downloads and at /out/a.mp4",
          inTab: false,
        },
      ]);
    }),
  );

  it.effect("renders first when the render is out of date, then downloads", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedExport())
        .resolve(SaveScript, saved())
        .expectExact(runJob(Job.Render({ thenExport: true })))
        .resolve(RunJob, EditorMessage.SucceededRunJob({ result: { state: rendered } }));
      assert.strictEqual(s.model.state, rendered);
      s.expectExact(DownloadRender);
      // An export says so itself once the file is downloaded.
      assert.deepStrictEqual(s.model.notices, []);
      s.resolve(
        DownloadRender,
        EditorMessage.CompletedDownloadRender({ title: "Video vapor", path: "/out/a.mp4" }),
      );
    }),
  );

  it.effect("does not download when the render failed", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(EditorMessage.ClickedExport())
        .resolve(SaveScript, saved())
        .resolve(RunJob, EditorMessage.FailedRunJob({ message: "render broke" }));
      s.expectNone();
      assert.deepStrictEqual(noticesOf(s.model), [
        { tone: "failed", title: "The render failed", description: "render broke", inTab: true },
      ]);
    }),
  );

  it.effect("waits while another job runs", () =>
    Effect.gen(function* () {
      const s = (yield* start(opened(rendered)))
        .send(EditorMessage.ClickedUndo())
        .send(EditorMessage.ClickedExport());
      s.expectExact(runJob(undo));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );

  it.effect("shows the render when it is current, and renders when it is not", () =>
    Effect.gen(function* () {
      const fresh = (yield* start(opened(rendered))).send(
        EditorMessage.ChoseStep({ id: "render" }),
      );
      assert.isTrue(fresh.model.showRendered);
      fresh.expectNone().send(EditorMessage.RequestedCloseRendered());
      assert.isFalse(fresh.model.showRendered);

      const stale = (yield* start()).send(EditorMessage.ChoseStep({ id: "render" }));
      stale.expectExact(SaveScript);
      stale
        .resolve(SaveScript, saved())
        .resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
    }),
  );
});

describe("adding a file", () => {
  const file = new File(["png"], "release.png", { type: "image/png" });
  const shot: SceneData = {
    type: "shot",
    image: "",
    say: "The release.",
    focus: { x: 0, y: 0, w: 1, h: 1 },
  };
  const withShot = (): EditorModel => {
    const model = opened();
    const draft = model.draft!;
    return {
      ...model,
      draft: {
        ...draft,
        parts: [
          { ...draft.parts[0]!, scenes: [shot, ...draft.parts[0]!.scenes.slice(1)] },
          ...draft.parts.slice(1),
        ],
      },
    };
  };
  const withTheShot = stateOf("vapor", undefined, { shots: ["release.png"], version: 6 });
  const outcome = { image: "shots/release.png", state: withTheShot };

  it.effect("uploads it, shows the new state and puts the file into the scene", () =>
    Effect.gen(function* () {
      const s = (yield* start(withShot())).send(EditorMessage.ChoseDropFile({ file }));
      s.expectExact(UploadMedia.make({ name: "vapor", file, use: "scene" }));

      s.resolve(UploadMedia, EditorMessage.SucceededUploadMedia({ use: "scene", outcome }));
      assert.strictEqual(s.model.state, withTheShot);
      assert.deepStrictEqual(s.model.draft!.parts[0]!.scenes[0], {
        type: "shot",
        image: "shots/release.png",
        say: "The release.",
      });
      // The file is in the draft, so the draft is saved at once.
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved());
    }),
  );

  it.effect("keeps a file of the media panel in the folder and leaves the scene alone", () =>
    Effect.gen(function* () {
      const model = withShot();
      const s = (yield* start(model)).send(EditorMessage.RequestedUploadMedia({ file }));
      s.expectExact(UploadMedia.make({ name: "vapor", file, use: "library" }));
      s.resolve(UploadMedia, EditorMessage.SucceededUploadMedia({ use: "library", outcome }));
      assert.strictEqual(s.model.state, withTheShot);
      assert.strictEqual(s.model.draft, model.draft);
      s.expectNone();
    }),
  );

  it.effect("puts music under the whole video and saves at once", () =>
    Effect.gen(function* () {
      const music = { image: "music/bed.mp3", state: withTheShot };
      const s = (yield* start())
        .send(EditorMessage.ChoseVideoSettingsMusic({ file }))
        .resolve(UploadMedia, EditorMessage.SucceededUploadMedia({ use: "music", outcome: music }));
      assert.deepStrictEqual(s.model.draft!.music, { file: "music/bed.mp3" });
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved());
    }),
  );

  it.effect("leaves the scene alone when the file is not for it", () =>
    Effect.gen(function* () {
      const model = opened();
      const s = (yield* start(model))
        .send(EditorMessage.ChoseSceneFormFile({ file }))
        .resolve(UploadMedia, EditorMessage.SucceededUploadMedia({ use: "scene", outcome }));
      assert.strictEqual(s.model.draft, model.draft);
      s.expectNone();
    }),
  );

  it.effect("does not wait for a job that is running", () =>
    Effect.gen(function* () {
      const s = (yield* start(withShot()))
        .send(EditorMessage.ClickedUndo())
        .send(EditorMessage.ChoseDropFile({ file }));
      s.expectExact(runJob(undo), UploadMedia);
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "x" }));
      s.resolve(UploadMedia, EditorMessage.FailedUploadMedia({ message: "x" }));
    }),
  );

  it.effect("shows why an upload failed, and stops counting it", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ChoseDropFile({ file }));
      assert.strictEqual(s.model.uploads, 1);
      s.resolve(UploadMedia, EditorMessage.FailedUploadMedia({ message: "File too large" }));
      assert.strictEqual(s.model.uploads, 0);
      assert.deepStrictEqual(noticesOf(s.model), [
        {
          tone: "failed",
          title: "Could not add the file",
          description: "File too large",
          inTab: false,
        },
      ]);
    }),
  );

  it.effect("knows a file is being added until the upload ends", () =>
    Effect.gen(function* () {
      const s = (yield* start(withShot())).send(EditorMessage.ChoseDropFile({ file }));
      assert.strictEqual(s.model.uploads, 1);
      s.resolve(UploadMedia, EditorMessage.SucceededUploadMedia({ use: "scene", outcome }));
      assert.strictEqual(s.model.uploads, 0);
      s.resolve(SaveScript, saved());
    }),
  );

  it.effect("says why a file was refused, and uploads nothing", () =>
    Effect.gen(function* () {
      const reason = "A screenshot scene takes a PNG, JPG or WebP picture";
      const s = (yield* start()).send(EditorMessage.RejectedDropFile({ reason }));
      assert.strictEqual(s.model.uploads, 0);
      s.expectNone();
      assert.deepStrictEqual(noticesOf(s.model), [
        { tone: "failed", title: "Could not add the file", description: reason, inTab: false },
      ]);
    }),
  );

  it.effect("does nothing without an open video", () =>
    Effect.gen(function* () {
      const s = (yield* start(closed)).send(EditorMessage.ChoseDropFile({ file }));
      s.expectNone();
    }),
  );
});

describe("the notes on screen", () => {
  it.effect("keep the newest three, each with an id of its own", () =>
    Effect.gen(function* () {
      const s = yield* start();
      for (const reason of ["one", "two", "three", "four"])
        s.send(EditorMessage.RejectedDropFile({ reason }));
      assert.deepStrictEqual(
        s.model.notices.map(({ id, notice }) => [id, notice.description]),
        [
          [2, "two"],
          [3, "three"],
          [4, "four"],
        ],
      );

      s.send(EditorMessage.DismissedNotice({ id: 3 }));
      assert.deepStrictEqual(
        s.model.notices.map(({ id }) => id),
        [2, 4],
      );
    }),
  );

  it.effect("open the rendered video from a note's button", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.RequestedShowRenderNotices());
      assert.isTrue(s.model.showRendered);
    }),
  );
});

// Found by exploring: an Undo or Redo pressed before the header said "saved" lost the edit for
// good and undid the step before it. See exploration/runs/2026-12-07-undo-autosave/report.md.
describe("undo and redo with an edit not saved yet", () => {
  const redo = Job.Redo();
  const asSaved = opened().draft;

  it.effect("saves an edit waiting for the pause, then undoes it", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).send(EditorMessage.ClickedUndo());
      assert.strictEqual(s.model.activity._tag, "Queued");
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved()).expectExact(runJob(undo));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
    }),
  );

  it.effect("waits for a save that is going before it undoes", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(edit)
        .subscription(pause(1), waited)
        .send(EditorMessage.ClickedUndo());
      assert.strictEqual(s.model.activity._tag, "Queued");
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved()).expectExact(runJob(undo));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
    }),
  );

  it.effect("drops an edit that cannot be saved instead of undoing a saved step", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(edit)
        .subscription(pause(1), waited)
        .resolve(SaveScript, saved(["Say is empty"]));
      assert.strictEqual(s.model.saving._tag, "Unsaved");
      s.send(EditorMessage.ClickedUndo());
      s.expectNone();
      assert.deepStrictEqual(s.model.draft, asSaved);
      assert.strictEqual(s.model.saving._tag, "Saved");
      assert.deepStrictEqual(s.model.problems, []);
    }),
  );

  it.effect("drops the edit when the save before an undo finds a problem", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(edit)
        .send(EditorMessage.ClickedUndo())
        .resolve(SaveScript, saved(["Say is empty"]));
      s.expectNone();
      assert.deepStrictEqual(s.model.activity, { _tag: "Idle" });
      assert.deepStrictEqual(s.model.draft, asSaved);
      assert.strictEqual(s.model.saving._tag, "Saved");
    }),
  );

  it.effect("drops the edit when the save before an undo fails", () =>
    Effect.gen(function* () {
      const s = (yield* start())
        .send(edit)
        .send(EditorMessage.ClickedUndo())
        .resolve(SaveScript, EditorMessage.FailedSaveScript({ message: "offline" }));
      s.expectNone();
      assert.deepStrictEqual(s.model.activity, { _tag: "Idle" });
      assert.deepStrictEqual(s.model.draft, asSaved);
    }),
  );

  it.effect("keeps a new edit and does not redo over it", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit);
      const mine = s.model.draft;
      s.send(EditorMessage.ClickedRedo());
      s.expectNone();
      assert.deepStrictEqual(s.model.activity, { _tag: "Idle" });
      assert.strictEqual(s.model.draft, mine);
      assert.strictEqual(s.model.saving._tag, "Changed");
    }),
  );

  it.effect("saves first when undo comes from the keyboard", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).send(EditorMessage.PressedShortcut({ id: "undo" }));
      assert.strictEqual(s.model.activity._tag, "Queued");
      s.expectExact(SaveScript);
      s.resolve(SaveScript, saved()).expectExact(runJob(undo));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
    }),
  );

  it.effect("does not redo over a new edit from the keyboard", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(edit).send(EditorMessage.PressedShortcut({ id: "redo" }));
      s.expectNone();
      assert.strictEqual(s.model.saving._tag, "Changed");
    }),
  );

  it.effect("still redoes at once when everything is saved", () =>
    Effect.gen(function* () {
      const s = (yield* start()).send(EditorMessage.ClickedRedo());
      s.expectExact(runJob(redo));
      s.resolve(RunJob, EditorMessage.FailedRunJob({ message: "late" }));
    }),
  );
});
