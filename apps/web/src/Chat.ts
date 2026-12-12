// Ask for changes in plain words. The request goes to Claude Code on this machine, which edits the
// script of the open video and reports back. The conversation belongs to one video and survives a
// page reload; one Chat lives across videos and follows `name`.
import { Command, Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { clock60 } from "./App.logic.ts";
import { answersOf, changesLine, rowsOf, totalCost } from "./Chat.logic.ts";
import { Seed } from "./domain/Editor.ts";
import { ChatEvent, ChatModel as AgentModel, RunLevel, VideoState } from "./domain/State.ts";
import { EditorClient } from "./services/EditorClient.ts";
import {
  Preference,
  Preferences,
  readPreference,
  WritePreference,
  writePreference,
} from "./services/Preferences.ts";
import { isKey, KEYMAP } from "./keys.logic.ts";
import "./Chat.css";

// One piece of a message: what was said, a step the agent took, or a note from the editor.
export const ChatPart = Schema.Struct({
  type: Schema.Literals(["text", "tool", "note"]),
  text: Schema.String,
});
export type ChatPart = typeof ChatPart.Type;

export const ChatEntry = Schema.Struct({
  id: Schema.String,
  role: Schema.Literals(["user", "assistant"]),
  parts: Schema.Array(ChatPart),
  cost: Schema.optionalKey(Schema.Number),
  // The run changed the script, so it can be taken back as one step.
  changed: Schema.optionalKey(Schema.Boolean),
});
export type ChatEntry = typeof ChatEntry.Type;

// What is kept per video in `sessionStorage`. The shape stays, so a stored conversation still reads.
export const Conversation = Schema.Struct({
  messages: Schema.Array(ChatEntry),
  session: Schema.optionalKey(Schema.String),
});
export type Conversation = typeof Conversation.Type;

// Stopping: the run was stopped and the editor asks the server where things stand.
// `elapsed` is how many seconds the run has taken, counted by a Subscription while it goes.
export const Run = UiSchema.TaggedEnum({
  Idle: {},
  Running: { name: Schema.String, streaming: Schema.Boolean, elapsed: Schema.Number },
  Stopping: {},
  Failed: {},
});
export type Run = typeof Run.Type;

export const ChatProps = Schema.Struct({
  name: Schema.String,
  canUndo: Schema.Boolean,
  // A slow job runs: nothing can be sent or undone.
  busy: Schema.Boolean,
  // Which scene is open, so "this scene" means something to the agent.
  context: Schema.optional(Schema.String),
  // A request the app sends for you. A new `id` sends it; the one there at mount is not sent.
  seed: Schema.optional(Seed),
  initialModel: AgentModel,
  initialLevel: RunLevel,
});
export type ChatProps = typeof ChatProps.Type;

export const ChatModel = Schema.Struct({
  proposalFor: Schema.optional(Schema.String),
  messages: Schema.Array(ChatEntry),
  // The agent's session, so the next request continues the conversation.
  session: Schema.NullOr(Schema.String),
  input: Schema.String,
  agentModel: AgentModel,
  level: RunLevel,
  run: Run,
  // The seed already sent, or there at mount.
  seenSeed: Schema.NullOr(Schema.Number),
  // The video whose conversation was read back. A seed waits for it, or the conversation read
  // back after it would replace what the seed started.
  restored: Schema.NullOr(Schema.String),
  // Folded step rows the owner opened, by `<message id>:<row>`.
  expanded: Schema.Array(Schema.String),
  // The log shows its newest line; when not, a button jumps there.
  atBottom: Schema.Boolean,
  jumps: Schema.Number,
});
export type ChatModel = typeof ChatModel.Type;

export const ChatMessage = UiSchema.TaggedEnum({
  OpenedVideo: { name: Schema.String },
  CompletedRestoreConversation: {
    name: Schema.String,
    conversation: Conversation,
    level: RunLevel,
  },
  UpdatedInput: { text: Schema.String },
  ClickedSuggestion: { text: Schema.String },
  PickedModel: { agentModel: AgentModel },
  PickedLevel: { level: RunLevel },
  // The send button, or Enter in the prompt.
  RequestedSend: {},
  // One of the numbered answers under the agent's question, sent as if you had typed it.
  ClickedAnswer: { text: Schema.String },
  Seeded: { seed: Seed },
  Streamed: { event: ChatEvent },
  SucceededRunAgent: {},
  FailedRunAgent: { message: Schema.String },
  Ticked: { seconds: Schema.Number },
  AcceptedProposal: {},
  DiscardedProposal: {},
  ClickedStop: {},
  SucceededReloadVideo: { state: VideoState },
  FailedReloadVideo: {},
  ClickedUndo: {},
  SucceededUndoEdit: { state: VideoState },
  FailedUndoEdit: {},
  ClickedNewChat: {},
  ToggledSteps: { key: Schema.String },
  ScrolledLog: { atBottom: Schema.Boolean },
  ClickedNewest: {},
});
export type ChatMessage = typeof ChatMessage.Type;

export const ChatEvents = UiSchema.TaggedEnum({
  // The server's state of the video after the agent, a stop or an undo.
  Updated: { state: VideoState },
  // A run changed the script.
  Changed: {},
  // A run started, and the run is over.
  Started: {},
  Settled: {},
  // The conversation was cleared.
  Cleared: {},
});
export type ChatEvents = typeof ChatEvents.Type;

export const STOPPED =
  "Stopped. Anything the agent already changed is kept; use Undo to put it back.";
export const UNDONE = "Put the script back to how it was before the last change.";

const SUGGESTIONS = [
  "Make the first part shorter and punchier.",
  "Add a scene that explains what happens with forms.",
  "Rewrite the last part in simpler words.",
  "Which scenes are too long? Suggest cuts, but do not change anything yet.",
];

// What a run may do. It starts at "edit": slow work is switched on by you, per video.
const LEVELS: ReadonlyArray<{ readonly value: RunLevel; readonly label: string }> = [
  { value: "look", label: "Look only" },
  { value: "edit", label: "Edit" },
  { value: "spend", label: "Edit and spend" },
];

const ICONS = {
  chevron: "m6 9 6 6 6-6",
  down: "M12 5v14m-7-7 7 7 7-7",
  up: "M12 19V5m-7 7 7-7 7 7",
  stop: "M6 6h12v12H6z",
};

/** What the chat panel shows for a run. */
export const statusOf = (run: Run) =>
  run._tag === "Running"
    ? run.streaming
      ? "streaming"
      : "submitted"
    : run._tag === "Failed"
      ? "error"
      : "ready";

// The conversation of each video, in this tab's sessionStorage.
export interface ConversationsShape {
  readonly read: (video: string) => Effect.Effect<Conversation>;
  readonly write: (video: string, conversation: Conversation) => Effect.Effect<void>;
}

const keyOf = (video: string) => `sketchcast-chat-${video}`;
const EMPTY: Conversation = { messages: [] };
const decodeStored = Schema.decodeUnknownOption(Schema.fromJsonString(Conversation));
const encodeStored = Schema.encodeSync(Schema.fromJsonString(Conversation));

// sessionStorage throws in a private window or when full. A lost conversation is a convenience
// lost, so a failure reads as empty and a write that fails is dropped.
const attempt = <A>(run: () => A, fallback: A): A => {
  try {
    return run();
  } catch {
    return fallback;
  }
};

const over = (storage: () => Pick<Storage, "getItem" | "setItem">): ConversationsShape => ({
  read: Effect.fn("Conversations.read")((video: string) =>
    Effect.sync(() =>
      Option.getOrElse(
        decodeStored(attempt(() => storage().getItem(keyOf(video)), null)),
        () => EMPTY,
      ),
    ),
  ),
  write: Effect.fn("Conversations.write")((video: string, conversation: Conversation) =>
    Effect.sync(() =>
      attempt(() => storage().setItem(keyOf(video), encodeStored(conversation)), undefined),
    ),
  ),
});

export class Conversations extends Context.Service<Conversations, ConversationsShape>()(
  "@sketchcast/web/Chat/Conversations",
) {
  static readonly layerBrowser = Layer.succeed(
    Conversations,
    Conversations.of(over(() => globalThis.sessionStorage)),
  );

  // Starts from `seed`, by video. A test reads what was written with `yield* Conversations`.
  static readonly layerMemory = (seed: Readonly<Record<string, Conversation>> = {}) =>
    Layer.sync(Conversations, () => {
      const entries = new Map(
        Object.entries(seed).map(([video, conversation]) => [
          keyOf(video),
          encodeStored(conversation),
        ]),
      );
      return Conversations.of(
        over(() => ({
          getItem: (key) => entries.get(key) ?? null,
          setItem: (key, value) => void entries.set(key, value),
        })),
      );
    });
}

// Reads the saved conversation of a video and the level chosen for it.
export class RestoreConversation extends Command.Service<RestoreConversation>()(
  "chat/RestoreConversation",
  { args: { name: Schema.String }, success: ChatMessage, mode: "switch" },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const conversations = yield* Conversations;
      const preferences = yield* Preferences;
      return ({ name }) =>
        Effect.gen(function* () {
          const conversation = yield* conversations.read(name);
          const level = yield* readPreference(Preference.chatLevel(name)).pipe(
            Effect.provideService(Preferences, preferences),
          );
          return ChatMessage.CompletedRestoreConversation({ name, conversation, level });
        });
    }),
  );
}

