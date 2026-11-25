<script setup lang="ts">
// The script as a list: parts, and the scenes inside them. Select a scene to
// edit it, or add, move, copy and delete scenes here.
import { ref } from "vue";
import type { LineState, SceneData, VideoState } from "./types";
import SceneCard from "./SceneCard.vue";
import { KINDS, labelOf, sentencesOf } from "./scenes";

interface PartView {
  index: number;
  name: string;
  first: number;
  scenes: SceneData[];
  lines: LineState[];
  recorded: number;
}

const props = defineProps<{
  state: VideoState;
  parts: PartView[];
  selected?: number;
  busy: boolean;
  playingPart: number;
}>();
const emit = defineEmits<{
  select: [scene: number];
  add: [part: number, at: number, kind: number];
  remove: [scene: number];
  move: [scene: number, by: number];
  copy: [scene: number];
  addPart: [];
  renamePart: [part: number, name: string];
  removePart: [part: number];
  record: [part: number];
  listen: [part: number];
}>();

const adding = ref(-1);
const total = () => props.parts.reduce((sum, part) => sum + part.scenes.length, 0);
const sourceOf = (scene: number) =>
  props.state.lines.filter((line) => line.scene === scene).map((line) => line.source);

function add(part: PartView, kind: number) {
  emit("add", part.index, part.scenes.length, kind);
  adding.value = -1;
}
</script>

<template>
  <nav class="outline" aria-label="Script">
    <section v-for="part in parts" :key="part.index" class="part">
      <header>
        <span
          class="num"
          :class="{
            done: part.lines.length > 0 && part.recorded === part.lines.length,
            some: part.recorded > 0,
          }"
          >{{ part.index + 1 }}</span
        >
        <input
          class="name"
          :value="part.name"
          :aria-label="`Name of part ${part.index + 1}`"
          @change="emit('renamePart', part.index, ($event.target as HTMLInputElement).value)"
        />
        <button class="btn ghost small" :disabled="busy" @click="emit('listen', part.index)">
          {{ playingPart === part.index ? "Stop" : "Listen" }}
        </button>
        <button class="btn accent small" :disabled="busy" @click="emit('record', part.index)">
          Record
        </button>
      </header>

      <div
        v-for="(scene, i) in part.scenes"
        :key="part.first + i"
        class="scene"
        :class="{ on: selected === part.first + i }"
        role="button"
        tabindex="0"
        :aria-pressed="selected === part.first + i"
        @click="emit('select', part.first + i)"
        @keydown.enter="emit('select', part.first + i)"
      >
        <div class="thumb"><SceneCard :name="state.name" :scene="scene" /></div>
        <div class="text">
          <span class="meta">{{ part.first + i + 1 }} · {{ labelOf(scene.type) }}</span>
          <p v-for="(say, s) in sentencesOf(scene)" :key="s">
            <i
              class="src"
              :class="sourceOf(part.first + i)[s] ?? 'none'"
              :title="
                sourceOf(part.first + i)[s] === 'recorded'
                  ? 'your voice'
                  : sourceOf(part.first + i)[s] === 'ai'
                    ? 'AI draft'
                    : 'no voice yet'
              "
            />{{ say }}
          </p>
        </div>
        <div v-if="selected === part.first + i" class="tools" @click.stop>
          <button
            class="btn ghost small"
            aria-label="Move scene up"
            :disabled="part.first + i === 0"
            @click="emit('move', part.first + i, -1)"
          >
            ↑
          </button>
          <button
            class="btn ghost small"
            aria-label="Move scene down"
            :disabled="part.first + i === total() - 1"
            @click="emit('move', part.first + i, 1)"
          >
            ↓
          </button>
          <button class="btn ghost small" @click="emit('copy', part.first + i)">Copy</button>
          <button
            class="btn ghost small"
            :disabled="total() === 1"
            @click="emit('remove', part.first + i)"
          >
            Delete
          </button>
        </div>
      </div>

      <div v-if="adding === part.index" class="kinds">
        <button v-for="(kind, k) in KINDS" :key="kind.label" class="kind" @click="add(part, k)">
          <strong>{{ kind.label }}</strong><span class="meta">{{ kind.hint }}</span>
        </button>
      </div>
      <footer>
        <button class="btn ghost small" @click="adding = adding === part.index ? -1 : part.index">
          {{ adding === part.index ? "Cancel" : "+ Scene" }}
        </button>
        <button
          v-if="!part.scenes.length && parts.length > 1"
          class="btn ghost small"
          @click="emit('removePart', part.index)"
        >
          Delete part
        </button>
      </footer>
    </section>
    <button class="btn ghost" @click="emit('addPart')">+ Part</button>
  </nav>
</template>

<style scoped>
.outline {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.part {
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--panel);
}
header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.num {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--line);
  font-family: var(--mono);
  font-size: 12px;
}
.num.some {
  background: var(--warn);
  color: #201a05;
}
.num.done {
  background: var(--good);
  color: #06200c;
}
.name {
  flex: 1;
  min-width: 0;
  padding: 3px 6px;
  border: 1.5px solid transparent;
  border-radius: 7px;
  background: transparent;
  font-weight: 900;
  font-size: 16px;
}
.name:hover {
  border-color: var(--line);
}
.name:focus {
  outline: none;
  border-color: var(--accent);
}
.small {
  padding: 4px 9px;
  font-size: 13px;
}
.scene {
  display: grid;
  grid-template-columns: 104px 1fr;
  gap: 10px;
  padding: 6px;
  border: 1.5px solid transparent;
  border-radius: 10px;
  cursor: pointer;
}
.scene:hover {
  background: rgba(255, 255, 255, 0.03);
}
.scene.on {
  border-color: var(--accent);
  background: rgba(255, 107, 237, 0.06);
}
.thumb {
  aspect-ratio: 16 / 9;
  border-radius: 6px;
  border: 1px solid var(--line);
  overflow: hidden;
}
.text {
  min-width: 0;
}
.text p {
  margin: 2px 0 0;
  font-size: 13.5px;
  line-height: 1.35;
  color: #d6dae1;
}
.src {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 6px;
  border-radius: 2px;
  background: var(--line);
  vertical-align: 1px;
}
.src.recorded {
  background: var(--good);
}
.src.ai {
  background: var(--accent);
}
.tools {
  grid-column: 1 / -1;
  display: flex;
  gap: 4px;
}
.kinds {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  margin: 8px 0 4px;
}
.kind {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1.5px solid var(--line);
  border-radius: 9px;
  background: var(--ground);
  text-align: left;
  cursor: pointer;
}
.kind:hover {
  border-color: var(--accent);
}
footer {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}
</style>
