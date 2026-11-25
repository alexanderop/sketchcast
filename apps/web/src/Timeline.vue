<script setup lang="ts">
// The timeline, docked at the bottom like in a video editor. Three tracks:
// the scenes as picture cards, the voice as waveforms (green is your recording,
// pink the AI draft), and the sound effects. Drag in the ruler to scrub.
import { computed, ref, useTemplateRef, watch } from "vue";
import type { Peaks, Program, SceneData, VideoState } from "./types";
import SceneCard from "./SceneCard.vue";

const props = defineProps<{
  state: VideoState;
  program?: Program | undefined;
  scenes: SceneData[];
  peaks: ReadonlyArray<Peaks>;
  time: number;
  playing: boolean;
  selectedLine?: number | undefined;
  selectedScene?: number | undefined;
}>();
const emit = defineEmits<{
  seek: [seconds: number];
  selectLine: [line: number];
  selectScene: [scene: number];
  reorder: [from: number, before: number];
}>();

const HEAD = 96;
const scale = ref(Number(localStorage.getItem("sketchcast-zoom")) || 22);
const scroller = useTemplateRef<HTMLDivElement>("scroller");
const total = computed(() => props.program?.total ?? 0);
const width = computed(() => Math.max(1, total.value) * scale.value + 120);
const voices = computed(() => (props.program?.clips ?? []).filter((clip) => clip.kind === "voice"));
const sounds = computed(() => (props.program?.clips ?? []).filter((clip) => clip.kind === "sound"));
const lineOf = (index?: number) => (index === undefined ? undefined : props.state.lines[index]);
const ticks = computed(() => {
  const step = scale.value >= 60 ? 1 : scale.value >= 26 ? 2 : scale.value >= 12 ? 5 : 10;
  return Array.from({ length: Math.floor(total.value / step) + 1 }, (_, i) => i * step);
});
const stamp = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const soundName = (src: string) => src.split("/").pop()!.replace(".mp3", "").replace("-", " ");

watch(scale, (value) => localStorage.setItem("sketchcast-zoom", String(value)));
function fit() {
  const room = (scroller.value?.clientWidth ?? 900) - 40;
  scale.value = Math.min(80, Math.max(6, Math.floor(room / Math.max(1, total.value))));
}

// Scrubbing: press in the ruler and drag. The picture follows the playhead.
let scrubbing = false;
function scrub(event: PointerEvent) {
  const lanes = (event.currentTarget as HTMLElement).getBoundingClientRect();
  emit("seek", Math.min(total.value, Math.max(0, (event.clientX - lanes.left) / scale.value)));
}
function startScrub(event: PointerEvent) {
  scrubbing = true;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  scrub(event);
}
const moveScrub = (event: PointerEvent) => scrubbing && scrub(event);
const endScrub = () => (scrubbing = false);

// Reordering: drag a scene sideways and drop it between two others. A pink line shows where it lands.
const drag = ref<{ from: number; startX: number; dx: number; before: number; moved: boolean }>();
function startDrag(event: PointerEvent, index: number) {
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  drag.value = { from: index, startX: event.clientX, dx: 0, before: index, moved: false };
}
function moveDrag(event: PointerEvent) {
  const state = drag.value;
  if (!state) return;
  state.dx = event.clientX - state.startX;
  if (Math.abs(state.dx) > 8) state.moved = true;
  const list = props.program?.scenes ?? [];
  const lanes = scroller.value!.querySelector(".lanes")!.getBoundingClientRect();
  const at = (event.clientX - lanes.left) / scale.value;
  // It lands before the first scene whose middle is to the right of the pointer.
  const before = list.findIndex((scene) => at < scene.start + scene.duration / 2);
  state.before = before < 0 ? list.length : before;
}
function endDrag(index: number) {
  const state = drag.value;
  drag.value = undefined;
  if (!state?.moved) return emit("selectScene", index);
  // Dropping a scene next to itself changes nothing.
  if (state.before !== state.from && state.before !== state.from + 1)
    emit("reorder", state.from, state.before);
}
const dropAt = computed(() => {
  const state = drag.value;
  const list = props.program?.scenes ?? [];
  if (!state?.moved || !list.length) return undefined;
  const next = list[state.before];
  return (next ? next.start : list.at(-1)!.start + list.at(-1)!.duration) * scale.value;
});

// The view follows the playhead while it plays, a page at a time.
watch(
  () => props.time,
  (time) => {
    const view = scroller.value;
    if (!view || scrubbing) return;
    const x = time * scale.value;
    if (x < view.scrollLeft || x > view.scrollLeft + view.clientWidth - 60)
      view.scrollLeft = Math.max(0, x - (props.playing ? 40 : view.clientWidth / 3));
  },
);
</script>

