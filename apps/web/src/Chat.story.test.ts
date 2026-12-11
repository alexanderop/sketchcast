// The chat: messages in, Model and Commands out.
import { Component, Subscription } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { videoOf } from "../test/fixtures.ts";
import {
  ChatEvents,
  ChatMessage,
  ChatNoDeps,
  ReloadVideo,
  RestoreConversation,
  RunAgent,
  SaveConversation,
  STOPPED,
  statusOf,
  UNDONE,
  UndoEdit,
  type ChatEntry,
  type ChatModel,
  type ChatProps,
} from "./Chat.ts";
import type { ChatEvent, RunLevel } from "./domain/State.ts";
import { Preference, writePreference } from "./services/Preferences.ts";

const props: ChatProps = {
  name: "vapor",
  canUndo: false,
  busy: false,
  initialModel: "opus",
  initialLevel: "edit",
};
const state = { ...videoOf(1).state, name: "vapor" };
const start = Story.start(ChatNoDeps, props).model;
const chat = (model: Partial<ChatModel> = {}, given: ChatProps = props) =>
  Effect.map(Story.make(ChatNoDeps, given), (s) => s.given({ ...start, ...model }));

const run = (prompt: string, session: string | null = null, level: RunLevel = "edit") =>
  RunAgent.make({ name: "vapor", prompt, session, agentModel: "opus", level });
const saved = (messages: ReadonlyArray<ChatEntry>, session?: string) =>
  SaveConversation.make({
    name: "vapor",
    conversation: session === undefined ? { messages } : { messages, session },
  });
const reload = ReloadVideo.make({ name: "vapor" });
const elapsed = (model: ChatModel) =>
  model.run._tag === "Running" ? model.run.elapsed : undefined;
const asked = (id: string, text: string): ChatEntry => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});
const answered = (id: string, ...notes: string[]): ChatEntry => ({
  id,
  role: "assistant",
  parts: notes.map((text) => ({ type: "note", text })),
});
const streamed = (event: ChatEvent) => ChatMessage.Streamed({ event });
const tick = Subscription.keyOf("tick");
const send = ChatMessage.RequestedSend();

describe("a run", () => {
  it.effect("streams the agent's events into its answer until it ends", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "  Make it shorter  " });
      const command = run("Make it shorter");
      s.send(send).emitted(ChatEvents.Started()).expectExact(command);
      assert.strictEqual(s.model.input, "");
      assert.strictEqual(statusOf(s.model.run), "submitted");

      s.next(command, streamed({ type: "start", session: "s1", model: "opus" }))
        .next(command, streamed({ type: "text", text: "On it." }))
        .next(command, streamed({ type: "tool", text: "Edit script.json" }));
      assert.strictEqual(statusOf(s.model.run), "streaming");
      assert.strictEqual(s.model.session, "s1");

      s.next(command, streamed({ type: "done", session: "s1", cost: 0.25, failed: false }))
        .next(command, streamed({ type: "end", changed: true, state }))
        .emitted(ChatEvents.Updated({ state }), ChatEvents.Changed())
        .next(command, ChatMessage.SucceededRunAgent())
        .emitted(ChatEvents.Settled())
        .end(command);
      const answer: ChatEntry = {
        id: "1",
        role: "assistant",
        parts: [
          { type: "text", text: "On it." },
          { type: "tool", text: "Edit script.json" },
          { type: "note", text: "The script changed." },
        ],
        cost: 0.25,
        changed: true,
      };
      assert.deepStrictEqual(s.model.messages, [asked("0", "Make it shorter"), answer]);
      assert.strictEqual(statusOf(s.model.run), "ready");
      s.expectExact(saved(s.model.messages, "s1")).resolve(SaveConversation, Component.noop);
    }),
  );

  it.effect("continues the conversation and tells the agent which scene is open", () =>
    Effect.gen(function* () {
      const s = yield* chat(
        { session: "s1", input: "Shorter" },
        { ...props, context: "Scene 3 is selected." },
      );
      const command = run("Shorter\n\n(Scene 3 is selected.)", "s1");
      s.send(send).emitted(ChatEvents.Started()).expectExact(command).end(command);
    }),
  );

  it.effect("sends nothing that is empty, and nothing while a run is going", () =>
    Effect.gen(function* () {
      (yield* chat({ input: "   " })).send(send).expectNone();

      const busy = yield* chat({ input: "Hi" });
      busy
        .send(send)
        .emitted(ChatEvents.Started())
        .send(ChatMessage.UpdatedInput({ text: "Again" }))
        .send(send)
        .expectExact(run("Hi"));
      assert.strictEqual(busy.model.input, "Again");
      busy.end(RunAgent);
    }),
  );

  it.effect("says so when the agent said nothing, or failed, or the script was put back", () =>
    Effect.gen(function* () {
      const silent = yield* chat({ input: "Hi" });
      silent
        .send(send)
        .emitted(ChatEvents.Started())
        .next(RunAgent, ChatMessage.SucceededRunAgent())
        .emitted(ChatEvents.Settled())
        .end(RunAgent)
        .resolve(SaveConversation, Component.noop);
      assert.deepStrictEqual(silent.model.messages.at(-1), answered("1", "No answer."));

      const broken = yield* chat({ input: "Hi" });
      broken
        .send(send)
        .emitted(ChatEvents.Started())
        .next(RunAgent, streamed({ type: "done", session: "s", cost: 0.1, failed: true }))
        .next(RunAgent, streamed({ type: "error", text: "Overloaded." }))
        .next(RunAgent, streamed({ type: "end", changed: true, reverted: "Bad JSON.", state }))
        // A script that was put back is not a change.
        .emitted(ChatEvents.Updated({ state }));
      assert.deepStrictEqual(broken.model.messages.at(-1), {
        ...answered(
          "1",
          "The agent stopped with an error.",
          "Overloaded.",
          "The change left a script that could not be read, so it was put back. Bad JSON.",
        ),
        cost: 0.1,
      });
      broken.end(RunAgent);
    }),
  );
});

