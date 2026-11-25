<script setup lang="ts">
// Edit a blocks scene by hand: the pieces on screen, and what happens to them
// in each sentence. Every choice is a control, so nobody has to write JSON.
// The kinds of block and move come from the catalogue the agent reads too.
import { computed } from "vue";
import { BLOCKS, MOVES } from "@sketchcast/core/catalog";
import type { SceneData } from "./types";
import { LIMITS, wordsIn } from "./scenes";

const props = defineProps<{ scene: SceneData; shots: ReadonlyArray<string> }>();
const emit = defineEmits<{ change: [] }>();
const changed = () => emit("change");

type AnyBlock = Record<string, any>;
type AnyMove = { on: string; do: string; to?: string; lines?: number[] };
const LANGS = ["ts", "js", "vue", "vue-html", "html", "css", "json", "bash"];
const blocks = computed(() => props.scene.blocks as AnyBlock[]);
const steps = computed(
  () => props.scene.steps as unknown as { say: string; moves?: AnyMove[] | undefined }[],
);
const blockOf = (id: string) => blocks.value.find((block) => block.id === id);

// What a kind of block can do, beyond the moves every block understands.
const EXTRA: Record<string, string[]> = {
  code: ["highlight", "morph"],
  tree: ["highlight"],
  list: ["reveal"],
  terminal: ["reveal"],
  chart: ["reveal"],
};
const movesFor = (id: string) =>
  MOVES.filter(
    (move) =>
      !["highlight", "morph", "reveal"].includes(move.name) ||
      EXTRA[blockOf(id)?.block]?.includes(move.name),
  );
/** The rows a highlight can pick from: lines of code or of a file tree. */
const rowsOf = (id: string): string[] => {
  const block = blockOf(id);
  return block?.block === "code" ? String(block.code).split("\n") : (block?.lines ?? []);
};

function addBlock(kind: string) {
  const example = structuredClone(BLOCKS.find((entry) => entry.name === kind)!.example) as AnyBlock;
  let n = 1;
  let id = kind;
  while (blockOf(id)) id = `${kind}${++n}`;
  example.id = id;
  if (example.block === "image") example.image = props.shots[0] ? `shots/${props.shots[0]}` : "";
  blocks.value.push(example);
  changed();
}
function removeBlock(block: AnyBlock) {
  blocks.value.splice(blocks.value.indexOf(block), 1);
  for (const step of steps.value) {
    step.moves = step.moves?.filter((move) => move.on !== block.id);
    if (!step.moves?.length) delete step.moves;
  }
  changed();
}
function moveBlock(block: AnyBlock, by: number) {
  const at = blocks.value.indexOf(block);
  blocks.value.splice(at, 1);
  blocks.value.splice(at + by, 0, block);
  changed();
}
/** Renames a block everywhere a move points at it. */
function rename(block: AnyBlock, to: string) {
  const id = to.trim().replace(/[^\w-]/g, "");
  if (!id || id === block.id || blockOf(id)) return;
  for (const step of steps.value)
    for (const move of step.moves ?? []) if (move.on === block.id) move.on = id;
  block.id = id;
  changed();
}
const rows = (event: Event) => (event.target as HTMLTextAreaElement).value.split("\n");

function addMove(step: { moves?: AnyMove[] | undefined }) {
  (step.moves ??= []).push({ on: blocks.value[0]!.id, do: "enter" });
  changed();
}
function removeMove(step: { moves?: AnyMove[] | undefined }, move: AnyMove) {
  step.moves!.splice(step.moves!.indexOf(move), 1);
  if (!step.moves!.length) delete step.moves;
  changed();
}
/** Keeps a move valid when its block or its kind changes. */
function tidy(move: AnyMove) {
  if (!movesFor(move.on).some((entry) => entry.name === move.do)) move.do = "enter";
  if (move.do === "morph") move.to ??= String(blockOf(move.on)?.code ?? "");
  else delete move.to;
  if (move.do === "highlight") move.lines ??= [1];
  else delete move.lines;
  changed();
}
function toggleLine(move: AnyMove, line: number) {
  const lines = new Set(move.lines ?? []);
  if (lines.has(line)) lines.delete(line);
  else lines.add(line);
  move.lines = [...lines].sort((a, b) => a - b);
  changed();
}
</script>