<template>
  <section class="timeline" aria-label="Timeline">
    <div class="heads" :style="{ width: `${HEAD}px` }">
      <div class="corner">
        <button
          class="mini"
          title="Zoom out (−)"
          aria-label="Zoom out"
          @click="scale = Math.max(6, Math.round(scale / 1.35))"
        >
          −
        </button>
        <button class="mini" title="Show the whole video" @click="fit">fit</button>
        <button
          class="mini"
          title="Zoom in (+)"
          aria-label="Zoom in"
          @click="scale = Math.min(80, Math.round(scale * 1.35))"
        >
          +
        </button>
      </div>
      <div class="head v"><b>V1</b> Scenes</div>
      <div class="head a"><b>A1</b> Voice</div>
      <div class="head s"><b>A2</b> Sound</div>
    </div>

    <div ref="scroller" class="scroller">
      <div class="lanes" :style="{ width: `${width}px` }">
        <div
          class="ruler"
          @pointerdown.prevent="startScrub"
          @pointermove="moveScrub"
          @pointerup="endScrub"
        >
          <span
            v-for="tick in ticks"
            :key="tick"
            class="tick"
            :style="{ left: `${tick * scale}px` }"
            >{{ stamp(tick) }}</span
          >
        </div>

        <div class="lane v">
          <button
            v-for="(scene, i) in program?.scenes ?? []"
            :key="i"
            class="scene"
            :class="[
              scene.type,
              { on: selectedScene === i, dragged: drag?.moved && drag.from === i },
            ]"
            :style="{
              left: `${scene.start * scale}px`,
              width: `${scene.duration * scale - 2}px`,
              translate: drag?.moved && drag.from === i ? `${drag.dx}px 0` : undefined,
            }"
            :aria-label="`Scene ${i + 1}, ${scene.type}`"
            :aria-pressed="selectedScene === i"
            title="Click to select. Drag sideways to reorder."
            @pointerdown="startDrag($event, i)"
            @pointermove="moveDrag"
            @pointerup="endDrag(i)"
            @pointercancel="drag = undefined"
            @keydown.enter.prevent="emit('selectScene', i)"
            @keydown.space.prevent="emit('selectScene', i)"
          >
            <SceneCard v-if="scenes[i]" :name="state.name" :scene="scenes[i]!" />
            <span class="tag">{{ i + 1 }}</span>
          </button>
          <span v-if="dropAt !== undefined" class="drop" :style="{ left: `${dropAt}px` }" />
        </div>

        <div class="lane a">
          <button
            v-for="(clip, i) in voices"
            :key="i"
            class="clip"
            :class="[
              clip.src ? (lineOf(clip.line)?.source ?? 'ai') : 'none',
              {
                on: selectedLine === clip.line,
                both: lineOf(clip.line)?.hasAi && lineOf(clip.line)?.hasRecorded,
              },
            ]"
            :style="{
              left: `${clip.start * scale}px`,
              width: `${Math.max(6, clip.length * scale)}px`,
            }"
            :title="lineOf(clip.line)?.say"
            :aria-label="`Voice of sentence ${(clip.line ?? 0) + 1}`"
            :aria-pressed="selectedLine === clip.line"
            @click="clip.line !== undefined && emit('selectLine', clip.line)"
          >
            <svg v-if="clip.src" viewBox="0 0 48 20" preserveAspectRatio="none" aria-hidden="true">
              <rect
                v-for="(peak, bucket) in (lineOf(clip.line)?.source === 'recorded'
                  ? peaks[clip.line!]?.recorded
                  : peaks[clip.line!]?.ai) ?? []"
                :key="bucket"
                :x="bucket + 0.15"
                :y="10 - Math.max(0.4, peak * 9.5)"
                width="0.7"
                :height="Math.max(0.8, peak * 19)"
              />
            </svg>
            <span v-else class="novoice">no voice</span>
          </button>
        </div>

        <div class="lane s">
          <span
            v-for="(clip, i) in sounds"
            :key="i"
            class="sound"
            :style="{
              left: `${clip.start * scale}px`,
              width: `${Math.max(4, clip.length * scale)}px`,
            }"
            :title="soundName(clip.src)"
            >{{ soundName(clip.src) }}</span
          >
        </div>

        <span class="playhead" :style="{ left: `${time * scale}px` }" />
      </div>
    </div>
  </section>
</template>