describe("the time a run takes", () => {
  it.effect("counts while the run goes and stops when it ends", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send).emitted(ChatEvents.Started());
      assert.strictEqual(elapsed(s.model), 0);
      assert.include(s.subscriptions, tick);
      s.subscription(tick, ChatMessage.Ticked({ seconds: 1 })).subscription(
        tick,
        ChatMessage.Ticked({ seconds: 1.2 }),
      );
      assert.closeTo(elapsed(s.model) ?? 0, 2.2, 1e-9);

      s.next(RunAgent, ChatMessage.SucceededRunAgent())
        .emitted(ChatEvents.Settled())
        .end(RunAgent)
        .resolve(SaveConversation, Component.noop);
      assert.notInclude(s.subscriptions, tick);
    }),
  );

  it.effect("stops when the run fails or is stopped, and starts again from zero", () =>
    Effect.gen(function* () {
      const failed = yield* chat({ input: "Hi" });
      failed
        .send(send)
        .emitted(ChatEvents.Started())
        .next(RunAgent, ChatMessage.FailedRunAgent({ message: "Gone." }))
        .emitted(ChatEvents.Settled())
        .end(RunAgent)
        .resolve(SaveConversation, Component.noop);
      assert.notInclude(failed.subscriptions, tick);

      const stopped = yield* chat({ input: "Hi" });
      stopped
        .send(send)
        .emitted(ChatEvents.Started())
        .subscription(tick, ChatMessage.Ticked({ seconds: 5 }))
        .send(ChatMessage.ClickedStop());
      assert.deepStrictEqual(
        stopped.interrupted.map((command) => command.name),
        ["chat/RunAgent"],
      );
      assert.notInclude(stopped.subscriptions, tick);
      stopped
        .send(ChatMessage.UpdatedInput({ text: "Again" }))
        .send(send)
        .emitted(ChatEvents.Started());
      assert.strictEqual(elapsed(stopped.model), 0);
      assert.include(stopped.subscriptions, tick);
      stopped.resolve(reload, ChatMessage.FailedReloadVideo()).end(RunAgent);
    }),
  );

  it.effect("ignores a tick that arrives after the run ended", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send)
        .emitted(ChatEvents.Started())
        .next(RunAgent, ChatMessage.SucceededRunAgent())
        .emitted(ChatEvents.Settled())
        .end(RunAgent)
        .resolve(SaveConversation, Component.noop);
      const ended = s.model;
      s.send(ChatMessage.Ticked({ seconds: 1 }));
      assert.deepStrictEqual(s.model, ended);
      assert.notInclude(s.subscriptions, tick);
    }),
  );
});

