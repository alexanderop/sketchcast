// The editor as it runs: the real Commands, query and Subscriptions against a fake server, an
// in-memory store and a fake speaker, on the test clock.
import { Component, Router } from "@effect/ui";
import { HtmlLocator, HtmlPlay, TestGlobalEvents } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { TestClock } from "effect/testing";

import { EditorMessage } from "./Editor.def.ts";
import { programOf, props, stateOf } from "./Editor.fixtures.ts";
import { Media } from "./Editor.media.ts";
import { EditorNoDeps, editorCommands } from "./Editor.ts";
import type { DraftVideo } from "./domain/Draft.ts";
import { AppRoute } from "./routes.ts";
import type { ViewCommand } from "./domain/State.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preference, Preferences, readInitialPreferences } from "./services/Preferences.ts";

const vapor = stateOf("vapor");
const voiced = stateOf("vapor", [
  ["ai", "ai"],
  ["ai", "ai"],
]);

// What the fake server was asked to do.
const calls = { opened: [] as Array<string>, saved: [] as Array<DraftVideo>, voiced: 0 };
const played = { played: [] as Array<string>, downloaded: [] as Array<string> };

const server = EditorClient.layerTest({
  listVideos: () => Effect.succeed(["intro", "vapor"]),
  getVideo: ({ name }) => Effect.sync(() => (calls.opened.push(name), stateOf(name))),
  saveScript: ({ draft }) =>
    Effect.sync(() => (calls.saved.push(draft), { problems: [], state: vapor })),
  scriptVersion: () => Effect.succeed({ version: vapor.version }),
  voicePeaks: () => Effect.succeed([]),
  generateVoice: () => Effect.sync(() => ((calls.voiced += 1), voiced)),
  watchView: () => Stream.never,
});

const EditorTest = EditorNoDeps.pipe(Component.provide(editorCommands));

const remembered = {
  ...props,
  initialPreferences: { ...props.initialPreferences, lastVideo: "vapor" },
};
// The address bar of a test: a history in memory that starts on the video's address.
const router = Router.memory({ routes: AppRoute, url: "/v/vapor" });
// The library: the plain address, with no video open.
const atLibrary = { ...props, route: AppRoute.Home() };

describe("the editor", () => {
  it.layer(
    Layer.mergeAll(server, Preferences.layerMemory(), Media.layerTest(played), router).pipe(
      Layer.provideMerge(TestHost.layer()),
    ),
    { buildPerTest: true },
  )("against a fake server", (it) => {
    it.effect("opens the remembered video, saves an edit after the pause, and runs a job", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(EditorTest, remembered);
        // The list arrives and the video open last time opens.
        yield* play.expect(Locator.tag("h1")).toHaveText("Video vapor");
        assert.deepStrictEqual(calls.opened, ["vapor"]);
        const stored = yield* (yield* Preferences).read(Preference.lastVideo.key);
        assert.deepStrictEqual(stored, Option.some("vapor"));

        // An edit waits for the pause, then the draft is written once.
        play.root.send(
          EditorMessage.RequestedChangeSceneForm({
            scene: { type: "statement", text: "Changed", say: "Changed." },
          }),
        );
        yield* TestHost.settle;
        assert.strictEqual(play.root.model()?.saving._tag, "Changed");
        yield* TestClock.adjust("600 millis");
        yield* TestHost.settle;
        assert.strictEqual(calls.saved.length, 1);
        assert.strictEqual(calls.saved[0]?.parts[0]?.scenes[0]?.text, "Changed");
        assert.strictEqual(play.root.model()?.saving._tag, "Saved");

        // The AI voice is a slow job: it runs, and its note appears.
        play.root.send(EditorMessage.ChoseStep({ id: "voice" }));
        yield* TestHost.settle;
        assert.strictEqual(calls.voiced, 1);
        assert.deepStrictEqual(
          play.root.model()?.notices.map(({ notice }) => notice.title),
          ["The AI voice is ready"],
        );
        assert.strictEqual(play.root.model()?.state, voiced);

        // A part plays sentence after sentence through the speaker.
        play.root.send(EditorMessage.RequestedListenOutlinePart({ part: 1 }));
        yield* TestHost.settle;
        assert.deepStrictEqual(
          played.played.map((url) => url.replace(/t=\d+$/, "")),
          ["/media/vapor/voice/2?", "/media/vapor/voice/3?"],
        );
        assert.strictEqual(play.root.model()?.audition._tag, "Silent");
      }),
    );
  });
});