<style scoped>
.timeline {
  min-height: 0;
  display: grid;
  grid-template-columns: auto 1fr;
  background: #0f1217;
  border-top: 1px solid var(--line);
}
.heads {
  display: grid;
  grid-template-rows: 26px 76px 52px 26px;
  border-right: 1px solid var(--line);
  background: #131820;
}
.corner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-bottom: 1px solid var(--line);
}
.mini {
  padding: 1px 7px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  font-family: var(--mono);
  font-size: 11px;
  color: var(--dim);
  cursor: pointer;
}
.mini:hover {
  background: var(--panel);
  color: var(--ink);
}
.head {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
  color: var(--dim);
}
.head b {
  font-family: var(--mono);
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--line);
  color: var(--ink);
}

.scroller {
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
}
.lanes {
  position: relative;
  display: grid;
  grid-template-rows: 26px 76px 52px 26px;
  height: 100%;
}
.ruler {
  position: relative;
  border-bottom: 1px solid var(--line);
  cursor: ew-resize;
  touch-action: none;
}
.tick {
  position: absolute;
  top: 0;
  height: 100%;
  padding: 6px 0 0 5px;
  border-left: 1px solid var(--line);
  font-family: var(--mono);
  font-size: 10px;
  color: var(--dim);
  pointer-events: none;
}
.lane {
  position: relative;
  border-bottom: 1px solid var(--line);
}
.lane.v {
  padding: 5px 0;
}
.scene {
  position: absolute;
  top: 5px;
  bottom: 5px;
  padding: 0;
  border: 1.5px solid #39414d;
  border-radius: 5px;
  overflow: hidden;
  cursor: pointer;
  background: var(--ground);
}
/* A thin colored top edge tells the kinds of scene apart at a glance. */
.scene::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 3px;
  background: #6c7686;
}
.scene.code::after {
  background: #7aa2ff;
}
.scene.shot::after {
  background: #57c2a0;
}
.scene.statement::after {
  background: #f0a35a;
}
.scene.keyword::after {
  background: #e8c15a;
}
.scene.sketch::after {
  background: var(--accent);
}
.scene.clip::after {
  background: var(--rec);
}
.scene.blocks::after {
  background: #b08cff;
}
.scene:hover {
  border-color: var(--dim);
}
.scene {
  touch-action: none;
}
.scene.dragged {
  z-index: 3;
  opacity: 0.85;
  cursor: grabbing;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
}
.drop {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 3px;
  margin-left: -2px;
  border-radius: 2px;
  background: var(--accent);
  z-index: 2;
  pointer-events: none;
}
.scene.on {
  border-color: var(--ink);
  box-shadow: 0 0 0 1px var(--ink);
}
.tag {
  position: absolute;
  left: 3px;
  top: 5px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(12, 15, 19, 0.85);
  font-family: var(--mono);
  font-size: 9px;
  color: var(--dim);
}

.clip {
  position: absolute;
  top: 5px;
  bottom: 5px;
  padding: 0;
  border: 1.5px solid transparent;
  border-radius: 5px;
  cursor: pointer;
  overflow: hidden;
}
.clip svg {
  display: block;
  width: 100%;
  height: 100%;
}
.clip.ai {
  background: rgba(255, 107, 237, 0.16);
}
.clip.ai rect {
  fill: var(--accent);
}
.clip.recorded {
  background: rgba(87, 194, 106, 0.18);
}
.clip.recorded rect {
  fill: var(--good);
}
.clip.none {
  background: repeating-linear-gradient(45deg, #232a35 0 6px, #1b2028 6px 12px);
  border-color: var(--line);
}
.novoice {
  font-family: var(--mono);
  font-size: 10px;
  color: var(--dim);
}
.clip:hover {
  border-color: var(--dim);
}
.clip.on {
  border-color: var(--ink);
}
.clip.both::after {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  border: 5px solid transparent;
  border-top-color: var(--ink);
  border-right-color: var(--ink);
}
.sound {
  position: absolute;
  top: 5px;
  bottom: 5px;
  padding: 0 4px;
  border-radius: 4px;
  background: #2b3340;
  font-family: var(--mono);
  font-size: 9px;
  line-height: 16px;
  color: var(--dim);
  overflow: hidden;
  white-space: nowrap;
}

.playhead {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1.5px;
  margin-left: -0.75px;
  background: #ff4d5e;
  pointer-events: none;
  z-index: 2;
}
.playhead::before {
  content: "";
  position: absolute;
  top: 0;
  left: -5.5px;
  width: 12.5px;
  height: 12px;
  background: #ff4d5e;
  clip-path: polygon(0 0, 100% 0, 100% 55%, 50% 100%, 0 55%);
}
</style>