describe("a failed run", () => {
  it.effect("shows the error, settles and keeps the conversation", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send)
        .emitted(ChatEvents.Started())
        .next(RunAgent, ChatMessage.FailedRunAgent({ message: "The server went away." }))
        .emitted(ChatEvents.Settled())
        .end(RunAgent);
      assert.strictEqual(statusOf(s.model.run), "error");
      assert.deepStrictEqual(s.model.messages.at(-1), answered("1", "The server went away."));
      s.expectExact(saved(s.model.messages)).resolve(SaveConversation, Component.noop);

      s.send(ChatMessage.UpdatedInput({ text: "Again" }))
        .send(send)
        .emitted(ChatEvents.Started());
      assert.strictEqual(statusOf(s.model.run), "submitted");
      s.end(RunAgent);
    }),
  );
});

describe("stop", () => {
  it.effect("interrupts the run, notes it, and asks the server where things stand", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send)
        .emitted(ChatEvents.Started())
        .next(RunAgent, streamed({ type: "text", text: "Working" }))
        .send(ChatMessage.ClickedStop());

      assert.deepStrictEqual(
        s.interrupted.map((command) => command.name),
        ["chat/RunAgent"],
      );
      s.expectExact(reload);
      assert.strictEqual(statusOf(s.model.run), "ready");
      assert.deepStrictEqual(s.model.messages.at(-1)?.parts.at(-1), {
        type: "note",
        text: STOPPED,
      });
      // Still working until the server answers.
      assert.deepStrictEqual(s.current.emitted, []);

      s.resolve(reload, ChatMessage.SucceededReloadVideo({ state }))
        .emitted(ChatEvents.Updated({ state }), ChatEvents.Settled())
        .expectExact(saved(s.model.messages))
        .resolve(SaveConversation, Component.noop);
    }),
  );

  it.effect("does nothing when no run is going", () =>
    Effect.gen(function* () {
      (yield* chat()).send(ChatMessage.ClickedStop()).expectNone();
    }),
  );

  it.effect("leaves a run started after the stop going when the server answers", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send)
        .emitted(ChatEvents.Started())
        .send(ChatMessage.ClickedStop())
        .send(ChatMessage.UpdatedInput({ text: "Next" }))
        .send(send)
        .emitted(ChatEvents.Started())
        .resolve(reload, ChatMessage.SucceededReloadVideo({ state }))
        // Told the new state, but not that the work is over.
        .emitted(ChatEvents.Updated({ state }));
      assert.strictEqual(statusOf(s.model.run), "submitted");
      s.end(RunAgent);
    }),
  );
});

describe("an answer picked under the agent's question", () => {
  const question: ChatEntry = {
    id: "1",
    role: "assistant",
    parts: [{ type: "text", text: "Which hook?\n1. Shared pain (recommended)\n2. A number" }],
  };

  it.effect("is sent as your message, in the same conversation, at the level you chose", () =>
    Effect.gen(function* () {
      const s = yield* chat({ messages: [asked("0", "Brainstorm"), question], session: "s1" });
      s.send(ChatMessage.PickedLevel({ level: "look" }))
        .resolve(writePreference(Preference.chatLevel("vapor"), "look"), Component.noop)
        .send(ChatMessage.ClickedAnswer({ text: "1. Shared pain" }))
        .emitted(ChatEvents.Started())
        .expectExact(run("1. Shared pain", "s1", "look"));
      assert.deepStrictEqual(s.model.messages.at(-2), asked("2", "1. Shared pain"));
      s.end(RunAgent);
    }),
  );

  it.effect("leaves what you were typing in the input", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Maybe both" });
      s.send(ChatMessage.ClickedAnswer({ text: "2. A number" }))
        .emitted(ChatEvents.Started())
        .expectExact(run("2. A number"));
      assert.strictEqual(s.model.input, "Maybe both");
      s.end(RunAgent);
    }),
  );

  it.effect("is not sent while a run is going", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send)
        .emitted(ChatEvents.Started())
        .send(ChatMessage.ClickedAnswer({ text: "1. Shared pain" }))
        .expectExact(run("Hi"))
        .end(RunAgent);
    }),
  );
});