// An open video, driven the way you drive it: the header's buttons, the keyboard, a dropped
// file, and the agent steering the editor from the server.
const before = stateOf("vapor", undefined, {
  video: { ...vapor.video, title: "Before the edit" },
  history: { undo: 0, redo: 1 },
});
const edited = stateOf("vapor", undefined, { history: { undo: 1, redo: 0 } });
const log = {
  undone: 0,
  redone: 0,
  uploaded: [] as Array<string>,
  saved: [] as Array<DraftVideo>,
};

// What the agent asks the editor to show, fed by the test.
class Steering extends Context.Service<Steering, Queue.Queue<ViewCommand>>()(
  "@sketchcast/web/test/Steering",
) {
  static readonly layer = Layer.effect(Steering, Queue.unbounded<ViewCommand>());
}

const studio = Layer.unwrap(
  Effect.gen(function* () {
    const steering = yield* Steering;
    return EditorClient.layerTest({
      listVideos: () => Effect.succeed(["vapor"]),
      getVideo: () => Effect.succeed(edited),
      scriptVersion: () => Effect.succeed({ version: edited.version }),
      voicePeaks: () => Effect.succeed([]),
      undoEdit: () => Effect.sync(() => ((log.undone += 1), before)),
      redoEdit: () => Effect.sync(() => ((log.redone += 1), edited)),
      uploadMedia: ({ file }) =>
        Effect.sync(
          () => (log.uploaded.push(file.name), { image: "music/bed.mp3", state: edited }),
        ),
      saveScript: ({ draft }) =>
        Effect.sync(() => (log.saved.push(draft), { problems: [], state: edited })),
      watchView: () => Stream.fromQueue(steering),
    });
  }),
).pipe(Layer.provideMerge(Steering.layer));

const press = (key: string) =>
  Effect.andThen(TestGlobalEvents.fire("document", "keydown", { key }), TestHost.settle);

// The Subscription reads the queue on its own fiber, which gets a turn before the host settles.
const agentAsks = (view: ViewCommand) =>
  Effect.flatMap(Effect.service(Steering), (steering) => Queue.offer(steering, view)).pipe(
    Effect.andThen(Effect.yieldNow),
    Effect.andThen(TestHost.settle),
  );

