<script setup lang="ts">
// Ask for changes in plain words. The request goes to Claude Code on this
// machine, which edits the script of the open video and reports back.
import { ref, watch } from "vue";
import { api } from "./rpc/commands";
import type { ChatEvent, ChatModel, VideoState } from "./types";

const props = defineProps<{
  name: string;
  canUndo: boolean;
  busy: boolean;
  context?: string | undefined;
  seed?: { id: number; text: string; review?: boolean } | undefined;
}>();
const emit = defineEmits<{ updated: [state: VideoState]; changed: []; working: [busy: boolean] }>();

interface Part {
  type: "text" | "tool" | "note";
  text: string;
}
interface Message {
  id: string;
  role: "user" | "assistant";
  parts: Part[];
  cost?: number;
}
type Status = "ready" | "submitted" | "streaming" | "error";

const SUGGESTIONS = [
  "Make the first part shorter and punchier.",
  "Add a scene that explains what happens with forms.",
  "Rewrite the last part in simpler words.",
  "Which scenes are too long? Suggest cuts, but do not change anything yet.",
];

// A conversation belongs to one video and survives a page reload.
const key = () => `sketchcast-chat-${props.name}`;
const saved = () =>
  JSON.parse(sessionStorage.getItem(key()) ?? '{"messages":[]}') as {
    messages: Message[];
    session?: string;
  };

const messages = ref<Message[]>(saved().messages);
const input = ref("");
const status = ref<Status>("ready");
const model = ref<ChatModel>(
  localStorage.getItem("sketchcast-model") === "sonnet" ? "sonnet" : "opus",
);
let session = saved().session;
let abort: AbortController | undefined;

const persist = () =>
  sessionStorage.setItem(key(), JSON.stringify({ messages: messages.value, session }));
watch(model, (value) => localStorage.setItem("sketchcast-model", value));
watch(
  () => props.name,
  () => {
    messages.value = saved().messages;
    session = saved().session;
  },
);

async function send(review = false) {
  const prompt = input.value.trim();
  if (!prompt || status.value === "submitted" || status.value === "streaming") return;
  input.value = "";
  messages.value.push({
    id: crypto.randomUUID(),
    role: "user",
    parts: [{ type: "text", text: prompt }],
  });
  // Pushed first and read back, so later changes go through Vue's reactive copy.
  messages.value.push({ id: crypto.randomUUID(), role: "assistant", parts: [] });
  const answer = messages.value.at(-1)!;
  status.value = "submitted";
  emit("working", true);
  abort = new AbortController();

  const on = (event: ChatEvent) => {
    if (event.type === "start") {
      session = event.session;
    } else if (event.type === "text" || event.type === "tool") {
      status.value = "streaming";
      answer.parts.push({ type: event.type, text: event.text });
    } else if (event.type === "done") {
      answer.cost = event.cost;
      if (event.failed)
        answer.parts.push({ type: "note", text: "The agent stopped with an error." });
    } else if (event.type === "error") {
      answer.parts.push({ type: "note", text: event.text });
    } else if (event.type === "end") {
      emit("updated", event.state);
      if (event.reverted) {
        answer.parts.push({
          type: "note",
          text: `The change left a script that could not be read, so it was put back. ${event.reverted}`,
        });
      } else if (event.changed) {
        answer.parts.push({
          type: "note",
          text: "The script changed. New sentences get an AI voice now; then press Render preview.",
        });
        emit("changed");
      }
    }
  };

  try {
    // The agent is told which scene is open, so "this scene" means something.
    await api.chat(
      props.name,
      {
        prompt: props.context ? `${prompt}\n\n(${props.context})` : prompt,
        session,
        model: model.value,
        review,
      },
      on,
      abort.signal,
    );
    status.value = "ready";
  } catch (error) {
    const stopped = (error as Error).name === "AbortError";
    answer.parts.push({
      type: "note",
      text: stopped
        ? "Stopped. Anything the agent already changed is kept; use Undo to put it back."
        : (error as Error).message,
    });
    status.value = stopped ? "ready" : "error";
    // The server finishes on its own after a stop. Ask it where things stand.
    if (stopped) emit("updated", await api.load(props.name));
  } finally {
    if (!answer.parts.length) answer.parts.push({ type: "note", text: "No answer." });
    emit("working", false);
    persist();
  }
}

// A request that starts outside the panel, like the idea for a new video, is sent as if you had typed it.
watch(
  () => props.seed?.id,
  () => {
    if (!props.seed) return;
    input.value = props.seed.text;
    void send(props.seed.review);
  },
);

async function undo() {
  emit("updated", await api.undoEdit(props.name));
  messages.value.push({
    id: crypto.randomUUID(),
    role: "assistant",
    parts: [{ type: "note", text: "Put the script back to how it was before the last change." }],
  });
  persist();
}

function reset() {
  abort?.abort();
  messages.value = [];
  session = undefined;
  persist();
}
</script>

<template>
  <aside class="chat" aria-label="Ask Claude">
    <header>
      <span class="title">Ask Claude</span>
      <USelect
        v-model="model"
        :items="['opus', 'sonnet']"
        size="xs"
        class="w-24"
        aria-label="Model"
      />
      <span class="grow" />
      <UButton size="xs" color="neutral" variant="ghost" :disabled="!messages.length" @click="reset"
        >New chat</UButton
      >
    </header>

    <div class="body">
      <div v-if="!messages.length" class="empty">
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
          @click="input = suggestion"
        >
          {{ suggestion }}
        </button>
      </div>

      <UChatMessages v-else :status="status" should-auto-scroll compact :auto-scroll="false">
        <UChatMessage
          v-for="message in messages"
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
        @click="undo"
        >Undo last change</UButton
      >
      <UChatPrompt
        v-model="input"
        variant="subtle"
        placeholder="Change the video…"
        :disabled="busy"
        @submit="send()"
      >
        <UChatPromptSubmit :status="status" @stop="abort?.abort()" />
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
