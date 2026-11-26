import type { Seed } from "./aiRequests";
import { defineProgram, interrupt, type Step } from "./program/program";
import type { ChatEvent, ChatModel, RunLevel, VideoState } from "./types";

// The conversation with the agent about one video: what was said, the run that is going, and
// the model and level the owner picked. A conversation survives a page reload.

export interface Part {
  readonly type: "text" | "tool" | "note";
  readonly text: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly parts: ReadonlyArray<Part>;
  readonly cost?: number;
  // The run changed the script, so it can be taken back as one step.
  readonly changed?: boolean;
}

export interface Conversation {
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly session?: string | undefined;
}

// Stopping: the run was stopped and the editor asks the server where things stand.
type Run =
  | { readonly _tag: "Idle" }
  | { readonly _tag: "Running"; readonly name: string; readonly streaming: boolean }
  | { readonly _tag: "Stopping" }
  | { readonly _tag: "Failed" };

export interface ChatModelState {
  readonly messages: ReadonlyArray<ChatMessage>;
  // The agent's session, so the next request continues the conversation.
  readonly session: string | undefined;
  readonly input: string;
  readonly agentModel: ChatModel;
  readonly level: RunLevel;
  readonly run: Run;
}

export type ChatMsg =
  | { readonly _tag: "Opened" }
  | {
      readonly _tag: "Restored";
      readonly name: string;
      readonly conversation: Conversation;
      readonly agentModel: ChatModel;
      readonly level: RunLevel;
    }
  | { readonly _tag: "TypedInput"; readonly text: string }
  | { readonly _tag: "PickedModel"; readonly agentModel: ChatModel }
  | { readonly _tag: "PickedLevel"; readonly level: RunLevel }
  | { readonly _tag: "Submitted" }
  | { readonly _tag: "Seeded"; readonly seed: Seed }
  | { readonly _tag: "Streamed"; readonly event: ChatEvent }
  | { readonly _tag: "Finished" }
  | { readonly _tag: "Failed"; readonly message: string }
  | { readonly _tag: "ClickedStop" }
  | { readonly _tag: "Reloaded"; readonly state: VideoState }
  | { readonly _tag: "FailedReload" }
  | { readonly _tag: "ClickedUndo" }
  | { readonly _tag: "Undone"; readonly state: VideoState }
  | { readonly _tag: "FailedUndo" }
  | { readonly _tag: "ClickedNewChat" };

export type ChatCommand =
  | { readonly _tag: "Restore"; readonly name: string }
  | {
      readonly _tag: "Save";
      readonly name: string;
      readonly conversation: Conversation;
    }
  | { readonly _tag: "RememberModel"; readonly agentModel: ChatModel }
  | { readonly _tag: "RememberLevel"; readonly name: string; readonly level: RunLevel }
  // Streams the agent's events as `Streamed` until it ends.
  | {
      readonly _tag: "Chat";
      readonly name: string;
      readonly prompt: string;
      readonly session: string | undefined;
      readonly agentModel: ChatModel;
      readonly level: RunLevel;
    }
  // The server finishes on its own after a stop: ask it where things stand.
  | { readonly _tag: "Reload"; readonly name: string }
  | { readonly _tag: "UndoEdit"; readonly name: string }
  | { readonly _tag: "Working"; readonly busy: boolean }
  | { readonly _tag: "Announce"; readonly state: VideoState }
  | { readonly _tag: "AnnounceChange" };

export interface ChatProps {
  readonly name: string;
  // Which scene is open, so "this scene" means something to the agent.
  readonly context: string | undefined;
}

type ChatStep = Step<ChatModelState, ChatCommand>;

export const STOPPED =
  "Stopped. Anything the agent already changed is kept; use Undo to put it back.";
export const UNDONE = "Put the script back to how it was before the last change.";

const IDLE: Run = { _tag: "Idle" };