// Silent, and in order, so the last state of a conversation is the one kept.
export class SaveConversation extends Command.Service<SaveConversation>()("chat/SaveConversation", {
  args: { name: Schema.String, conversation: Conversation },
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const conversations = yield* Conversations;
      return ({ name, conversation }) => conversations.write(name, conversation);
    }),
  );
}

// One request to the agent: every event it reports, then how it ended. Interrupting it stops the
// agent on the server.
export class RunAgent extends Command.Service<RunAgent>()("chat/RunAgent", {
  args: {
    name: Schema.String,
    prompt: Schema.String,
    session: Schema.NullOr(Schema.String),
    agentModel: AgentModel,
    level: RunLevel,
  },
  success: ChatMessage,
  stream: true,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, prompt, session, agentModel, level }) =>
        client
          .chat({
            name,
            prompt,
            model: agentModel,
            level,
            ...(session === null ? {} : { session }),
          })
          .pipe(
            Stream.map((event) => ChatMessage.Streamed({ event })),
            Stream.concat(Stream.make(ChatMessage.SucceededRunAgent())),
            Stream.catch(({ message }) => Stream.make(ChatMessage.FailedRunAgent({ message }))),
          );
    }),
  );
}

// The server finishes on its own after a stop: ask it where things stand.
export class ReloadVideo extends Command.Service<ReloadVideo>()("chat/ReloadVideo", {
  args: { name: Schema.String },
  success: ChatMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name }) =>
        client.getVideo({ name }).pipe(
          Effect.match({
            onSuccess: (state) => ChatMessage.SucceededReloadVideo({ state }),
            onFailure: () => ChatMessage.FailedReloadVideo(),
          }),
        );
    }),
  );
}