describe("an open video", () => {
  it.layer(
    Layer.mergeAll(
      studio,
      Preferences.layerMemory(),
      Media.layerTest({ played: [], downloaded: [] }),
      TestGlobalEvents.layer,
      router,
    ).pipe(Layer.provideMerge(TestHost.layer())),
    { buildPerTest: true },
  )("against a fake server", (it) => {
    const open = Effect.gen(function* () {
      const play = yield* HtmlPlay.make(EditorTest, remembered);
      yield* play.expect(Locator.tag("h1")).toHaveText("Video vapor");
      return play;
    });

    it.effect("takes an edit back with Undo and brings it again with Redo", () =>
      Effect.gen(function* () {
        const play = yield* open;
        yield* play.expect(HtmlLocator.role("button", { name: "Redo" })).toBeDisabled();

        yield* play.click(HtmlLocator.role("button", { name: "Undo" }));
        yield* play.expect(Locator.tag("h1")).toHaveText("Before the edit");
        yield* play.expect(HtmlLocator.role("button", { name: "Undo" })).toBeDisabled();

        yield* play.click(HtmlLocator.role("button", { name: "Redo" }));
        yield* play.expect(Locator.tag("h1")).toHaveText("Video vapor");
        assert.deepStrictEqual([log.undone, log.redone], [1, 1]);
      }),
    );

    it.effect("switches the header and the tabs to German, and remembers it", () =>
      Effect.gen(function* () {
        const play = yield* open;
        const language = HtmlLocator.role("combobox", { name: "Editor language" });
        yield* play.expect(language).toHaveValue("en");
        yield* play.expect(HtmlLocator.role("button", { name: "Undo" })).toExist();
        yield* play.expect(HtmlLocator.role("button", { name: "Inspector" })).toExist();

        yield* play.change(language, "de");
        yield* play
          .expect(HtmlLocator.role("combobox", { name: "Editor-Sprache" }))
          .toHaveValue("de");
        for (const name of ["Rückgängig", "Wiederholen", "Prüfen"]) {
          yield* play.expect(HtmlLocator.role("button", { name })).toExist();
        }
        yield* play.expect(Locator.text("+ Neues Video")).toExist();
        for (const name of [
          /^KI-Stimme, 0 von 4 Sätzen haben eine Stimme, nächster Schritt$/,
          /^Aufnehmen, 0 von 4 Sätzen aufgenommen$/,
          /^Rendern, noch nicht gerendert$/,
          /^Exportieren, wird zuerst gerendert$/,
        ]) {
          yield* play.expect(HtmlLocator.role("button", { name })).toExist();
        }
        yield* play.expect(Locator.text("gespeichert")).toExist();
        for (const name of ["Inspektor", "Übergänge", "Medien", "Claude fragen"]) {
          yield* play.expect(HtmlLocator.role("button", { name })).toExist();
        }

        const stored = yield* (yield* Preferences).read(Preference.language.key);
        assert.deepStrictEqual(stored, Option.some("de"));
        assert.strictEqual((yield* readInitialPreferences).language, "de");
      }),
    );

    it.effect("opens in the remembered German, and switches back to English", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(EditorTest, {
          ...remembered,
          initialPreferences: { ...remembered.initialPreferences, language: "de" },
        });
        yield* play.expect(Locator.tag("h1")).toHaveText("Video vapor");
        const sprache = HtmlLocator.role("combobox", { name: "Editor-Sprache" });
        yield* play.expect(sprache).toHaveValue("de");
        yield* play.expect(HtmlLocator.role("button", { name: "Rückgängig" })).toExist();

        yield* play.change(sprache, "en");
        yield* play
          .expect(HtmlLocator.role("combobox", { name: "Editor language" }))
          .toHaveValue("en");
        yield* play.expect(HtmlLocator.role("button", { name: "Undo" })).toExist();
        yield* play.expect(HtmlLocator.role("button", { name: "Inspector" })).toExist();
        const stored = yield* (yield* Preferences).read(Preference.language.key);
        assert.deepStrictEqual(stored, Option.some("en"));
      }),
    );

    it.effect("plays, pauses and walks the scenes from the keyboard", () =>
      Effect.gen(function* () {
        const play = yield* open;
        // The monitor builds the picture in a real browser. Here its answer is sent for it.
        play.root.send(EditorMessage.BuiltMonitorProgram({ program: programOf(edited) }));
        yield* TestHost.settle;

        yield* press(" ");
        assert.isTrue(play.root.model()?.playing);
        yield* press(" ");
        assert.isFalse(play.root.model()?.playing);

        yield* press("ArrowDown");
        assert.strictEqual(play.root.model()?.selectedScene, 1);
        yield* press("ArrowUp");
        assert.strictEqual(play.root.model()?.selectedScene, 0);
      }),
    );

    it.effect("uploads a music file, sets it in the draft and saves at once", () =>
      Effect.gen(function* () {
        const play = yield* open;
        play.root.send(
          EditorMessage.ChoseVideoSettingsMusic({ file: new File(["sound"], "bed.mp3") }),
        );
        yield* TestHost.settle;
        assert.deepStrictEqual(log.uploaded, ["bed.mp3"]);
        assert.deepStrictEqual(play.root.model()?.draft?.music, { file: "music/bed.mp3" });
        assert.deepStrictEqual(
          log.saved.map((draft) => draft.music?.file),
          ["music/bed.mp3"],
        );
        assert.strictEqual(play.root.model()?.saving._tag, "Saved");
      }),
    );

    it.effect("shows the scene the agent points at, and plays from the one it asks for", () =>
      Effect.gen(function* () {
        const play = yield* open;
        yield* agentAsks({ type: "showScene", scene: 2 });
        assert.strictEqual(play.root.model()?.selectedScene, 2);
        assert.isFalse(play.root.model()?.playing);

        yield* agentAsks({ type: "playFrom", scene: 3 });
        assert.strictEqual(play.root.model()?.selectedScene, 3);
        assert.isTrue(play.root.model()?.playing);
      }),
    );
  });
});

