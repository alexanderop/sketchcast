<script setup lang="ts">
// Ask for changes in plain words. The request goes to Claude Code on this
// machine, which edits the script of the open video and reports back.
import { computed, watch } from "vue";
import { api } from "./rpc/commands";
import type { Seed } from "./aiRequests";
import { totalCost } from "./Chat.logic";
import { Chat, statusOf, type ChatCommand, type ChatMsg, type Conversation } from "./Chat.program";
import type { Runner } from "./program/program";
import { useProgram } from "./program/useProgram";
import type { RunLevel, VideoState } from "./types";

const props = defineProps<{
  name: string;
  canUndo: boolean;
  busy: boolean;
  context?: string | undefined;
  seed?: Seed | undefined;
}>();
const emit = defineEmits<{ updated: [state: VideoState]; changed: []; working: [busy: boolean] }>();

const SUGGESTIONS = [
  "Make the first part shorter and punchier.",
  "Add a scene that explains what happens with forms.",
  "Rewrite the last part in simpler words.",
  "Which scenes are too long? Suggest cuts, but do not change anything yet.",
];

// What a run may do. It starts at "edit": slow work is switched on by you, per video.
const LEVELS: { value: RunLevel; label: string }[] = [
  { value: "look", label: "Look only" },
  { value: "edit", label: "Edit" },
  { value: "spend", label: "Edit and spend" },
];

type ChatRunner<Tag extends ChatCommand["_tag"]> = Runner<
  ChatMsg,
  Extract<ChatCommand, { readonly _tag: Tag }>
>;

// A conversation belongs to one video and survives a page reload.
const conversationKey = (name: string) => `sketchcast-chat-${name}`;
const levelKey = (name: string) => `sketchcast-level-${name}`;

const restore: ChatRunner<"Restore"> = ({ name }) => {
  const level = localStorage.getItem(levelKey(name));
  return Promise.resolve({
    _tag: "Restored",
    name,
    conversation: JSON.parse(
      sessionStorage.getItem(conversationKey(name)) ?? '{"messages":[]}',
    ) as Conversation,
    agentModel: localStorage.getItem("sketchcast-model") === "sonnet" ? "sonnet" : "opus",
    level: level === "look" || level === "spend" ? level : "edit",
  });
};

const runChat: ChatRunner<"Chat"> = async (
  { name, prompt, session, agentModel, level },
  signal,
  send,
) => {
  try {
    await api.chat(
      name,
      { prompt, session, model: agentModel, level },
      (event) => send({ _tag: "Streamed", event }),
      signal,
    );
    return { _tag: "Finished" };
  } catch (error) {
    return signal.aborted ? undefined : { _tag: "Failed", message: (error as Error).message };
  }
};

const done = () => Promise.resolve(undefined);

const { model: chat, send } = useProgram(Chat, {
  props: () => ({ name: props.name, context: props.context }),
  runners: {
    Restore: restore,
    Save: ({ name, conversation }) => {
      sessionStorage.setItem(conversationKey(name), JSON.stringify(conversation));
      return done();
    },
    RememberModel: ({ agentModel }) => {
      localStorage.setItem("sketchcast-model", agentModel);
      return done();
    },
    RememberLevel: ({ name, level }) => {
      localStorage.setItem(levelKey(name), level);
      return done();
    },
    Chat: runChat,
    Reload: ({ name }) =>
      api.load(name).then(
        (state): ChatMsg => ({ _tag: "Reloaded", state }),
        (): ChatMsg => ({ _tag: "FailedReload" }),
      ),
    UndoEdit: ({ name }) =>
      api.undoEdit(name).then(
        (state): ChatMsg => ({ _tag: "Undone", state }),
        (): ChatMsg => ({ _tag: "FailedUndo" }),
      ),
    Working: ({ busy }) => {
      emit("working", busy);
      return done();
    },
    Announce: ({ state }) => {
      emit("updated", state);
      return done();
    },
    AnnounceChange: () => {
      emit("changed");
      return done();
    },
  },
});
send({ _tag: "Opened" });
watch(
  () => props.name,
  () => send({ _tag: "Opened" }),
);
watch(
  () => props.seed?.id,
  () => {
    if (props.seed) send({ _tag: "Seeded", seed: props.seed });
  },
);

const status = computed(() => statusOf(chat.value.run));
const spent = computed(() => totalCost(chat.value.messages));
const lastRun = computed(() =>
  chat.value.messages.findLast((message) => message.role === "assistant"),
);
const type = (text: string) => send({ _tag: "TypedInput", text });
const pickModel = (value: string) =>
  send({ _tag: "PickedModel", agentModel: value === "sonnet" ? "sonnet" : "opus" });
const pickLevel = (level: RunLevel) => send({ _tag: "PickedLevel", level });
</script>

