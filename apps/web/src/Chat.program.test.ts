import { describe, expect, it } from "vite-plus/test";

import { story } from "../test/story";
import {
  Chat,
  STOPPED,
  UNDONE,
  statusOf,
  type ChatCommand,
  type ChatMessage,
  type ChatModelState,
  type ChatProps,
} from "./Chat.program";
import type { RunLevel, VideoState } from "./types";

const props: ChatProps = { name: "vapor", context: undefined };
const state = { name: "vapor" } as VideoState;
const start = story(Chat, props).model;
const chat = (model: Partial<ChatModelState> = {}) =>
  story(Chat, props).given({ ...start, ...model });

const run = (prompt: string, session?: string, level: RunLevel = "edit"): ChatCommand => ({
  _tag: "Chat",
  name: "vapor",
  prompt,
  session,
  agentModel: "opus",
  level,
});
const working = (busy: boolean): ChatCommand => ({ _tag: "Working", busy });
const reload: ChatCommand = { _tag: "Reload", name: "vapor" };
const saved = (messages: ReadonlyArray<ChatMessage>, session?: string): ChatCommand => ({
  _tag: "Save",
  name: "vapor",
  conversation: { messages, session },
});
const asked = (id: string, text: string): ChatMessage => ({
  id,
  role: "user",
  parts: [{ type: "text", text }],
});
const answered = (id: string, ...notes: string[]): ChatMessage => ({
  id,
  role: "assistant",
  parts: notes.map((text) => ({ type: "note", text })),
});