describe("a seed from the app", () => {
  const seed = { id: 1, text: "Review the video.", level: "look" as const, fresh: true };
  it.effect("requests suggestions read-only and edits only on explicit acceptance", () =>
    Effect.gen(function* () {
      const s = yield* chat();
      const command = run(seed.text, null, "look");
      s.send(ChatMessage.Seeded({ seed: { ...seed, proposal: true } }))
        .emitted(ChatEvents.Started())
        .expectExact(command)
        .next(command, streamed({ type: "start", session: "s1", model: "opus" }))
        .next(command, streamed({ type: "text", text: "Shorten the opening." }))
        .next(command, ChatMessage.SucceededRunAgent())
        .emitted(ChatEvents.Settled())
        .end(command);
      s.expectExact(saved(s.model.messages, "s1")).resolve(SaveConversation, Component.noop);
      s.send(ChatMessage.AcceptedProposal())
        .emitted(ChatEvents.Started())
        .expectExact(
          run("Apply only the change you just proposed to this selection.", "s1", "edit"),
        )
        .end(RunAgent);
    }),
  );
  const seedKey = Subscription.keyOf("seed", 1);

  it.effect("arrives when the app gives a new one, and only once", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatNoDeps, props);
      assert.notInclude(s.subscriptions, seedKey);
      s.props({ ...props, seed });
      // It waits for the conversation to be read back.
      assert.notInclude(s.subscriptions, seedKey);
      s.send(
        ChatMessage.CompletedRestoreConversation({
          name: "vapor",
          conversation: { messages: [] },
          level: "edit",
        }),
      );
      assert.include(s.subscriptions, seedKey);
      s.subscription(seedKey, ChatMessage.Seeded({ seed }))
        .emitted(ChatEvents.Started())
        .expectExact(run("Review the video.", null, "look"));
      assert.notInclude(s.subscriptions, seedKey);
      s.end(RunAgent);
    }),
  );

  it.effect("is not sent again when the panel mounts with it", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatNoDeps, { ...props, seed });
      assert.notInclude(s.subscriptions, seedKey);
    }),
  );

  it.effect("is sent at its own level, in a fresh conversation, while idle", () =>
    Effect.gen(function* () {
      const s = yield* chat({ session: "old", level: "spend" });
      s.send(ChatMessage.Seeded({ seed }))
        .emitted(ChatEvents.Started())
        .expectExact(run("Review the video.", null, "look"));
      assert.isNull(s.model.session);
      s.end(RunAgent);
    }),
  );

  it.effect("leaves the level you chose, unless the seed keeps its own for what follows", () =>
    Effect.gen(function* () {
      const plain = yield* chat({ level: "spend" });
      plain.send(ChatMessage.Seeded({ seed })).emitted(ChatEvents.Started());
      assert.strictEqual(plain.model.level, "spend");
      plain.end(RunAgent);

      const brainstorm = yield* chat({ level: "edit" });
      brainstorm
        .send(ChatMessage.Seeded({ seed: { ...seed, keepsLevel: true } }))
        .emitted(ChatEvents.Started());
      assert.strictEqual(brainstorm.model.level, "look");
      brainstorm
        .expectHas(writePreference(Preference.chatLevel("vapor"), "look"))
        .resolve(writePreference(Preference.chatLevel("vapor"), "look"), Component.noop)
        .end(RunAgent);
    }),
  );

  it.effect("only fills the input while a run is going", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi", session: "old" });
      s.send(send).emitted(ChatEvents.Started()).send(ChatMessage.Seeded({ seed }));
      assert.strictEqual(s.model.input, "Review the video.");
      assert.strictEqual(s.model.session, "old");
      s.expectExact(run("Hi", "old")).end(RunAgent);
    }),
  );
});

describe("a fresh conversation", () => {
  it.effect("clears the messages and the session", () =>
    Effect.gen(function* () {
      const s = yield* chat({
        messages: [asked("0", "Hi"), answered("1", "Hello")],
        session: "s1",
      });
      s.send(ChatMessage.ClickedNewChat()).emitted(ChatEvents.Cleared());
      assert.deepStrictEqual(s.model.messages, []);
      assert.isNull(s.model.session);
      s.expectExact(saved([])).resolve(SaveConversation, Component.noop);
    }),
  );

  it.effect("stops a run that is going, without a note", () =>
    Effect.gen(function* () {
      const s = yield* chat({ input: "Hi" });
      s.send(send).emitted(ChatEvents.Started()).send(ChatMessage.ClickedNewChat());
      assert.deepStrictEqual(
        s.interrupted.map((command) => command.name),
        ["chat/RunAgent"],
      );
      assert.deepStrictEqual(s.model.messages, []);
      s.emitted(ChatEvents.Cleared())
        .expectExact(reload, saved([]))
        .resolve(SaveConversation, Component.noop)
        .resolve(reload, ChatMessage.SucceededReloadVideo({ state }))
        .emitted(ChatEvents.Updated({ state }), ChatEvents.Settled())
        .expectExact(saved([]))
        .resolve(SaveConversation, Component.noop);
    }),
  );
});