/** What the chat panel of Nuxt UI shows for a run. */
export const statusOf = (run: Run) =>
  run._tag === "Running"
    ? run.streaming
      ? "streaming"
      : "submitted"
    : run._tag === "Failed"
      ? "error"
      : "ready";

// Messages are only added, or all cleared, so the position is a unique id within the list.
const nextId = (messages: ReadonlyArray<ChatMessage>, offset = 0) =>
  String(messages.length + offset);

const note = (text: string): Part => ({ type: "note", text });

/** Changes the last message, which during a run is the agent's answer. */
const changeLast = (
  messages: ReadonlyArray<ChatMessage>,
  change: (message: ChatMessage) => ChatMessage,
): ReadonlyArray<ChatMessage> => {
  const last = messages.at(-1);
  return last ? [...messages.slice(0, -1), change(last)] : messages;
};

const addPart = (part: Part) => (message: ChatMessage) => ({
  ...message,
  parts: [...message.parts, part],
});

/** What one event of the agent adds to its answer. */
const answerWith = (answer: ChatMessage, event: ChatEvent): ChatMessage => {
  switch (event.type) {
    case "text":
    case "tool":
      return addPart({ type: event.type, text: event.text })(answer);
    case "done": {
      const priced = { ...answer, cost: event.cost };
      return event.failed ? addPart(note("The agent stopped with an error."))(priced) : priced;
    }
    case "error":
      return addPart(note(event.text))(answer);
    case "end":
      if (event.reverted)
        return addPart(
          note(
            `The change left a script that could not be read, so it was put back. ${event.reverted}`,
          ),
        )(answer);
      return event.changed
        ? { ...addPart(note("The script changed."))(answer), changed: true }
        : answer;
    case "start":
      return answer;
  }
};

const save = (model: ChatModelState, name: string): ChatCommand => ({
  _tag: "Save",
  name,
  conversation: { messages: model.messages, session: model.session },
});

// `level` is set when the app sends a request for you; what you type runs at the level you chose.
const startRun = (
  model: ChatModelState,
  props: ChatProps,
  level: RunLevel,
  fresh: boolean,
): ChatStep => {
  const prompt = model.input.trim();
  if (!prompt || model.run._tag === "Running") return [model];
  const session = fresh ? undefined : model.session;
  const messages: ReadonlyArray<ChatMessage> = [
    ...model.messages,
    { id: nextId(model.messages), role: "user", parts: [{ type: "text", text: prompt }] },
    { id: nextId(model.messages, 1), role: "assistant", parts: [] },
  ];
  return [
    {
      ...model,
      input: "",
      session,
      messages,
      run: { _tag: "Running", name: props.name, streaming: false },
    },
    { _tag: "Working", busy: true },
    {
      _tag: "Chat",
      name: props.name,
      prompt: props.context ? `${prompt}\n\n(${props.context})` : prompt,
      session,
      agentModel: model.agentModel,
      level,
    },
  ];
};

const streamed = (model: ChatModelState, props: ChatProps, event: ChatEvent): ChatStep => {
  const { run } = model;
  if (run._tag !== "Running") return [model];
  // A run for a video that is no longer open still tells the app, but leaves this conversation.
  const own = run.name === props.name;
  const streaming = run.streaming || event.type === "text" || event.type === "tool";
  const next: ChatModelState = {
    ...model,
    run: { ...run, streaming },
    ...(own && {
      messages: changeLast(model.messages, (answer) => answerWith(answer, event)),
      session: event.type === "start" ? event.session : model.session,
    }),
  };
  if (event.type !== "end") return [next];
  const announce: ChatCommand = { _tag: "Announce", state: event.state };
  return !event.reverted && event.changed
    ? [next, announce, { _tag: "AnnounceChange" }]
    : [next, announce];
};