<template>
  <div class="blocks">
    <div class="field">
      <span>Layout</span>
      <div class="chips">
        <button
          type="button"
          class="chip"
          :class="{ on: scene.layout !== 'split' }"
          @click="
            scene.layout = undefined;
            changed();
          "
        >
          one column
        </button>
        <button
          type="button"
          class="chip"
          :class="{ on: scene.layout === 'split' }"
          @click="
            scene.layout = 'split';
            changed();
          "
        >
          side by side
        </button>
      </div>
    </div>

    <div class="field">
      <span
        >On screen
        <em :class="{ over: blocks.length > LIMITS.blocks }"
          >{{ blocks.length }} / {{ LIMITS.blocks }} blocks</em
        ></span
      >
      <div v-for="(block, b) in blocks" :key="block.id" class="card">
        <div class="bar">
          <b>{{ block.block }}</b>
          <input
            class="id mono"
            :value="block.id"
            aria-label="Block name"
            @change="rename(block, ($event.target as HTMLInputElement).value)"
          />
          <select
            v-if="scene.layout === 'split'"
            :value="block.side ?? ''"
            aria-label="Side"
            @change="
              block.side = ($event.target as HTMLSelectElement).value || undefined;
              changed();
            "
          >
            <option value="">auto</option>
            <option value="left">left</option>
            <option value="right">right</option>
          </select>
          <span class="grow" />
          <button
            type="button"
            class="icon"
            :disabled="b === 0"
            aria-label="Move block up"
            @click="moveBlock(block, -1)"
          >
            ↑
          </button>
          <button
            type="button"
            class="icon"
            :disabled="b === blocks.length - 1"
            aria-label="Move block down"
            @click="moveBlock(block, 1)"
          >
            ↓
          </button>
          <button
            type="button"
            class="icon"
            :disabled="blocks.length === 1"
            aria-label="Remove block"
            @click="removeBlock(block)"
          >
            ✕
          </button>
        </div>

        <template v-if="block.block === 'code'">
          <textarea
            v-model="block.code"
            :data-field="`block:${block.id}:code`"
            class="mono code"
            spellcheck="false"
            :rows="Math.max(2, String(block.code).split('\n').length)"
            @input="changed"
          />
          <select v-model="block.lang" aria-label="Language" @change="changed">
            <option v-for="lang in LANGS" :key="lang">{{ lang }}</option>
          </select>
        </template>
        <template v-else-if="block.block === 'text'">
          <input v-model="block.text" :data-field="`block:${block.id}:text`" @input="changed" />
          <div class="chips">
            <button
              v-for="style in ['loud', 'hand', 'mono']"
              :key="style"
              type="button"
              class="chip"
              :class="{ on: (block.style ?? 'loud') === style }"
              @click="
                block.style = style;
                changed();
              "
            >
              {{ style }}
            </button>
          </div>
        </template>
        <template v-else-if="block.block === 'verdict'">
          <div class="chips">
            <button
              type="button"
              class="chip good"
              :class="{ on: block.ok }"
              @click="
                block.ok = true;
                changed();
              "
            >
              ✓ good
            </button>
            <button
              type="button"
              class="chip bad"
              :class="{ on: !block.ok }"
              @click="
                block.ok = false;
                changed();
              "
            >
              ✕ bad
            </button>
          </div>
          <input v-model="block.text" :data-field="`block:${block.id}:text`" @input="changed" />
        </template>
        <template v-else-if="block.block === 'list'">
          <textarea
            class="mono"
            :data-field="`block:${block.id}:items`"
            :value="block.items.join('\n')"
            :rows="Math.max(2, block.items.length)"
            spellcheck="false"
            @input="
              block.items = rows($event);
              changed();
            "
          />
          <small>One item per line, at most {{ LIMITS.listItems }}.</small>
        </template>
        <template v-else-if="block.block === 'terminal'">
          <textarea
            class="mono code"
            :data-field="`block:${block.id}:lines`"
            :value="block.lines.join('\n')"
            :rows="Math.max(2, block.lines.length)"
            spellcheck="false"
            @input="
              block.lines = rows($event);
              changed();
            "
          />
          <small
            >Start a line with <code>$ </code> and it is typed like a command. Other lines are
            output.</small
          >
        </template>
        <template v-else-if="block.block === 'tree'">
          <textarea
            class="mono code"
            :data-field="`block:${block.id}:lines`"
            :value="block.lines.join('\n')"
            :rows="Math.max(2, block.lines.length)"
            spellcheck="false"
            @input="
              block.lines = rows($event);
              changed();
            "
          />
          <small>Two spaces per level. A name that ends in <code>/</code> is a folder.</small>
        </template>
        <template v-else-if="block.block === 'chart'">
          <div v-for="(bar, n) in block.bars" :key="n" class="pair">
            <input
              v-model="bar.label"
              :data-field="n === 0 ? `block:${block.id}:bars` : undefined"
              aria-label="Bar label"
              @input="changed"
            />
            <input
              v-model.number="bar.value"
              type="number"
              min="0"
              step="any"
              aria-label="Bar value"
              @input="changed"
            />
            <button
              type="button"
              class="icon"
              :disabled="block.bars.length <= 2"
              aria-label="Remove bar"
              @click="
                block.bars.splice(n, 1);
                changed();
              "
            >
              ✕
            </button>
          </div>
          <div class="pair">
            <button
              type="button"
              class="chip"
              :disabled="block.bars.length >= LIMITS.bars"
              @click="
                block.bars.push({ label: 'next', value: 1 });
                changed();
              "
            >
              + bar
            </button>
            <input
              :value="block.unit ?? ''"
              placeholder="unit, like ' ms'"
              aria-label="Unit"
              @input="
                block.unit = ($event.target as HTMLInputElement).value || undefined;
                changed();
              "
            />
            <select
              :value="block.best ?? ''"
              aria-label="Which bar wins"
              @change="
                block.best = ($event.target as HTMLSelectElement).value || undefined;
                changed();
              "
            >
              <option value="">no winner</option>
              <option value="low">lowest wins</option>
              <option value="high">highest wins</option>
            </select>
          </div>
        </template>
        <template v-else-if="block.block === 'image'">
          <select v-model="block.image" aria-label="Image" @change="changed">
            <option v-if="!block.image" value="">choose…</option>
            <option v-for="shot in shots" :key="shot" :value="`shots/${shot}`">{{ shot }}</option>
          </select>
          <label class="check"
            ><input
              type="checkbox"
              :checked="!!block.logo"
              @change="
                block.logo = ($event.target as HTMLInputElement).checked || undefined;
                changed();
              "
            />
            small, as a logo</label
          >
        </template>
      </div>
      <div class="chips">
        <button
          v-for="entry in BLOCKS"
          :key="entry.name"
          type="button"
          class="chip"
          :title="entry.use"
          :disabled="blocks.length >= LIMITS.blocks"
          @click="addBlock(entry.name)"
        >
          + {{ entry.name }}
        </button>
      </div>
    </div>

    <div class="field">
      <span
        >Steps
        <em :class="{ over: steps.length > LIMITS.blockSteps }"
          >{{ steps.length }} / {{ LIMITS.blockSteps }}, one sentence each</em
        ></span
      >
      <div v-for="(step, s) in steps" :key="s" class="card">
        <span class="meta"
          >Step {{ s + 1 }} says
          <em :class="{ over: wordsIn(step.say) > LIMITS.sayWords }"
            >{{ wordsIn(step.say) }} / {{ LIMITS.sayWords }}</em
          ></span
        >
        <textarea v-model="step.say" rows="2" @input="changed" />
        <span class="meta">and this happens</span>
        <div v-for="(move, m) in step.moves ?? []" :key="m" class="move">
          <div class="pair">
            <select v-model="move.on" aria-label="Block" @change="tidy(move)">
              <option v-for="block in blocks" :key="block.id" :value="block.id">
                {{ block.id }}
              </option>
            </select>
            <select v-model="move.do" aria-label="What it does" @change="tidy(move)">
              <option
                v-for="entry in movesFor(move.on)"
                :key="entry.name"
                :value="entry.name"
                :title="entry.use"
              >
                {{ entry.name }}
              </option>
            </select>
            <button
              type="button"
              class="icon"
              aria-label="Remove move"
              @click="removeMove(step, move)"
            >
              ✕
            </button>
          </div>
          <div v-if="move.do === 'highlight'" class="chips">
            <button
              v-for="(row, n) in rowsOf(move.on)"
              :key="n"
              type="button"
              class="chip mono"
              :class="{ on: move.lines?.includes(n + 1) }"
              :title="row"
              :aria-label="`Line ${n + 1}`"
              @click="toggleLine(move, n + 1)"
            >
              {{ n + 1 }}
            </button>
          </div>
          <textarea
            v-if="move.do === 'morph'"
            v-model="move.to"
            class="mono code"
            spellcheck="false"
            :rows="Math.max(2, String(move.to ?? '').split('\n').length)"
            aria-label="The code it changes into"
            @input="changed"
          />
          <small>{{ MOVES.find((entry) => entry.name === move.do)?.use }}</small>
        </div>
        <div class="pair">
          <button type="button" class="chip" @click="addMove(step)">+ move</button>
          <span class="grow" />
          <button
            v-if="steps.length > 1"
            type="button"
            class="chip"
            @click="
              steps.splice(s, 1);
              changed();
            "
          >
            Remove step
          </button>
        </div>
      </div>
      <button
        type="button"
        class="chip start"
        :disabled="steps.length >= LIMITS.blockSteps"
        @click="
          steps.push({ say: 'Say what happens now.' });
          changed();
        "
      >
        + step
      </button>
    </div>
  </div>
