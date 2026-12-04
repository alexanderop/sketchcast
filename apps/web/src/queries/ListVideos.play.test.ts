// The pattern for a Play: the runtime runs for real, against fakes of what a component captures.
// The picker below exists only for this test. It shows `ListVideos`, remembers the picked video
// with `writePreference`, and opens it with its own Command.
import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { stateOf } from "../Editor.fixtures.ts";
import { EditorClient, EditorError } from "../services/EditorClient.ts";
import {
  Preference,
  Preferences,
  WritePreference,
  writePreference,
} from "../services/Preferences.ts";
import { ListVideos, RefreshVideos } from "./ListVideos.ts";

const PickerMessage = UiSchema.TaggedEnum({
  ClickedVideo: { name: Schema.String },
  ClickedRefresh: {},
  SucceededOpenVideo: { title: Schema.String },
  FailedOpenVideo: { message: Schema.String },
});

class OpenVideo extends Command.Service<OpenVideo>()("test/OpenVideo", {
  args: { name: Schema.String },
  success: PickerMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name }) =>
        client.getVideo({ name }).pipe(
          Effect.match({
            onSuccess: (state) => PickerMessage.SucceededOpenVideo({ title: state.video.title }),
            onFailure: (error) => PickerMessage.FailedOpenVideo({ message: error.message }),
          }),
        );
    }),
  );
}

const Picker = Html.component({
  name: "Picker",
  model: Schema.Struct({ open: Schema.NullOr(Schema.String), error: Schema.NullOr(Schema.String) }),
  message: PickerMessage,
  queries: { videos: { query: ListVideos, args: () => ({}) } },
}).make({
  init: () => ({ open: null, error: null }),
  update: {
    ClickedVideo: ($, { name }) =>
      $.run(writePreference(Preference.lastVideo, name)).run(OpenVideo.make({ name })),
    ClickedRefresh: ($) => $.run(RefreshVideos.make()),
    SucceededOpenVideo: ($, { title }) => $.evolve({ open: title, error: null }),
    FailedOpenVideo: ($, { message }) => $.evolve({ error: message }),
  },
  view: (h, model) =>
    h.section(
      h.queries.videos._tag === "Success" &&
        h.ul(
          h.queries.videos.value.map((name) =>
            h.li
              .key(name)
              .children(h.button.on("click", PickerMessage.ClickedVideo({ name })).children(name)),
          ),
        ),
      h.queries.videos._tag === "Failure" && h.p.attr("role", "alert").children("Not answering"),
      h.button.on("click", PickerMessage.ClickedRefresh()).children("Refresh"),
      model.open !== null && h.h1(model.open),
      model.error !== null && h.p.attr("role", "alert").children(model.error),
    ),
});

const video = (title: string) => stateOf("vapor", [], { video: { title, parts: [] } });

// The real query, Commands and Preferences over an in-memory store, and a fake connection. Each
// test builds its own, so nothing leaks between them.
const withFakes = (client: Parameters<typeof EditorClient.layerTest>[0]) =>
  Layer.mergeAll(
    ListVideos.layer,
    RefreshVideos.layer,
    OpenVideo.layer,
    WritePreference.layer,
  ).pipe(
    Layer.provideMerge(Layer.merge(EditorClient.layerTest(client), Preferences.layerMemory())),
    Layer.provideMerge(TestHost.layer()),
  );

describe("a component over the editor's services", () => {
  it.layer(
    withFakes({
      listVideos: () => Effect.succeed(["intro", "vapor"]),
      getVideo: ({ name }) =>
        name === "vapor"
          ? Effect.succeed(video("Vapor mode"))
          : Effect.fail(new EditorError({ message: `There is no video called "${name}".` })),
    }),
    { buildPerTest: true },
  )("with EditorClient.layerTest and Preferences.layerMemory", (it) => {
    it.effect("opens the picked video and remembers it", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Picker, {});
        yield* play.click(HtmlLocator.role("button", { name: "vapor" }));
        yield* play.expect(Locator.tag("h1")).toHaveText("Vapor mode");
        const stored = yield* (yield* Preferences).read(Preference.lastVideo.key);
        assert.deepStrictEqual(stored, Option.some("vapor"));
      }),
    );

    it.effect("shows the server's words when a call fails", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Picker, {});
        yield* play.click(HtmlLocator.role("button", { name: "intro" }));
        yield* play
          .expect(HtmlLocator.role("alert"))
          .toHaveText('There is no video called "intro".');
      }),
    );
  });

  // A Command can also be faked on its own with `toLayer`, without the service it captures.
  it.layer(
    Layer.mergeAll(
      ListVideos.toLayer(() => Effect.succeed(["intro"])),
      RefreshVideos.toLayer(() => Effect.void),
      OpenVideo.toLayer(() => Effect.succeed(PickerMessage.SucceededOpenVideo({ title: "Faked" }))),
      WritePreference.toLayer(() => Effect.void),
    ).pipe(Layer.provideMerge(TestHost.layer())),
    { buildPerTest: true },
  )("with each Command faked by toLayer", (it) => {
    it.effect("runs the fake", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Picker, {});
        yield* play.click(HtmlLocator.role("button", { name: "intro" }));
        yield* play.expect(Locator.tag("h1")).toHaveText("Faked");
      }),
    );
  });

  // The library grows by one video each time it is listed.
  let listed = 0;
  it.layer(
    withFakes({
      listVideos: () =>
        Effect.sync(() => {
          listed += 1;
          return Array.from({ length: listed }, (_, i) => `video-${i + 1}`);
        }),
    }),
    { buildPerTest: true },
  )("RefreshVideos", (it) => {
    it.effect("fetches the list again through VideosTag", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Picker, {});
        yield* play.expect(HtmlLocator.role("button", { name: "video-2" })).toBeAbsent();
        yield* play.click(HtmlLocator.role("button", { name: "Refresh" }));
        yield* play.expect(HtmlLocator.role("button", { name: "video-2" })).toExist();
      }),
    );
  });

  it.layer(withFakes({ listVideos: () => Effect.fail(new EditorError({ message: "down" })) }), {
    buildPerTest: true,
  })("when the server is away", (it) => {
    it.effect("says so instead of showing an empty library", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Picker, {});
        yield* play.expect(HtmlLocator.role("alert")).toHaveText("Not answering");
      }),
    );
  });
});
