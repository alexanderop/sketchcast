<script setup lang="ts">
// Edit one scene by hand. Every field of the script is here, with its limit
// counted while you type. A screenshot's zoom is drawn on the image itself.
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import type { Picked, SceneData } from "./types";
import BlocksForm from "./BlocksForm.vue";
import Camera from "./Camera.vue";
import { LIMITS, labelOf, nodesOf, wordsIn } from "./scenes";

const props = defineProps<{
  name: string;
  scene: SceneData;
  index: number;
  shots: ReadonlyArray<string>;
  clips: ReadonlyArray<string>;
  problems: ReadonlyArray<string>;
  picked?: Picked | undefined;
}>();
const emit = defineEmits<{ change: []; upload: [file: File] }>();

const LANGS = ["ts", "js", "vue", "vue-html", "html", "css", "json", "bash"];
const changed = () => emit("change");

// A click on the picture brings its field here into view and puts the cursor in it.
const form = useTemplateRef<HTMLFormElement>("form");
watch(
  () => props.picked,
  async (picked) => {
    if (!picked?.edit) return;
    await nextTick();
    const control = form.value?.querySelector<HTMLElement>(`[data-field="${picked.edit}"]`);
    if (!control) return;
    control.scrollIntoView({ block: "center", behavior: "smooth" });
    // While you type on the picture itself, the cursor stays there.
    if (picked.quiet) return;
    control.focus({ preventScroll: true });
    // For code, select the line that was clicked.
    if (picked.edit === "code" && picked.line && control instanceof HTMLTextAreaElement) {
      const lines = control.value.split("\n");
      const start = lines.slice(0, picked.line - 1).reduce((sum, line) => sum + line.length + 1, 0);
      control.setSelectionRange(start, start + (lines[picked.line - 1]?.length ?? 0));
    }
  },
  { immediate: true },
);

const codeLines = computed(() => String(props.scene.code ?? "").split("\n"));
const widest = computed(() => Math.max(...codeLines.value.map((line) => line.length)));

function toggleFocus(line: number) {
  const focus = new Set<number>(props.scene.focus ?? []);
  if (focus.has(line)) focus.delete(line);
  else focus.add(line);
  props.scene.focus = focus.size ? [...focus].sort((a, b) => a - b) : undefined;
  changed();
}

function setVerdict(value: "none" | "ok" | "no") {
  props.scene.verdict =
    value === "none"
      ? undefined
      : { ok: value === "ok", text: props.scene.verdict?.text ?? "say it in four words" };
  changed();
}

const imageUrl = computed(() =>
  props.scene.image
    ? `/media/${props.name}/shot/${String(props.scene.image).replace(/^shots\//, "")}`
    : "",
);
const drag = ref<{ x: number; y: number }>();
const share = (event: PointerEvent) => {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  return {
    x: clamp((event.clientX - box.left) / box.width),
    y: clamp((event.clientY - box.top) / box.height),
  };
};
const round = (value: number) => Math.round(value * 1000) / 1000;

function startRegion(event: PointerEvent) {
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag.value = share(event);
}
function moveRegion(event: PointerEvent) {
  if (!drag.value) return;
  const now = share(event);
  const w = Math.abs(now.x - drag.value.x);
  const h = Math.abs(now.y - drag.value.y);
  // A tiny rectangle is a click, not a region.
  if (w > 0.03 && h > 0.03) {
    props.scene.focus = {
      x: round(Math.min(now.x, drag.value.x)),
      y: round(Math.min(now.y, drag.value.y)),
      w: round(w),
      h: round(h),
    };
  }
}
function endRegion() {
  if (drag.value) changed();
  drag.value = undefined;
}
function pickFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file) emit("upload", file);
}

// Filming yourself: the footage becomes this scene and keeps its sound
const filming = ref(false);
function filmed(file: File) {
  filming.value = false;
  props.scene.sound = true;
  props.scene.from = undefined;
  emit("upload", file);
}