<template>
  <aside class="chat" aria-label="Ask Claude">
    <header>
      <USelect
        :model-value="chat.agentModel"
        :items="['opus', 'sonnet']"
        size="xs"
        class="w-24"
        aria-label="Model"
        @update:model-value="pickModel"
      />
      <USelect
        :model-value="chat.level"
        :items="LEVELS"
        size="xs"
        class="w-36"
        aria-label="What a run may do"
        title="Look only: reads and suggests. Edit: changes the script. Edit and spend: may also make the voice, render, and build a thumbnail or Short."
        @update:model-value="pickLevel"
      />
      <span
        v-if="spent"
        class="meta spent"
        title="What this chat would cost at API prices. Your subscription covers it."
        >${{ spent.toFixed(2) }}</span
      >
      <span class="grow" />
      <UButton
        size="xs"
        color="neutral"
        variant="ghost"
        :disabled="!chat.messages.length"
        @click="send({ _tag: 'ClickedNewChat' })"
        >New chat</UButton
      >
    </header>

    <div class="body">
      <div v-if="!chat.messages.length" class="empty">
        <p class="hand">Tell me what to change.</p>
        <p class="meta">
          It runs Claude Code on this machine, on your own subscription, and edits the script of "{{
            name
          }}".
        </p>
        <button
          v-for="suggestion in SUGGESTIONS"
          :key="suggestion"
          class="suggestion"
          @click="type(suggestion)"
        >
          {{ suggestion }}
        </button>
      </div>

      <UChatMessages v-else :status="status" should-auto-scroll compact :auto-scroll="false">
        <UChatMessage
          v-for="message in chat.messages"
          :id="message.id"
          :key="message.id"
          :role="message.role"
          :parts="[]"
          :side="message.role === 'user' ? 'right' : 'left'"
          :variant="message.role === 'user' ? 'soft' : 'naked'"
        >
          <template #content>
            <template v-for="(part, i) in message.parts" :key="i">
              <p v-if="part.type === 'text'" class="said">{{ part.text }}</p>
              <p v-else-if="part.type === 'tool'" class="did">{{ part.text }}</p>
              <p v-else class="noted">{{ part.text }}</p>
            </template>
            <p
              v-if="message.cost"
              class="meta cost"
              title="What this message would cost at API prices. Your subscription covers it."
            >
              ${{ message.cost.toFixed(2) }} at API prices
            </p>
          </template>
        </UChatMessage>
      </UChatMessages>
    </div>

    <footer>
      <UButton
        v-if="canUndo"
        size="xs"
        color="neutral"
        variant="outline"
        icon="i-lucide-undo-2"
        :disabled="(status !== 'ready' && status !== 'error') || busy"
        @click="send({ _tag: 'ClickedUndo' })"
        >{{ lastRun?.changed ? "Undo this run" : "Undo last change" }}</UButton
      >
      <UChatPrompt
        :model-value="chat.input"
        variant="subtle"
        placeholder="Change the video…"
        :disabled="busy"
        @update:model-value="type"
        @submit="send({ _tag: 'Submitted' })"
      >
        <UChatPromptSubmit :status="status" @stop="send({ _tag: 'ClickedStop' })" />
      </UChatPrompt>
    </footer>
  </aside>
</template>

<style scoped>
.chat {
  height: 100%;
  min-height: 0;
  display: grid;
  grid-template-rows: auto 1fr auto;
}
header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px 10px 16px;
  border-bottom: 1px solid var(--line);
}
.title {
  font-family: var(--hand);
  font-size: 22px;
  line-height: 1;
  margin-right: 6px;
}
.grow {
  flex: 1;
}
.body {
  overflow-y: auto;
  padding: 14px 16px;
}
.empty {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 2vh;
}
.hand {
  margin: 0;
  font-family: var(--hand);
  font-size: 30px;
  line-height: 1.1;
}
.empty .meta {
  margin: 0 0 10px;
  line-height: 1.5;
}
.suggestion {
  text-align: left;
  padding: 10px 12px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  cursor: pointer;
  line-height: 1.35;
}
.suggestion:hover {
  border-color: var(--accent);
}
.said {
  margin: 0 0 8px;
  white-space: pre-wrap;
  line-height: 1.5;
}
.did {
  margin: 0 0 6px;
  padding-left: 12px;
  border-left: 2px solid var(--line);
  font-family: var(--mono);
  font-size: 12px;
  color: var(--dim);
  overflow-wrap: anywhere;
}
.noted {
  margin: 6px 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--panel);
  font-size: 13px;
  color: #c6ccd6;
}
.cost {
  margin: 6px 0 0;
}
footer {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px 16px;
  border-top: 1px solid var(--line);
}
footer > :last-child {
  width: 100%;
}
</style>
