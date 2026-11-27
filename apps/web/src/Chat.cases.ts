import { Component } from "@effect/ui";
import { Case } from "@effect/ui/testing";
import * as Layer from "effect/Layer";

import {
  ChatNoDeps,
  Conversations,
  ReloadVideo,
  RestoreConversation,
  Run,
  RunAgent,
  SaveConversation,
  UndoEdit,
  type ChatEntry,
  type ChatModel,
  type ChatProps,
} from "./Chat.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";

// The real Commands, over a conversation kept in memory and a server that is not there.
const ChatCase = ChatNoDeps.pipe(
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
  canUndo: true,
  busy: false,
  initialModel: "opus",
  initialLevel: "edit",
};

// The panel restores the saved conversation when it opens, so a case keeps its own there.
const layerWith = (messages: ReadonlyArray<ChatEntry>) =>
  Layer.mergeAll(
    Conversations.layerMemory({ vapor: { messages, session: "s1" } }),
    Preferences.layerMemory(),
    EditorClient.layerTest({}),
  );

const model = (fields: Partial<ChatModel>): ChatModel => ({
  messages: [],
  session: "s1",
  input: "",
  agentModel: "opus",
  level: "edit",
  run: Run.Idle(),
  seenSeed: null,
  restored: "vapor",
  expanded: [],
  atBottom: true,
  jumps: 0,
  ...fields,
});

const talk: ReadonlyArray<ChatEntry> = [
  { id: "0", role: "user", parts: [{ type: "text", text: "Make the first part shorter." }] },
  {
    id: "1",
    role: "assistant",
    parts: [
      { type: "text", text: "I cut the first part from five scenes to three." },
      { type: "tool", text: "Read videos/vapor/script.json" },
      { type: "tool", text: "Edit videos/vapor/script.json" },
      { type: "note", text: "The script changed." },
    ],
    cost: 0.42,
    changed: true,
  },
  { id: "2", role: "user", parts: [{ type: "text", text: "Which hook should we open with?" }] },
  {
    id: "3",
    role: "assistant",
    parts: [
      {
        type: "text",
        text: "Two hooks fit this video:\n1. The bug that cost a day (recommended)\n2. A number from the benchmark",
      },
    ],
    cost: 0.11,
  },
];

const streaming: ReadonlyArray<ChatEntry> = [
  { id: "0", role: "user", parts: [{ type: "text", text: "Tighten every part." }] },
  {
    id: "1",
    role: "assistant",
    parts: [
      { type: "text", text: "Reading the script first." },
      { type: "tool", text: "Read videos/vapor/script.json" },
      { type: "tool", text: "pnpm video vapor check" },
      { type: "tool", text: "Edit part 1" },
      { type: "tool", text: "Edit part 2" },
      { type: "tool", text: "Edit part 3" },
      { type: "tool", text: "pnpm video vapor check" },
    ],
  },
];

const failed: ReadonlyArray<ChatEntry> = [
  { id: "0", role: "user", parts: [{ type: "text", text: "Add a scene about forms." }] },
  {
    id: "1",
    role: "assistant",
    parts: [
      { type: "text", text: "Adding it after scene 4." },
      { type: "note", text: "The server went away." },
    ],
  },
];

// Each case is at /__workbench/Chat/<key> while `pnpm exec vp dev` runs.
export const ChatCases = Case.make(ChatCase, {
  empty: { props, layer: layerWith([]) },
  conversation: { props, model: model({ messages: talk }), layer: layerWith(talk) },
  streaming: {
    props,
    model: model({
      messages: streaming,
      run: Run.Running({ name: "vapor", streaming: true, elapsed: 74 }),
    }),
    layer: layerWith(streaming),
  },
  thinking: {
    props,
    model: model({
      messages: [
        ...talk,
        { id: "4", role: "user", parts: [{ type: "text", text: "1" }] },
        { id: "5", role: "assistant", parts: [] },
      ],
      run: Run.Running({ name: "vapor", streaming: false, elapsed: 3 }),
    }),
    layer: layerWith([
      ...talk,
      { id: "4", role: "user", parts: [{ type: "text", text: "1" }] },
      { id: "5", role: "assistant", parts: [] },
    ]),
  },
  failed: {
    props,
    model: model({ messages: failed, run: Run.Failed(), input: "Try again" }),
    layer: layerWith(failed),
  },
});