// The address bar: the video and the scene are in it, and it is followed when it changes.
describe("the address", () => {
  const history = Router.memoryHistory("/v/intro?scene=2");
  it.layer(
    Layer.mergeAll(
      server,
      Preferences.layerMemory(),
      Media.layerTest({ played: [], downloaded: [] }),
      Router.memory({ routes: AppRoute, history }),
    ).pipe(Layer.provideMerge(TestHost.layer())),
    { buildPerTest: true },
  )("of a video", (it) => {
    it.effect("opens its video on its scene, follows the selection, and Back returns", () =>
      Effect.gen(function* () {
        const route = yield* Router.currentRoute(AppRoute);
        // The address wins over the video this browser remembers.
        const play = yield* HtmlPlay.make(EditorTest, { ...remembered, route });
        yield* play.expect(Locator.tag("h1")).toHaveText("Video intro");
        assert.strictEqual(play.root.model()?.selectedScene, 1);
        assert.deepStrictEqual(history.entries(), ["/v/intro?scene=2"]);

        // Another scene rewrites the entry. Scene 1 is the default and stays out of the address.
        play.root.send(EditorMessage.SelectedOutlineScene({ index: 3 }));
        yield* TestHost.settle;
        assert.deepStrictEqual(history.entries(), ["/v/intro?scene=4"]);
        play.root.send(EditorMessage.SelectedOutlineScene({ index: 0 }));
        yield* TestHost.settle;
        assert.deepStrictEqual(history.entries(), ["/v/intro"]);

        // Another video is a new entry.
        play.root.send(EditorMessage.ChangedVideoSelect({ name: "vapor" }));
        yield* TestHost.settle;
        yield* play.expect(Locator.tag("h1")).toHaveText("Video vapor");
        assert.deepStrictEqual(history.entries(), ["/v/intro", "/v/vapor"]);

        // Back opens the one before.
        history.go(-1);
        yield* TestHost.settle;
        yield* play.expect(Locator.tag("h1")).toHaveText("Video intro");
        assert.strictEqual(history.index(), 0);
      }),
    );
  });
});

// A new video: the dialog creates it, the panels appear with the chat, and the chat sends the
// first request to the agent exactly once, for a first video as for one opened after another.
const asked: Array<{ readonly name: string; readonly prompt: string }> = [];
const library = (names: ReadonlyArray<string>) =>
  EditorClient.layerTest({
    listVideos: () => Effect.succeed(names),
    getVideo: ({ name }) => Effect.succeed(stateOf(name)),
    createVideo: ({ name }) => Effect.succeed(stateOf(name)),
    scriptVersion: () => Effect.succeed({ version: vapor.version }),
    voicePeaks: () => Effect.succeed([]),
    watchView: () => Stream.never,
    chat: ({ name, prompt }) =>
      Stream.fromEffect(Effect.sync(() => void asked.push({ name, prompt }))).pipe(Stream.drain),
  });

const createFrom = (play: { readonly root: { readonly send: (message: EditorMessage) => void } }) =>
  Effect.gen(function* () {
    play.root.send(EditorMessage.RequestedNewVideo());
    play.root.send(EditorMessage.TypedIdea({ text: "Signals in Vue" }));
    play.root.send(EditorMessage.TypedName({ text: "signals" }));
    play.root.send(EditorMessage.SubmittedIdea());
    yield* TestHost.settle;
    yield* TestClock.adjust("1 seconds");
    yield* TestHost.settle;
  });

describe("a new video", () => {
  for (const [title, names, preferences] of [
    ["is the first one, made from the library", [], atLibrary],
    ["follows an open one", ["vapor"], remembered],
  ] as const)
    it.layer(
      Layer.mergeAll(
        library(names),
        Preferences.layerMemory(),
        Media.layerTest({ played: [], downloaded: [] }),
        preferences === atLibrary ? Router.memory({ routes: AppRoute, url: "/" }) : router,
      ).pipe(Layer.provideMerge(TestHost.layer())),
      { buildPerTest: true },
    )(title, (it) => {
      it.effect("sends its first request to the agent exactly once", () =>
        Effect.gen(function* () {
          asked.length = 0;
          const play = yield* HtmlPlay.make(EditorTest, preferences);
          yield* TestHost.settle;
          yield* createFrom(play);
          yield* play.expect(Locator.tag("h1")).toHaveText("Video signals");
          assert.strictEqual(play.root.model()?.tab, "chat");
          assert.isFalse(play.root.model()?.drafting.seedHeld);
          assert.deepStrictEqual(
            asked.map(({ name }) => name),
            ["signals"],
          );
          assert.include(asked[0]?.prompt, "Signals in Vue");
          // The request stays in the conversation the chat shows for the new video.
          yield* play.expect(Locator.text("Draft a new video from this idea")).toExist();
        }),
      );
    });
});