describe("a saved conversation", () => {
  const conversation = { messages: [asked("a", "Hi"), answered("b", "Hello")], session: "s1" };
  const open = (name: string) => Subscription.keyOf("open", name);

  it.effect("is restored for the open video, with its level", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatNoDeps, props);
      assert.include(s.subscriptions, open("vapor"));
      s.subscription(open("vapor"), ChatMessage.OpenedVideo({ name: "vapor" }))
        .expectExact(RestoreConversation.make({ name: "vapor" }))
        .resolve(
          RestoreConversation,
          ChatMessage.CompletedRestoreConversation({ name: "vapor", conversation, level: "look" }),
        );
      assert.deepStrictEqual(s.model.messages, conversation.messages);
      assert.strictEqual(s.model.session, "s1");
      assert.strictEqual(s.model.level, "look");

      s.send(ChatMessage.UpdatedInput({ text: "More" }))
        .send(send)
        .emitted(ChatEvents.Started());
      assert.deepStrictEqual(
        s.model.messages.map((message) => message.id),
        ["a", "b", "2", "3"],
      );
      s.end(RunAgent);
    }),
  );

  it.effect("is ignored when another video was opened in the meantime", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(ChatNoDeps, props);
      s.subscription(open("vapor"), ChatMessage.OpenedVideo({ name: "vapor" })).props({
        ...props,
        name: "other",
      });
      // The other video is restored in turn.
      assert.include(s.subscriptions, open("other"));
      s.resolve(
        RestoreConversation,
        ChatMessage.CompletedRestoreConversation({ name: "vapor", conversation, level: "look" }),
      );
      assert.deepStrictEqual(s.model, start);
    }),
  );
});

describe("the owner's choices and undo", () => {
  it.effect("remembers the model and the level", () =>
    Effect.gen(function* () {
      const s = yield* chat();
      s.send(ChatMessage.PickedModel({ agentModel: "sonnet" }))
        .expectExact(writePreference(Preference.chatModel, "sonnet"))
        .resolve(writePreference(Preference.chatModel, "sonnet"), Component.noop)
        .send(ChatMessage.PickedLevel({ level: "spend" }))
        .expectExact(writePreference(Preference.chatLevel("vapor"), "spend"))
        .resolve(writePreference(Preference.chatLevel("vapor"), "spend"), Component.noop)
        .send(ChatMessage.UpdatedInput({ text: "Hi" }))
        .send(send)
        .emitted(ChatEvents.Started())
        .expectExact(
          RunAgent.make({
            name: "vapor",
            prompt: "Hi",
            session: null,
            agentModel: "sonnet",
            level: "spend",
          }),
        )
        .end(RunAgent);
    }),
  );

  it.effect("takes the last run back and notes it", () =>
    Effect.gen(function* () {
      const s = yield* chat({
        messages: [asked("0", "Hi"), { ...answered("1", "The script changed."), changed: true }],
      });
      s.send(ChatMessage.ClickedUndo())
        .resolve(UndoEdit.make({ name: "vapor" }), ChatMessage.SucceededUndoEdit({ state }))
        .emitted(ChatEvents.Updated({ state }));
      assert.deepStrictEqual(s.model.messages.slice(1), [
        { ...answered("1", "The script changed."), changed: false },
        answered("2", UNDONE),
      ]);
      s.expectExact(saved(s.model.messages)).resolve(SaveConversation, Component.noop);
    }),
  );
});

it.effect("leaves the conversation alone when a run ends for a video that is no longer open", () =>
  Effect.gen(function* () {
    const s = yield* chat({ input: "Hi" });
    s.send(send)
      .emitted(ChatEvents.Started())
      .props({ ...props, name: "other" })
      .next(RunAgent, streamed({ type: "text", text: "Late" }))
      .next(RunAgent, streamed({ type: "end", changed: true, state }))
      .emitted(ChatEvents.Updated({ state }), ChatEvents.Changed())
      .next(RunAgent, ChatMessage.SucceededRunAgent())
      .emitted(ChatEvents.Settled())
      .end(RunAgent)
      .expectNone();
    assert.deepStrictEqual(s.model.messages.at(-1), answered("1"));
  }),
);