export class UndoEdit extends Command.Service<UndoEdit>()("chat/UndoEdit", {
  args: { name: Schema.String },
  success: ChatMessage,
  mode: "queue",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name }) =>
        client.undoEdit({ name }).pipe(
          Effect.match({
            onSuccess: (state) => ChatMessage.SucceededUndoEdit({ state }),
            onFailure: () => ChatMessage.FailedUndoEdit(),
          }),
        );
    }),
  );
}

// Keeps the newest message in view while the agent writes, unless the owner scrolled up, and
// reports whether the log is at its end. A new run (`submitted`) or a jump brings it back.
export const FollowLog = Mount.makeStream(
  "FollowLog",
  { args: { submitted: Schema.Boolean, jumps: Schema.Number } },
  (node: HTMLElement, _args, changes) =>
    Stream.callback<boolean>((queue) =>
      Effect.gen(function* () {
        let atBottom = true;
        const nearBottom = () => node.scrollHeight - node.scrollTop - node.clientHeight < 24;
        const toBottom = () => {
          node.scrollTop = node.scrollHeight;
        };
        const report = () => {
          const now = nearBottom();
          if (now === atBottom) return;
          atBottom = now;
          Queue.offerUnsafe(queue, now);
        };
        const grew = () => (atBottom ? toBottom() : report());
        const observer = new MutationObserver(grew);
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            observer.observe(node, { childList: true, subtree: true, characterData: true });
            node.addEventListener("scroll", report, { passive: true });
            toBottom();
          }),
          () =>
            Effect.sync(() => {
              observer.disconnect();
              node.removeEventListener("scroll", report);
            }),
        );
        let last: { readonly submitted: boolean; readonly jumps: number } | undefined;
        yield* Stream.runForEach(changes, (args) =>
          Effect.sync(() => {
            if (last && ((args.submitted && !last.submitted) || args.jumps !== last.jumps)) {
              toBottom();
              report();
            }
            last = args;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// The prompt grows with what is typed, up to a few lines.
const PROMPT_MAX = 160;
export const FitPrompt = Mount.make(
  "FitPrompt",
  { args: { value: Schema.String } },
  (node: HTMLTextAreaElement, _args, changes) =>
    Stream.runForEach(changes, () =>
      Effect.sync(() => {
        node.style.height = "auto";
        node.style.height = `${Math.min(node.scrollHeight, PROMPT_MAX)}px`;
      }),
    ).pipe(Effect.as(Component.noop)),
);

// Messages are only added, or all cleared, so the position is a unique id within the list.
const nextId = (messages: ReadonlyArray<ChatEntry>, offset = 0) => String(messages.length + offset);

const note = (text: string): ChatPart => ({ type: "note", text });

/** Changes the last message, which during a run is the agent's answer. */
const changeLast = (
  messages: ReadonlyArray<ChatEntry>,
  change: (message: ChatEntry) => ChatEntry,
): ReadonlyArray<ChatEntry> => {
  const last = messages.at(-1);
  return last ? [...messages.slice(0, -1), change(last)] : messages;
};

const addPart =
  (part: ChatPart) =>
  (message: ChatEntry): ChatEntry => ({ ...message, parts: [...message.parts, part] });

/** What one event of the agent adds to its answer. */
const answerWith = (answer: ChatEntry, event: ChatEvent): ChatEntry => {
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
        ? { ...addPart(note(changesLine(event.edits ?? [])))(answer), changed: true }
        : answer;
    case "start":
      return answer;
  }
};

const conversationOf = (model: ChatModel): Conversation =>
  model.session === null
    ? { messages: model.messages }
    : { messages: model.messages, session: model.session };

const save = (model: ChatModel, name: string) =>
  SaveConversation.make({ name, conversation: conversationOf(model) });

const ChatDef = Html.component({
  name: "Chat",
  restore: false,
  props: ChatProps,
  model: ChatModel,
  message: ChatMessage,
  events: ChatEvents,
});

type Update = Component.Update<ChatModel, ChatMessage, ChatEvents, ChatProps>;

// `level` is set when the app sends a request for you; what you type runs at the level you chose.
// A prompt that did not come from the input leaves what you were typing there.
const startRun = (
  $: Update,
  model: ChatModel,
  level: RunLevel,
  fresh: boolean,
  said?: string,
  proposal = false,
) => {
  const prompt = (said ?? model.input).trim();
  if (!prompt || model.run._tag === "Running") return $.set(model);
  const session = fresh ? null : model.session;
  const { name, context } = $.props;
  return $.set({
    ...model,
    proposalFor: proposal ? (context ?? "") : undefined,
    input: said === undefined ? "" : model.input,
    session,
    messages: [
      ...model.messages,
      { id: nextId(model.messages), role: "user", parts: [{ type: "text", text: prompt }] },
      { id: nextId(model.messages, 1), role: "assistant", parts: [] },
    ],
    run: Run.Running({ name, streaming: false, elapsed: 0 }),
  })
    .emit(ChatEvents.Started())
    .run(
      RunAgent.make({
        name,
        prompt: context ? `${prompt}\n\n(${context})` : prompt,
        session,
        agentModel: model.agentModel,
        level,
      }),
    );
};

const streamed = ($: Update, event: ChatEvent) => {
  const { run } = $.model;
  if (run._tag !== "Running") return $.model;
  // A run for a video that is no longer open still tells the app, but leaves this conversation.
  const own = run.name === $.props.name;
  const next = $.evolve({
    run: Run.Running({
      ...run,
      streaming: run.streaming || event.type === "text" || event.type === "tool",
    }),
    ...((!own || event.type === "error" || (event.type === "done" && event.failed)) && {
      proposalFor: undefined,
    }),
    ...(own && {
      messages: changeLast($.model.messages, (answer) => answerWith(answer, event)),
      session: event.type === "start" ? event.session : $.model.session,
    }),
  });
  if (event.type !== "end") return next;
  const announced = next.emit(ChatEvents.Updated({ state: event.state }));
  return !event.reverted && event.changed ? announced.emit(ChatEvents.Changed()) : announced;
};

// The run is over. An answer that said nothing says so.
const ended = ($: Update, run: Run, last?: ChatPart) => {
  const { run: was } = $.model;
  if (was._tag !== "Running") return $.model;
  if (was.name !== $.props.name) return $.evolve({ run }).emit(ChatEvents.Settled());
  const messages = changeLast($.model.messages, (answer) => {
    const parts = last ? [...answer.parts, last] : answer.parts;
    return { ...answer, parts: parts.length ? parts : [note("No answer.")] };
  });
  const next = { ...$.model, messages, run };
  return $.set(next).emit(ChatEvents.Settled()).run(save(next, $.props.name));
};

const stop = ($: Update, model: ChatModel) =>
  $.set({ ...model, proposalFor: undefined, run: Run.Stopping() })
    .run(Command.interrupt(RunAgent))
    .run(ReloadVideo.make({ name: $.props.name }));

// The Stopping run is over once the server answered. A run started after the stop is not over:
// it says so itself when it ends.
const reloaded = ($: Update, state: VideoState | undefined) => {
  const announced = state === undefined ? $ : $.emit(ChatEvents.Updated({ state }));
  if ($.model.run._tag !== "Stopping") return announced;
  const next = { ...$.model, run: Run.Idle() };
  return announced.set(next).emit(ChatEvents.Settled()).run(save(next, $.props.name));
};

const glyph = <M>(h: Html.H<M>, d: string) =>
  h.svg
    .class("icon")
    .attrs({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
    })
    .children(h.path.attr("d", d));

const money = (cost: number) => `$${cost.toFixed(2)}`;

export const ChatNoDeps = ChatDef.make({
  init: ($) => ({
    messages: [],
    session: null,
    input: "",
    agentModel: $.props.initialModel,
    level: $.props.initialLevel,
    run: Run.Idle(),
    seenSeed: $.props.seed?.id ?? null,
    restored: null,
    expanded: [],
    atBottom: true,
    jumps: 0,
  }),
  update: {
    OpenedVideo: ($, { name }) =>
      name === $.props.name ? $.run(RestoreConversation.make({ name })) : $.model,
    CompletedRestoreConversation: ($, { name, conversation, level }) =>
      name === $.props.name
        ? $.evolve({
            proposalFor: undefined,
            messages: conversation.messages,
            session: conversation.session ?? null,
            level,
            restored: name,
          })
        : $.model,
    UpdatedInput: ($, { text }) => $.evolve({ input: text }),
    ClickedSuggestion: ($, { text }) => $.evolve({ input: text }),
    PickedModel: ($, { agentModel }) =>
      $.evolve({ agentModel }).run(writePreference(Preference.chatModel, agentModel)),
    PickedLevel: ($, { level }) =>
      $.evolve({ level }).run(writePreference(Preference.chatLevel($.props.name), level)),
    RequestedSend: ($) => startRun($, $.model, $.model.level, false),
    ClickedAnswer: ($, { text }) => startRun($, $.model, $.model.level, false, text),
    // A request that starts outside the panel is sent as if you had typed it.
    Seeded: ($, { seed }) => {
      const keeps = seed.keepsLevel === true;
      const step = startRun(
        $,
        {
          ...$.model,
          input: seed.text,
          seenSeed: seed.id,
          ...(keeps && { level: seed.level }),
        },
        seed.level,
        seed.fresh ?? false,
        undefined,
        seed.proposal,
      );
      return keeps
        ? step.run(writePreference(Preference.chatLevel($.props.name), seed.level))
        : step;
    },
    Streamed: ($, { event }) => streamed($, event),
    Ticked: ($, { seconds }) => {
      const { run } = $.model;
      if (run._tag !== "Running") return $.model;
      return $.evolve({ run: Run.Running({ ...run, elapsed: run.elapsed + seconds }) });
    },
    SucceededRunAgent: ($) => ended($, Run.Idle()),
    FailedRunAgent: ($, { message }) => ended($, Run.Failed(), note(message)),
    DiscardedProposal: ($) => $.evolve({ proposalFor: undefined }),
    AcceptedProposal: ($) =>
      $.model.proposalFor === ($.props.context ?? "") &&
      $.model.run._tag === "Idle" &&
      $.model.session &&
      !$.props.busy
        ? startRun(
            $,
            $.model,
            "edit",
            false,
            "Apply only the change you just proposed to this selection.",
          )
        : $.model,
    ClickedStop: ($) => {
      const { run } = $.model;
      if (run._tag !== "Running") return $.model;
      return stop($, {
        ...$.model,
        messages:
          run.name === $.props.name
            ? changeLast($.model.messages, addPart(note(STOPPED)))
            : $.model.messages,
      });
    },
    SucceededReloadVideo: ($, { state }) => reloaded($, state),
    FailedReloadVideo: ($) => reloaded($, undefined),
    ClickedUndo: ($) => $.run(UndoEdit.make({ name: $.props.name })),
    SucceededUndoEdit: ($, { state }) => {
      const lastRun = $.model.messages.findLastIndex((each) => each.role === "assistant");
      const next: ChatModel = {
        ...$.model,
        messages: [
          ...$.model.messages.map((each, at) =>
            at === lastRun ? { ...each, changed: false } : each,
          ),
          { id: nextId($.model.messages), role: "assistant", parts: [note(UNDONE)] },
        ],
      };
      return $.set(next).emit(ChatEvents.Updated({ state })).run(save(next, $.props.name));
    },
    FailedUndoEdit: ($) => $.model,
    ClickedNewChat: ($) => {
      const cleared: ChatModel = {
        ...$.model,
        proposalFor: undefined,
        messages: [],
        session: null,
        expanded: [],
      };
      const step = $.model.run._tag === "Running" ? stop($, cleared) : $.set(cleared);
      return step.run(save(cleared, $.props.name)).emit(ChatEvents.Cleared());
    },
    ToggledSteps: ($, { key }) =>
      $.evolve({
        expanded: (expanded) =>
          expanded.includes(key) ? expanded.filter((each) => each !== key) : [...expanded, key],
      }),
    ScrolledLog: ($, { atBottom }) => $.evolve({ atBottom }),
    ClickedNewest: ($) => $.evolve({ jumps: (jumps) => jumps + 1 }),
  },
  subscriptions: ({ model, props }) => [
    // Once for each video the panel shows, the first one included.
    Subscription.make("open", props.name, (name) => Stream.make(ChatMessage.OpenedVideo({ name }))),
    props.seed !== undefined &&
      props.seed.id !== model.seenSeed &&
      model.restored === props.name &&
      Subscription.make("seed", props.seed.id, () =>
        Stream.make(ChatMessage.Seeded({ seed: props.seed as Seed })),
      ),
    model.run._tag === "Running" &&
      Subscription.make(
        "tick",
        Stream.tick("1 second").pipe(Stream.drop(1), Stream.as(ChatMessage.Ticked({ seconds: 1 }))),
      ),
  ],
  view: (h, model) => {
    const { name, busy, canUndo } = h.props;
    const status = statusOf(model.run);
    const running = model.run._tag === "Running";
    const elapsed = model.run._tag === "Running" ? clock60(model.run.elapsed) : undefined;
    const spent = totalCost(model.messages);
    const newest = model.messages.at(-1);
    const lastRun = model.messages.findLast((message) => message.role === "assistant");
    // The agent ended on a numbered list: its options become buttons until one is sent.
    const answers =
      model.run._tag === "Idle" && newest?.role === "assistant"
        ? answersOf(
            newest.parts
              .slice(newest.parts.findLastIndex((part) => part.type !== "text") + 1)
              .map((part) => part.text)
              .join("\n"),
          )
        : [];

    const messageView = (message: ChatEntry) =>
      h.article
        .key(message.id)
        .class("message", message.role)
        .children(
          h.div.class("content").children(
            rowsOf(message.parts, running && message === newest).map((row, at) => {
              const key = `${message.id}:${at}`;
              switch (row.type) {
                case "text":
                  return h.p.key(key).class("said").children(row.text);
                case "note":
                  return h.p.key(key).class("noted").children(row.text);
                case "tool":
                  return h.div
                    .key(key)
                    .class("step")
                    .attr("title", row.text)
                    .children(h.span.class("label", row.going && "shimmer").children(row.text));
                case "steps": {
                  const open = model.expanded.includes(key);
                  return h.div
                    .key(key)
                    .class("step")
                    .children(
                      h.button
                        .class("label", open && "open")
                        .attrs({ type: "button", "aria-expanded": String(open) })
                        .on("click", ChatMessage.ToggledSteps({ key }))
                        .children(`${row.steps.length} steps`, glyph(h, ICONS.chevron)),
                      open &&
                        h.ol
                          .class("steps")
                          .children(row.steps.map((step, i) => h.li.key(String(i)).children(step))),
                    );
                }
              }
            }),
            message === newest &&
              answers.length > 0 &&
              h.div
                .class("answers")
                .attrs({ role: "group", "aria-label": "Answers to pick" })
                .children(
                  answers.map((answer) =>
                    h.button
                      .key(String(answer.number))
                      .class("suggestion", "answer", answer.recommended && "recommended")
                      .attr("type", "button")
                      .disabled(busy)
                      .on("click", ChatMessage.ClickedAnswer({ text: answer.text }))
                      .children(
                        h.span.class("number").children(String(answer.number)),
                        h.span(answer.label),
                        answer.recommended && h.span.class("meta").children("recommended"),
                      ),
                  ),
                ),
            message.cost !== undefined &&
              message.cost > 0 &&
              h.p
                .class("meta", "cost")
                .attr(
                  "title",
                  "What this message would cost at API prices. Your subscription covers it.",
                )
                .children(`${money(message.cost)} at API prices`),
          ),
        );

    return h.aside
      .attr("data-c", "Chat")
      .attr("aria-label", "Ask Claude")
      .children(
        h.header.children(
          h.select
            .class("select", "model")
            .attr("aria-label", "Model")
            .value(model.agentModel)
            .on("change", ({ value }) =>
              ChatMessage.PickedModel({ agentModel: value === "sonnet" ? "sonnet" : "opus" }),
            )
            .children(
              (["opus", "sonnet"] as const).map((each) =>
                h.option
                  .key(each)
                  .attr("value", each)
                  .selected(each === model.agentModel)
                  .children(each),
              ),
            ),
          h.select
            .class("select", "level")
            .attrs({
              "aria-label": "What a run may do",
              title:
                "Look only: reads and suggests. Edit: changes the script. Edit and spend: may also make the voice, render, and build a thumbnail or Short.",
            })
            .value(model.level)
            .on("change", ({ value }) =>
              ChatMessage.PickedLevel({
                level: value === "look" || value === "spend" ? value : "edit",
              }),
            )
            .children(
              LEVELS.map((each) =>
                h.option
                  .key(each.value)
                  .attr("value", each.value)
                  .selected(each.value === model.level)
                  .children(each.label),
              ),
            ),
          spent > 0 &&
            h.span
              .class("meta", "spent")
              .attr(
                "title",
                "What this chat would cost at API prices. Your subscription covers it.",
              )
              .children(money(spent)),
          h.span.class("grow"),
          h.button
            .class("plain")
            .attr("type", "button")
            .disabled(model.messages.length === 0)
            .on("click", ChatMessage.ClickedNewChat())
            .children("New chat"),
        ),
        h.div
          .class("body")
          .onMount(
            FollowLog({ submitted: status === "submitted", jumps: model.jumps }).pipe(
              Mount.map((atBottom) => ChatMessage.ScrolledLog({ atBottom })),
            ),
          )
          .children(
            model.messages.length === 0
              ? h.div.class("empty").children(
                  h.p.class("hand").children("Tell me what to change."),
                  h.p
                    .class("meta")
                    .children(
                      `It runs Claude Code on this machine, on your own subscription, and edits the script of "${name}".`,
                    ),
                  SUGGESTIONS.map((suggestion) =>
                    h.button
                      .key(suggestion)
                      .class("suggestion")
                      .attr("type", "button")
                      .on("click", ChatMessage.ClickedSuggestion({ text: suggestion }))
                      .children(suggestion),
                  ),
                )
              : h.div
                  .class("log")
                  .attrs({ role: "log", "aria-label": "Conversation" })
                  .children(
                    // An answer that has nothing yet is the waiting line below.
                    model.messages.filter((message) => message.parts.length > 0).map(messageView),
                    status === "submitted" &&
                      h.p
                        .class("waiting")
                        .children(
                          h.span.class("shimmer").children("Thinking…"),
                          elapsed !== undefined && h.span.class("meta").children(elapsed),
                        ),
                    !model.atBottom &&
                      h.button
                        .class("newest")
                        .attr("type", "button")
                        .on("click", ChatMessage.ClickedNewest())
                        .children("Newest", glyph(h, ICONS.down)),
                  ),
          ),
        h.footer.children(
          model.proposalFor !== undefined &&
            model.run._tag === "Idle" &&
            model.session !== null &&
            newest?.parts.some((part) => part.type === "text") &&
            h.div.children(
              h.button
                .class("btn")
                .disabled(busy || model.proposalFor !== (h.props.context ?? ""))
                .attr("title", "Ask Claude to apply the proposal with edit permission")
                .on("click", ChatMessage.AcceptedProposal())
                .children("Apply with Claude"),
              h.button
                .class("btn")
                .on("click", ChatMessage.DiscardedProposal())
                .children("Discard"),
            ),
          canUndo &&
            h.button
              .class("btn", "undo")
              .attr("type", "button")
              .disabled((status !== "ready" && status !== "error") || busy)
              .on("click", ChatMessage.ClickedUndo())
              .children(lastRun?.changed === true ? "Undo this run" : "Undo last change"),
          h.form
            .class("prompt")
            .on("submit", ChatMessage.RequestedSend())
            .children(
              h.textarea
                .attrs({
                  "aria-label": "Ask Claude",
                  placeholder: "Ask for a change to the video…",
                  rows: "1",
                })
                .value(model.input)
                .disabled(busy)
                .onMount(FitPrompt({ value: model.input }))
                .on("input", ({ value }) => ChatMessage.UpdatedInput({ text: value }))
                .on(
                  "keydown",
                  (pressed) =>
                    isKey(KEYMAP.chat.send, pressed) && !pressed.composing
                      ? ChatMessage.RequestedSend()
                      : undefined,
                  { preventDefault: true },
                ),
              h.div.class("actions").children(
                elapsed !== undefined &&
                  h.span
                    .class("meta", "elapsed")
                    .attr("title", "How long this run has taken")
                    .children(elapsed),
                // After a failed run the button sends again; the error is a note in the answer.
                running
                  ? h.button
                      .class("send")
                      .attrs({ type: "button", "aria-label": "Stop" })
                      .on("click", ChatMessage.ClickedStop())
                      .children(glyph(h, ICONS.stop))
                  : h.button
                      .class("send")
                      .attrs({ type: "submit", "aria-label": "Send" })
                      .disabled(busy)
                      .children(glyph(h, ICONS.up)),
              ),
            ),
        ),
      );
  },
});

export const Chat = ChatNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      RestoreConversation.layer,
      SaveConversation.layer,
      RunAgent.layer,
      ReloadVideo.layer,
      UndoEdit.layer,
      WritePreference.layer,
    ).pipe(
      // The connection is the editor's: it provides one for every component below it.
      Layer.provide(Layer.mergeAll(Preferences.layerBrowser, Conversations.layerBrowser)),
    ),
  ),
);