describe("a run", () => {
  it("streams the agent's events into its answer until it ends", () => {
    const talk = chat({ input: "  Make it shorter  " }).send({ _tag: "Submitted" });
    const command = run("Make it shorter");
    expect(talk.pending).toEqual([working(true), command]);
    expect(talk.model.input).toBe("");
    expect(statusOf(talk.model.run)).toBe("submitted");

    talk
      .emit(command, { _tag: "Streamed", event: { type: "start", session: "s1", model: "opus" } })
      .emit(command, { _tag: "Streamed", event: { type: "text", text: "On it." } })
      .emit(command, { _tag: "Streamed", event: { type: "tool", text: "Edit script.json" } });
    expect(statusOf(talk.model.run)).toBe("streaming");
    expect(talk.model.session).toBe("s1");

    talk
      .emit(command, {
        _tag: "Streamed",
        event: { type: "done", session: "s1", cost: 0.25, failed: false },
      })
      .emit(command, { _tag: "Streamed", event: { type: "end", changed: true, state } });
    expect(talk.pending).toContainEqual({ _tag: "Announce", state });
    expect(talk.pending).toContainEqual({ _tag: "AnnounceChange" });

    talk.resolve(command, { _tag: "Finished" });
    const answer: ChatMessage = {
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
    expect(talk.model.messages).toEqual([asked("0", "Make it shorter"), answer]);
    expect(statusOf(talk.model.run)).toBe("ready");
    expect(talk.pending.slice(-2)).toEqual([working(false), saved(talk.model.messages, "s1")]);
  });

  it("continues the conversation and tells the agent which scene is open", () => {
    const talk = story(Chat, { name: "vapor", context: "Scene 3 is selected." })
      .given({ ...start, session: "s1", input: "Shorter" })
      .send({ _tag: "Submitted" });
    expect(talk.pending).toContainEqual(run("Shorter\n\n(Scene 3 is selected.)", "s1"));
  });

  it("sends nothing that is empty, and nothing while a run is going", () => {
    expect(chat({ input: "   " }).send({ _tag: "Submitted" }).pending).toEqual([]);
    const busy = chat({ input: "Hi" })
      .send({ _tag: "Submitted" })
      .send({ _tag: "TypedInput", text: "Again" });
    busy.send({ _tag: "Submitted" });
    expect(busy.pending.filter((command) => command._tag === "Chat")).toHaveLength(1);
    expect(busy.model.input).toBe("Again");
  });

  it("says so when the agent said nothing, or failed, or the script was put back", () => {
    const silent = chat({ input: "Hi" }).send({ _tag: "Submitted" });
    silent.resolve(run("Hi"), { _tag: "Finished" });
    expect(silent.model.messages.at(-1)).toEqual(answered("1", "No answer."));

    const broken = chat({ input: "Hi" }).send({ _tag: "Submitted" });
    broken
      .emit(run("Hi"), {
        _tag: "Streamed",
        event: { type: "done", session: "s", cost: 0.1, failed: true },
      })
      .emit(run("Hi"), { _tag: "Streamed", event: { type: "error", text: "Overloaded." } })
      .emit(run("Hi"), {
        _tag: "Streamed",
        event: { type: "end", changed: true, reverted: "Bad JSON.", state },
      });
    expect(broken.pending).not.toContainEqual({ _tag: "AnnounceChange" });
    expect(broken.model.messages.at(-1)).toEqual({
      ...answered(
        "1",
        "The agent stopped with an error.",
        "Overloaded.",
        "The change left a script that could not be read, so it was put back. Bad JSON.",
      ),
      cost: 0.1,
    });
  });
});

describe("a failed run", () => {
  it("shows the error, settles and keeps the conversation", () => {
    const talk = chat({ input: "Hi" }).send({ _tag: "Submitted" });
    talk.resolve(run("Hi"), { _tag: "Failed", message: "The server went away." });
    expect(statusOf(talk.model.run)).toBe("error");
    expect(talk.model.messages.at(-1)).toEqual(answered("1", "The server went away."));
    expect(talk.pending.slice(-2)).toEqual([working(false), saved(talk.model.messages)]);

    talk.send({ _tag: "TypedInput", text: "Again" }).send({ _tag: "Submitted" });
    expect(statusOf(talk.model.run)).toBe("submitted");
  });
});

describe("stop", () => {
  it("interrupts the run, notes it, and asks the server where things stand", () => {
    const talk = chat({ input: "Hi" }).send({ _tag: "Submitted" });
    talk.emit(run("Hi"), { _tag: "Streamed", event: { type: "text", text: "Working" } });
    talk.send({ _tag: "ClickedStop" });

    expect(talk.interrupted).toEqual([run("Hi")]);
    expect(talk.pending).toContainEqual(reload);
    expect(statusOf(talk.model.run)).toBe("ready");
    expect(talk.model.messages.at(-1)?.parts.at(-1)).toEqual({ type: "note", text: STOPPED });
    expect(talk.pending).not.toContainEqual(working(false));

    talk.resolve(reload, { _tag: "Reloaded", state });
    expect(talk.pending.slice(-3)).toEqual([
      { _tag: "Announce", state },
      working(false),
      saved(talk.model.messages),
    ]);
  });

  it("does nothing when no run is going", () => {
    const idle = chat().send({ _tag: "ClickedStop" });
    expect(idle.pending).toEqual([]);
  });

  it("leaves a run started after the stop going when the server answers", () => {
    const talk = chat({ input: "Hi" })
      .send({ _tag: "Submitted" })
      .send({ _tag: "ClickedStop" })
      .send({ _tag: "TypedInput", text: "Next" })
      .send({ _tag: "Submitted" });
    talk.resolve(reload, { _tag: "Reloaded", state });
    expect(statusOf(talk.model.run)).toBe("submitted");
    expect(talk.pending.filter((command) => command._tag === "Working")).toEqual([
      working(true),
      working(true),
    ]);
  });
});

describe("a seed from the app", () => {
  const seed = { id: 1, text: "Review the video.", level: "look" as const, fresh: true };

  it("is sent at its own level, in a fresh conversation, while idle", () => {
    const talk = chat({ session: "old", level: "spend" }).send({ _tag: "Seeded", seed });
    expect(talk.pending).toContainEqual(run("Review the video.", undefined, "look"));
    expect(talk.model.session).toBeUndefined();
  });

  it("only fills the input while a run is going", () => {
    const talk = chat({ input: "Hi", session: "old" }).send({ _tag: "Submitted" });
    talk.send({ _tag: "Seeded", seed });
    expect(talk.model.input).toBe("Review the video.");
    expect(talk.model.session).toBe("old");
    expect(talk.pending.filter((command) => command._tag === "Chat")).toEqual([run("Hi", "old")]);
  });
});

describe("a fresh conversation", () => {
  it("clears the messages and the session", () => {
    const talk = chat({ messages: [asked("0", "Hi"), answered("1", "Hello")], session: "s1" }).send(
      {
        _tag: "ClickedNewChat",
      },
    );
    expect(talk.model).toMatchObject({ messages: [], session: undefined });
    expect(talk.pending).toEqual([saved([])]);
  });

  it("stops a run that is going, without a note", () => {
    const talk = chat({ input: "Hi" }).send({ _tag: "Submitted" }).send({ _tag: "ClickedNewChat" });
    expect(talk.interrupted).toEqual([run("Hi")]);
    expect(talk.model.messages).toEqual([]);
    expect(talk.pending).toContainEqual(reload);
    talk.resolve(reload, { _tag: "Reloaded", state });
    expect(talk.pending.at(-1)).toEqual(saved([]));
  });
});

describe("a saved conversation", () => {
  const conversation = { messages: [asked("a", "Hi"), answered("b", "Hello")], session: "s1" };

  it("is restored for the open video, with its model and level", () => {
    const talk = story(Chat, props).send({ _tag: "Opened" });
    expect(talk.pending).toEqual([{ _tag: "Restore", name: "vapor" }]);
    talk.resolve(
      { _tag: "Restore", name: "vapor" },
      { _tag: "Restored", name: "vapor", conversation, agentModel: "sonnet", level: "look" },
    );
    expect(talk.model).toMatchObject({ ...conversation, agentModel: "sonnet", level: "look" });

    talk.send({ _tag: "TypedInput", text: "More" }).send({ _tag: "Submitted" });
    expect(talk.model.messages.map((message) => message.id)).toEqual(["a", "b", "2", "3"]);
  });

  it("is ignored when another video was opened in the meantime", () => {
    const talk = story(Chat, props)
      .send({ _tag: "Opened" })
      .withProps({ name: "other", context: undefined });
    talk.resolve(
      { _tag: "Restore", name: "vapor" },
      { _tag: "Restored", name: "vapor", conversation, agentModel: "sonnet", level: "look" },
    );
    expect(talk.model).toEqual(start);
  });
});

describe("the owner's choices and undo", () => {
  it("remembers the model and the level", () => {
    const talk = chat().send({ _tag: "PickedModel", agentModel: "sonnet" }).send({
      _tag: "PickedLevel",
      level: "spend",
    });
    expect(talk.pending).toEqual([
      { _tag: "RememberModel", agentModel: "sonnet" },
      { _tag: "RememberLevel", name: "vapor", level: "spend" },
    ]);
    talk.send({ _tag: "TypedInput", text: "Hi" }).send({ _tag: "Submitted" });
    expect(talk.pending).toContainEqual({ ...run("Hi", undefined, "spend"), agentModel: "sonnet" });
  });

  it("takes the last run back and notes it", () => {
    const talk = chat({
      messages: [asked("0", "Hi"), { ...answered("1", "The script changed."), changed: true }],
    }).send({ _tag: "ClickedUndo" });
    talk.resolve({ _tag: "UndoEdit", name: "vapor" }, { _tag: "Undone", state });
    expect(talk.model.messages.slice(1)).toEqual([
      { ...answered("1", "The script changed."), changed: false },
      answered("2", UNDONE),
    ]);
    expect(talk.pending).toEqual([{ _tag: "Announce", state }, saved(talk.model.messages)]);
  });
});

it("leaves the conversation alone when a run ends for a video that is no longer open", () => {
  const talk = chat({ input: "Hi" })
    .send({ _tag: "Submitted" })
    .withProps({ name: "other", context: undefined });
  talk.emit(run("Hi"), { _tag: "Streamed", event: { type: "text", text: "Late" } });
  talk.emit(run("Hi"), { _tag: "Streamed", event: { type: "end", changed: true, state } });
  talk.resolve(run("Hi"), { _tag: "Finished" });
  expect(talk.model.messages.at(-1)).toEqual(answered("1"));
  expect(talk.pending.slice(-3)).toEqual([
    { _tag: "Announce", state },
    { _tag: "AnnounceChange" },
    working(false),
  ]);
});