// Recording: the frame under the slider is the first frame of the scene
const trimmer = useTemplateRef<HTMLVideoElement>("trimmer");
const clipLength = ref(0);
function showFrame() {
  if (trimmer.value) trimmer.value.currentTime = Number(props.scene.from ?? 0);
}
function trim(seconds: number) {
  props.scene.from = seconds || undefined;
  showFrame();
  changed();
}
watch(
  () => [props.index, props.scene.video],
  () => nextTick(showFrame),
);

type Node = {
  id: string;
  text: string;
  sub?: string | undefined;
  box?: boolean | undefined;
  accent?: boolean | undefined;
};
const rowNodes = (row: any): Node[] => (Array.isArray(row) ? row : row.nodes);
const nodes = computed(() => nodesOf(props.scene));
const lineIds = computed(() =>
  (props.scene.lines ?? []).map((line: any) => `${line.from}-${line.to}`),
);

function addNode(row: any) {
  let n = nodes.value.length + 1;
  while (nodes.value.some((node) => node.id === `n${n}`)) n++;
  rowNodes(row).push({ id: `n${n}`, text: "New" });
  // A new node has to be drawn by some step, or the check rejects the diagram.
  props.scene.steps!.at(-1)!.show.push(`n${n}`);
  changed();
}
function removeNode(row: any, node: Node) {
  rowNodes(row).splice(rowNodes(row).indexOf(node), 1);
  props.scene.lines = (props.scene.lines ?? []).filter(
    (line: any) => line.from !== node.id && line.to !== node.id,
  );
  const gone = (id: string) =>
    id === node.id || id.startsWith(`${node.id}-`) || id.endsWith(`-${node.id}`);
  for (const step of props.scene.steps!) step.show = step.show.filter((id) => !gone(id));
  props.scene.rows = props.scene.rows.filter((r: any) => rowNodes(r).length);
  changed();
}
/** Renames a node everywhere it is used: in lines and in the steps that draw it. */
function renameNode(node: Node, to: string) {
  const id = to.trim().replace(/[^\w]/g, "");
  if (!id || id === node.id || nodes.value.some((other) => other.id === id)) return;
  const swap = (value: string) =>
    value
      .split("-")
      .map((part) => (part === node.id ? id : part))
      .join("-");
  for (const line of props.scene.lines ?? []) {
    if (line.from === node.id) line.from = id;
    if (line.to === node.id) line.to = id;
  }
  for (const step of props.scene.steps!) step.show = step.show.map(swap);
  node.id = id;
  changed();
}
function addRow() {
  props.scene.rows.push([]);
  addNode(props.scene.rows.at(-1));
}
function addLine() {
  const [a, b] = nodes.value;
  if (!a || !b) return;
  (props.scene.lines ??= []).push({ from: a.id, to: b.id });
  props.scene.steps!.at(-1)!.show.push(`${a.id}-${b.id}`);
  changed();
}
function changeLine(line: any, end: "from" | "to", to: string) {
  const before = `${line.from}-${line.to}`;
  line[end] = to;
  for (const step of props.scene.steps!)
    step.show = step.show.map((id) => (id === before ? `${line.from}-${line.to}` : id));
  changed();
}
function removeLine(line: any) {
  const id = `${line.from}-${line.to}`;
  props.scene.lines.splice(props.scene.lines.indexOf(line), 1);
  for (const step of props.scene.steps!) step.show = step.show.filter((shown) => shown !== id);
  changed();
}
/** Each node and line is drawn by exactly one step, so picking a step moves it there. */
function drawIn(step: number, id: string) {
  props.scene.steps!.forEach((other, i) => {
    other.show = other.show.filter((shown) => shown !== id);
    if (i === step) other.show.push(id);
  });
  changed();
}
function addStep() {
  props.scene.steps!.push({ show: [], say: "Say what appears now." });
  changed();
}
function removeStep(step: number) {
  const [removed] = props.scene.steps!.splice(step, 1);
  // What it drew moves to the step before it, so nothing is left undrawn.
  props.scene.steps![Math.max(0, step - 1)]!.show.push(...removed!.show);
  changed();
}
</script>

