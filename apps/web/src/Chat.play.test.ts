// The real runtime and Commands against a fake server: one streamed run, and a stop.
import { Component } from "@effect/ui";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Locator, TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { videoOf } from "../test/fixtures.ts";
import {
  ChatEvents,
  ChatNoDeps,
  Conversations,
  ReloadVideo,
  RestoreConversation,
  RunAgent,
  SaveConversation,
  STOPPED,
  UndoEdit,
  type ChatProps,
} from "./Chat.ts";
import type { ChatEvent } from "./domain/State.ts";
import { EditorClient, type EditorClientShape } from "./services/EditorClient.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";

const ChatTest = ChatNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      RestoreConversation.layer,
      SaveConversation.layer,
      RunAgent.layer,
      ReloadVideo.layer,
      UndoEdit.layer,
      WritePreference.layer,
    ),
  ),
);

const props: ChatProps = {
  name: "vapor",
  canUndo: false,
  busy: false,
  initialModel: "opus",
  initialLevel: "edit",
};
const state = { ...videoOf(1).state, name: "vapor" };
const prompt = HtmlLocator.role("textbox", { name: "Ask Claude" });

const withServer = (client: Partial<EditorClientShape>) =>
  Layer.mergeAll(
    EditorClient.layerTest(client),
    Preferences.layerMemory(),
    Conversations.layerMemory(),
  ).pipe(Layer.provideMerge(TestHost.layer()));

const events: ReadonlyArray<ChatEvent> = [
  { type: "start", session: "s1", model: "opus" },
  { type: "text", text: "Cut it to three scenes." },
  { type: "tool", text: "Edit videos/vapor/script.json" },
  { type: "done", session: "s1", cost: 0.3, failed: false },
  { type: "end", changed: true, state },
];

describe("Chat", () => {
  it.layer(withServer({ chat: () => Stream.fromIterable(events) }), { buildPerTest: true })(
    "a run",
    (it) => {
      it.effect("shows what the agent streams, reports the change and keeps the conversation", () =>
        Effect.gen(function* () {
          const play = yield* HtmlPlay.make(ChatTest, props);
          yield* play.type(prompt, "Make it shorter");
          yield* play.keydown(prompt, "Enter");
          yield* play.expect(Locator.text("Cut it to three scenes.")).toExist();
          yield* play.expect(Locator.text("Edit videos/vapor/script.json")).toExist();
          yield* play.expect(Locator.text("The script changed.")).toExist();
          yield* play.expect(Locator.text("$0.30 at API prices")).toExist();
          yield* play.expect(HtmlLocator.role("button", { name: "Send" })).toExist();
          assert.deepStrictEqual(play.root.emitted, [
            ChatEvents.Started(),
            ChatEvents.Updated({ state }),
            ChatEvents.Changed(),
            ChatEvents.Settled(),
          ]);
          const kept = yield* (yield* Conversations).read("vapor");
          assert.strictEqual(kept.session, "s1");
          assert.deepStrictEqual(
            kept.messages.map((message) => message.role),
            ["user", "assistant"],
          );
        }),
      );
    },
  );

  // The agent says one thing and keeps working until it is stopped.
  let stopped = false;
  it.layer(
    withServer({
      chat: () =>
        Stream.concat(
          Stream.make<[ChatEvent]>({ type: "text", text: "Working on it." }),
          Stream.never,
        ).pipe(Stream.ensuring(Effect.sync(() => void (stopped = true)))),
      getVideo: () => Effect.succeed(state),
    }),
    { buildPerTest: true },
  )("a stop", (it) => {
    it.effect("interrupts the agent, notes it and settles once the server answers", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(ChatTest, props);
        yield* play.type(prompt, "Rewrite everything");
        yield* play.keydown(prompt, "Enter");
        yield* play.expect(Locator.text("Working on it.")).toExist();
        assert.isFalse(stopped);
        yield* play.click(HtmlLocator.role("button", { name: "Stop" }));
        yield* play.expect(Locator.text(STOPPED)).toExist();
        yield* play.expect(HtmlLocator.role("button", { name: "Send" })).toExist();
        assert.isTrue(stopped);
        assert.deepStrictEqual(play.root.emitted, [
          ChatEvents.Started(),
          ChatEvents.Updated({ state }),
          ChatEvents.Settled(),
        ]);
      }),
    );
  });
});