</template>

<style scoped>
.blocks,
.field {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}
.blocks {
  gap: 14px;
}
.field > span {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  align-items: baseline;
  font-size: 13px;
  font-weight: 700;
}
em {
  font-family: var(--mono);
  font-size: 11px;
  font-style: normal;
  font-weight: 400;
  color: var(--dim);
}
em.over {
  color: var(--rec);
}
small {
  font-size: 12px;
  color: var(--dim);
}
code {
  font-family: var(--mono);
  font-size: 11px;
  color: #c6ccd6;
}
input,
textarea,
select {
  width: 100%;
  min-width: 0;
  padding: 7px 9px;
  border: 1.5px solid var(--line);
  border-radius: 9px;
  background: var(--ground);
  line-height: 1.4;
}
textarea {
  field-sizing: content;
  resize: vertical;
}
input:focus,
textarea:focus,
select:focus {
  outline: none;
  border-color: var(--accent);
}
.mono {
  font-family: var(--mono);
  font-size: 13px;
}
.code {
  white-space: pre;
  overflow-x: auto;
  tab-size: 2;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.bar {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bar b {
  font-family: var(--mono);
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--accent);
}
.bar select {
  width: auto;
  padding: 3px 6px;
}
.id {
  width: 90px;
  flex: none;
  padding: 3px 8px;
}
.grow {
  flex: 1;
}
.icon {
  padding: 2px 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dim);
  cursor: pointer;
}
.icon:hover:not(:disabled) {
  background: var(--line);
  color: var(--ink);
}
.icon:disabled,
.chip:disabled {
  opacity: 0.35;
  cursor: default;
}
.pair {
  display: flex;
  gap: 6px;
  align-items: center;
}
.pair > input[type="number"] {
  flex: 0 0 90px;
}
.move {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 0;
  border-top: 1px dashed var(--line);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.chip {
  flex: none;
  padding: 4px 9px;
  border: 1.5px solid var(--line);
  border-radius: 8px;
  background: transparent;
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}
.chip.mono {
  min-width: 30px;
  font-size: 12px;
}
.chip.start {
  align-self: flex-start;
}
.chip:hover:not(:disabled) {
  border-color: var(--dim);
}
.chip.on {
  border-color: var(--accent);
  background: rgba(255, 107, 237, 0.14);
  color: var(--accent);
}
.chip.good.on {
  border-color: var(--good);
  background: rgba(87, 194, 106, 0.14);
  color: var(--good);
}
.chip.bad.on {
  border-color: var(--rec);
  background: rgba(255, 77, 94, 0.14);
  color: var(--rec);
}
.check {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}
.check input {
  width: auto;
}
.meta {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--dim);
}
</style>