<template>
  <form ref="form" class="form" @submit.prevent>
    <p class="meta head">Scene {{ index + 1 }} · {{ labelOf(scene.type) }}</p>
    <p v-for="problem in problems" :key="problem" class="problem">
      {{ problem.replace(/^Scene \d+ \([a-z]+\): /, "") }}
    </p>

    <!-- keyword and statement -->
    <label v-if="scene.type === 'keyword'">
      <span
        >Keyword
        <em :class="{ over: scene.text.length > LIMITS.keywordChars }"
          >{{ scene.text.length }} / {{ LIMITS.keywordChars }}</em
        ></span
      >
      <input v-model="scene.text" data-field="text" class="mono" @input="changed" />
    </label>
    <label v-if="scene.type === 'statement'">
      <span
        >Claim
        <em :class="{ over: wordsIn(scene.text) > LIMITS.statementWords }"
          >{{ wordsIn(scene.text) }} / {{ LIMITS.statementWords }} words</em
        ></span
      >
      <textarea v-model="scene.text" data-field="text" rows="2" @input="changed" />
      <small>A full stop starts a new line on screen.</small>
    </label>

    <label v-if="scene.type === 'keyword' || scene.type === 'statement'">
      <span
        >Small line above
        <em :class="{ over: (scene.kicker ?? '').length > LIMITS.kickerChars }"
          >{{ (scene.kicker ?? "").length }} / {{ LIMITS.kickerChars }}, optional, like "Tip 3"</em
        ></span
      >
      <input
        data-field="kicker"
        :value="scene.kicker ?? ''"
        @input="
          scene.kicker = ($event.target as HTMLInputElement).value || undefined;
          changed();
        "
      />
    </label>

    <!-- code -->
    <template v-if="scene.type === 'code'">
      <label>
        <span
          >Code
          <em :class="{ over: codeLines.length > LIMITS.codeLines }"
            >{{ codeLines.length }} / {{ LIMITS.codeLines }} lines</em
          >
          <em :class="{ over: widest > LIMITS.codeColumns }"
            >widest {{ widest }} / {{ LIMITS.codeColumns }}</em
          >
        </span>
        <textarea
          v-model="scene.code"
          data-field="code"
          class="mono code"
          :rows="Math.max(3, codeLines.length)"
          spellcheck="false"
          @input="changed"
        />
      </label>
      <div class="inline">
        <label class="narrow"
          ><span>Language</span>
          <select v-model="scene.lang" @change="changed">
            <option v-for="lang in LANGS" :key="lang">{{ lang }}</option>
          </select>
        </label>
        <div class="field">
          <span>Keep bright</span>
          <div class="chips">
            <button
              v-for="(_, i) in codeLines"
              :key="i"
              type="button"
              class="chip"
              :class="{ on: scene.focus?.includes(i + 1) }"
              :aria-pressed="!!scene.focus?.includes(i + 1)"
              :aria-label="`Line ${i + 1}`"
              @click="toggleFocus(i + 1)"
            >
              {{ i + 1 }}
            </button>
          </div>
        </div>
      </div>
      <div class="field">
        <span>Verdict under the code</span>
        <div class="chips">
          <button
            type="button"
            class="chip wide"
            :class="{ on: !scene.verdict }"
            @click="setVerdict('none')"
          >
            none
          </button>
          <button
            type="button"
            class="chip wide good"
            :class="{ on: scene.verdict?.ok === true }"
            @click="setVerdict('ok')"
          >
            ✓ good
          </button>
          <button
            type="button"
            class="chip wide bad"
            :class="{ on: scene.verdict?.ok === false }"
            @click="setVerdict('no')"
          >
            ✕ bad
          </button>
        </div>
        <input
          v-if="scene.verdict"
          v-model="scene.verdict.text"
          data-field="verdict.text"
          aria-label="Verdict text"
          @input="changed"
        />
      </div>
    </template>

    <!-- screenshot -->
    <template v-if="scene.type === 'shot'">
      <div class="inline">
        <label
          ><span>Screenshot</span>
          <select v-model="scene.image" @change="changed">
            <option v-if="!scene.image" value="">choose…</option>
            <option v-for="shot in shots" :key="shot" :value="`shots/${shot}`">{{ shot }}</option>
          </select>
        </label>
        <label class="btn upload"
          >Upload<input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            @change="pickFile"
        /></label>
      </div>
      <div class="field">
        <span
          >Zoom region
          <em>{{ scene.focus ? "drag to change" : "drag on the image to set" }}</em></span
        >
        <div
          v-if="imageUrl"
          class="picker"
          data-field="focus"
          tabindex="-1"
          @pointerdown.prevent="startRegion"
          @pointermove="moveRegion"
          @pointerup="endRegion"
        >
          <img :src="imageUrl" alt="" draggable="false" />
          <span
            v-if="scene.focus"
            class="region"
            :style="{
              left: `${scene.focus.x * 100}%`,
              top: `${scene.focus.y * 100}%`,
              width: `${scene.focus.w * 100}%`,
              height: `${scene.focus.h * 100}%`,
            }"
          />
        </div>
        <button
          v-if="scene.focus"
          type="button"
          class="btn ghost small"
          @click="
            scene.focus = undefined;
            changed();
          "
        >
          Remove the zoom
        </button>
      </div>
      <label>
        <span
          >Loud label
          <em :class="{ over: wordsIn(scene.label ?? '') > LIMITS.labelWords }"
            >{{ wordsIn(scene.label ?? "") }} / {{ LIMITS.labelWords }} words, optional</em
          ></span
        >
        <input
          data-field="label"
          :value="scene.label ?? ''"
          @input="
            scene.label = ($event.target as HTMLInputElement).value || undefined;
            changed();
          "
        />
      </label>
    </template>

    <!-- recording -->
    <template v-if="scene.type === 'clip'">
      <div class="inline">
        <label
          ><span>Recording</span>
          <select v-model="scene.video" @change="changed">
            <option v-if="!scene.video" value="">choose…</option>
            <option v-for="clip in clips" :key="clip" :value="`clips/${clip}`">{{ clip }}</option>
          </select>
        </label>
        <label class="btn upload"
          >Upload<input
            type="file"
            accept="video/webm,video/mp4,video/quicktime"
            hidden
            @change="pickFile"
        /></label>
      </div>
      <button type="button" class="btn ghost small" @click="filming = !filming">
        {{ filming ? "Close the camera" : "Film yourself for this scene" }}
      </button>
      <Camera v-if="filming" @file="filmed" />
      <div v-if="scene.video" class="field">
        <span
          >Where it starts
          <em
            >{{ (scene.from ?? 0).toFixed(1) }} s of {{ clipLength.toFixed(1) }} s · drag to trim
            the beginning</em
          ></span
        >
        <video
          ref="trimmer"
          class="trim"
          :src="`/media/${name}/file/${scene.video}`"
          muted
          playsinline
          preload="auto"
          @loadedmetadata="
            clipLength = ($event.target as HTMLVideoElement).duration;
            showFrame();
          "
        />
        <input
          type="range"
          min="0"
          :max="Math.max(0, clipLength - 0.5)"
          step="0.1"
          :value="scene.from ?? 0"
          aria-label="Where the recording starts"
          @input="trim(Number(($event.target as HTMLInputElement).value))"
        />
        <small
          >The scene is as long as its sentence. The recording plays from here; if it is shorter
          than the sentence it is slowed down to fit.</small
        >
      </div>
      <label>
        <span
          >Loud label
          <em :class="{ over: wordsIn(scene.label ?? '') > LIMITS.labelWords }"
            >{{ wordsIn(scene.label ?? "") }} / {{ LIMITS.labelWords }} words, optional</em
          ></span
        >
        <input
          data-field="label"
          :value="scene.label ?? ''"
          @input="
            scene.label = ($event.target as HTMLInputElement).value || undefined;
            changed();
          "
        />
      </label>
      <label class="check"
        ><input
          type="checkbox"
          :checked="!!scene.sound"
          @change="
            scene.sound = ($event.target as HTMLInputElement).checked || undefined;
            changed();
          "
        />
        Keep its own sound (filmed footage of you talking)</label
      >
      <small v-if="scene.sound"
        >The scene lasts as long as the footage and gets no voice. Write what you say in it below:
        it becomes the caption and the subtitle.</small
      >
      <small
        >Record a demo with
        <code>agent-browser record start videos/{{ name }}/clips/demo.webm &lt;url&gt;</code>, or
        ask Claude to.</small
      >
    </template>

    <!-- blocks -->
    <BlocksForm v-if="scene.type === 'blocks'" :scene="scene" :shots="shots" @change="changed" />

    <!-- diagram -->
    <template v-if="scene.type === 'sketch'">
      <div class="field">
        <span
          >Nodes
          <em :class="{ over: nodes.length > LIMITS.sketchNodes }"
            >{{ nodes.length }} / {{ LIMITS.sketchNodes }}</em
          ></span
        >
        <div v-for="(row, r) in scene.rows" :key="r" class="row">
          <span class="meta">Row {{ Number(r) + 1 }}</span>
          <div v-for="node in rowNodes(row)" :key="node.id" class="node">
            <textarea
              v-model="node.text"
              :data-field="`node:${node.id}:text`"
              rows="1"
              aria-label="Node text"
              @input="changed"
            />
            <input
              :data-field="`node:${node.id}:sub`"
              :value="node.sub ?? ''"
              placeholder="small line"
              aria-label="Small line"
              @input="
                node.sub = ($event.target as HTMLInputElement).value || undefined;
                changed();
              "
            />
            <div class="node-tools">
              <input
                class="id mono"
                :value="node.id"
                aria-label="Node id"
                @change="renameNode(node, ($event.target as HTMLInputElement).value)"
              />
              <label class="check"
                ><input v-model="node.box" type="checkbox" @change="changed" /> box</label
              >
              <label class="check"
                ><input v-model="node.accent" type="checkbox" @change="changed" /> pink</label
              >
              <button
                type="button"
                class="btn ghost small"
                :disabled="nodes.length === 1"
                @click="removeNode(row, node)"
              >
                ✕
              </button>
            </div>
          </div>
          <button type="button" class="btn ghost small" @click="addNode(row)">+ node</button>
        </div>
        <button type="button" class="btn ghost small" @click="addRow">+ row</button>
      </div>

      <div class="field">
        <span>Lines</span>
        <div v-for="(line, l) in scene.lines ?? []" :key="l" class="line">
          <select
            :value="line.from"
            aria-label="From"
            @change="changeLine(line, 'from', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="node in nodes" :key="node.id" :value="node.id">
              {{ node.text.split("\n")[0] }}
            </option>
          </select>
          <span>→</span>
          <select
            :value="line.to"
            aria-label="To"
            @change="changeLine(line, 'to', ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="node in nodes" :key="node.id" :value="node.id">
              {{ node.text.split("\n")[0] }}
            </option>
          </select>
          <input
            :data-field="`line:${line.from}-${line.to}:label`"
            :value="line.label ?? ''"
            placeholder="label"
            aria-label="Line label"
            @input="
              line.label = ($event.target as HTMLInputElement).value || undefined;
              changed();
            "
          />
          <label class="check"
            ><input v-model="line.arrow" type="checkbox" @change="changed" /> arrow</label
          >
          <button type="button" class="btn ghost small" @click="removeLine(line)">✕</button>
        </div>
        <button type="button" class="btn ghost small" :disabled="nodes.length < 2" @click="addLine">
          + line
        </button>
      </div>

      <div class="field">
        <span
          >Steps
          <em :class="{ over: scene.steps!.length > LIMITS.sketchSteps }"
            >{{ scene.steps!.length }} / {{ LIMITS.sketchSteps }}, one sentence each</em
          ></span
        >
        <div v-for="(step, s) in scene.steps" :key="s" class="step">
          <span class="meta"
            >Step {{ s + 1 }} says
            <em :class="{ over: wordsIn(step.say) > LIMITS.sayWords }"
              >{{ wordsIn(step.say) }} / {{ LIMITS.sayWords }}</em
            ></span
          >
          <textarea v-model="step.say" rows="2" @input="changed" />
          <span class="meta">and draws</span>
          <div class="chips">
            <button
              v-for="node in nodes"
              :key="node.id"
              type="button"
              class="chip wide"
              :class="{ on: step.show.includes(node.id) }"
              @click="drawIn(s, node.id)"
            >
              {{ node.text.split("\n")[0] }}
            </button>
            <button
              v-for="id in lineIds"
              :key="id"
              type="button"
              class="chip wide mono"
              :class="{ on: step.show.includes(id) }"
              @click="drawIn(s, id)"
            >
              {{ id.replace("-", " → ") }}
            </button>
          </div>
          <button
            v-if="scene.steps!.length > 1"
            type="button"
            class="btn ghost small"
            @click="removeStep(s)"
          >
            Remove step
          </button>
        </div>
        <button type="button" class="btn ghost small" @click="addStep">+ step</button>
      </div>
    </template>

    <!-- the sentence, for every kind but a diagram -->
    <label v-if="scene.type !== 'sketch' && scene.type !== 'blocks'">
      <span
        >What you say
        <em :class="{ over: wordsIn(scene.say ?? '') > LIMITS.sayWords }"
          >{{ wordsIn(scene.say ?? "") }} / {{ LIMITS.sayWords }} words</em
        ></span
      >
      <textarea v-model="scene.say" rows="3" @input="changed" />
      <small>Changing it sends this sentence back to the AI voice until you record it again.</small>
    </label>
  </form>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.head {
  margin: 0;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--accent);
}
.problem {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: #331a20;
  color: #ffb3bd;
  font-size: 13px;
}
label,
.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}
label > span,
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
input,
textarea,
select {
  width: 100%;
  padding: 8px 10px;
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
code {
  font-family: var(--mono);
  font-size: 11px;
  color: #c6ccd6;
}
.inline {
  display: flex;
  gap: 10px;
  align-items: flex-end;
}
.inline > label:first-child,
.inline > .field {
  flex: 1;
}
.narrow {
  flex: 0 0 110px !important;
}
.small {
  padding: 4px 9px;
  font-size: 13px;
  align-self: flex-start;
}
.upload {
  flex: none;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.chip {
  min-width: 30px;
  padding: 4px 8px;
  border: 1.5px solid var(--line);
  border-radius: 8px;
  background: transparent;
  font-family: var(--mono);
  font-size: 12px;
  cursor: pointer;
}
.chip.wide {
  font-family: inherit;
  font-size: 13px;
}
.chip.mono {
  font-family: var(--mono);
  font-size: 12px;
}
.chip:hover {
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
.trim {
  display: block;
  width: 100%;
  border-radius: 9px;
  border: 1.5px solid var(--line);
  background: #000;
}
input[type="range"] {
  padding: 0;
  border: 0;
  accent-color: var(--accent);
}
.picker {
  position: relative;
  border-radius: 9px;
  overflow: hidden;
  border: 1.5px solid var(--line);
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}
.picker img {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  object-position: top;
}
.region {
  position: absolute;
  border: 2px solid var(--accent);
  border-radius: 3px;
  box-shadow: 0 0 0 100vmax rgba(12, 15, 19, 0.5);
  pointer-events: none;
}
.row,
.step {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.node {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--line);
}
.node-tools {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 10px;
}
.id {
  width: 76px;
  flex: none;
  padding: 4px 8px;
}
.check {
  flex-direction: row;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}
.check input {
  width: auto;
}
.line {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 6px;
  align-items: center;
  padding-bottom: 6px;
  border-bottom: 1px dashed var(--line);
}
.line > input {
  grid-column: 1 / 2;
}
.line > .check {
  grid-column: 2 / 4;
  justify-self: start;
}
.line > .btn {
  grid-column: 3;
  justify-self: end;
  grid-row: 2;
}
</style>