// The run is over. An answer that said nothing says so.
const ended = (model: ChatModelState, props: ChatProps, run: Run, last?: Part): ChatStep => {
  const { run: was } = model;
  if (was._tag !== "Running") return [model];
  const working: ChatCommand = { _tag: "Working", busy: false };
  if (was.name !== props.name) return [{ ...model, run }, working];
  const messages = changeLast(model.messages, (answer) => {
    const parts = last ? [...answer.parts, last] : answer.parts;
    return { ...answer, parts: parts.length ? parts : [note("No answer.")] };
  });
  const next = { ...model, messages, run };
  return [next, working, save(next, props.name)];
};

const stop = (
  model: ChatModelState,
  props: ChatProps,
  messages: ChatModelState["messages"],
): ChatStep => [
  { ...model, messages, run: { _tag: "Stopping" } },
  interrupt("Chat"),
  { _tag: "Reload", name: props.name },
];

export const Chat = defineProgram<ChatModelState, ChatMsg, ChatCommand, ChatProps>({
  init: () => ({
    messages: [],
    session: undefined,
    input: "",
    agentModel: "opus",
    level: "edit",
    run: IDLE,
  }),
  latestOnly: ["Restore", "Chat"],
  update: (model, message, props) => {
    switch (message._tag) {
      case "Opened":
        return [model, { _tag: "Restore", name: props.name }];
      case "Restored":
        if (message.name !== props.name) return [model];
        return [
          {
            ...model,
            messages: message.conversation.messages,
            session: message.conversation.session,
            agentModel: message.agentModel,
            level: message.level,
          },
        ];
      case "TypedInput":
        return [{ ...model, input: message.text }];
      case "PickedModel":
        return [
          { ...model, agentModel: message.agentModel },
          { _tag: "RememberModel", agentModel: message.agentModel },
        ];
      case "PickedLevel":
        return [
          { ...model, level: message.level },
          { _tag: "RememberLevel", name: props.name, level: message.level },
        ];
      case "Submitted":
        return startRun(model, props, model.level, false);
      // A request that starts outside the panel is sent as if you had typed it.
      case "Seeded":
        return startRun(
          { ...model, input: message.seed.text },
          props,
          message.seed.level,
          message.seed.fresh ?? false,
        );
      case "Streamed":
        return streamed(model, props, message.event);
      case "Finished":
        return ended(model, props, IDLE);
      case "Failed":
        return ended(model, props, { _tag: "Failed" }, note(message.message));
      case "ClickedStop":
        if (model.run._tag !== "Running") return [model];
        return stop(
          model,
          props,
          model.run.name === props.name
            ? changeLast(model.messages, addPart(note(STOPPED)))
            : model.messages,
        );
      // A run started after the stop is not over: it says so itself when it ends.
      case "Reloaded":
      case "FailedReload": {
        const announce: ReadonlyArray<ChatCommand> =
          message._tag === "Reloaded" ? [{ _tag: "Announce", state: message.state }] : [];
        if (model.run._tag !== "Stopping") return [model, ...announce];
        const next = { ...model, run: IDLE };
        return [next, ...announce, { _tag: "Working", busy: false }, save(next, props.name)];
      }
      case "ClickedUndo":
        return [model, { _tag: "UndoEdit", name: props.name }];
      case "Undone": {
        const lastRun = model.messages.findLastIndex((each) => each.role === "assistant");
        const messages: ReadonlyArray<ChatMessage> = [
          ...model.messages.map((each, at) =>
            at === lastRun ? { ...each, changed: false } : each,
          ),
          { id: nextId(model.messages), role: "assistant", parts: [note(UNDONE)] },
        ];
        const next = { ...model, messages };
        return [next, { _tag: "Announce", state: message.state }, save(next, props.name)];
      }
      case "FailedUndo":
        return [model];
      case "ClickedNewChat": {
        const cleared = { ...model, messages: [], session: undefined };
        return model.run._tag === "Running"
          ? [...stop(cleared, props, []), save(cleared, props.name)]
          : [cleared, save(cleared, props.name)];
      }
    }
  },
});
