<script setup lang="ts">
// The program monitor. It plays the video live, as the script stands right now:
// picture, voice and sound, with no render. While it stands still you can click
// anything on the picture to select it and double-click text to change it.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";
import { api } from "./rpc/commands";
import type { DraftVideo, Picked, Program, SceneData } from "./types";
import { nodesOf } from "./scenes";
import { Monitor, type MonitorCommand, type MonitorMessage } from "./Monitor.program";
import type { Runner } from "./program/program";
import { useProgram } from "./program/useProgram";

type Script = DraftVideo;

const props = defineProps<{
  name: string;
  video: Script;
  time: number;
  picked?: Picked | undefined;
  selectedScene: number;
  tall?: boolean;
}>();
const emit = defineEmits<{
  "update:time": [seconds: number];
  playing: [playing: boolean];
  program: [program: Program];
  pick: [picked: Picked & { alt?: boolean }];
  key: [key: { key: string; code: string; shift: boolean; meta: boolean }];
  change: [];
}>();

const FPS = 30;
// Where a screenshot sits inside the 1920 x 1080 picture, as shares of it.
const SHOT = { left: 160 / 1920, top: 90 / 1080, width: 1600 / 1920, height: 900 / 1080 };

const screen = useTemplateRef<HTMLDivElement>("screen");
const frames = [
  useTemplateRef<HTMLIFrameElement>("frameA"),
  useTemplateRef<HTMLIFrameElement>("frameB"),
];
const field = ref<{
  value: string;
  left: number;
  top: number;
  width: number;
  size: number;
  mono: boolean;
  write: (text: string) => void;
}>();
const zooming = ref(false);

const scenes = computed<SceneData[]>(() => props.video.parts.flatMap((part) => part.scenes));
const scene = computed(() => scenes.value[props.selectedScene]);
const timecode = (seconds: number) => {
  const frame = Math.round(seconds * FPS);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(frame / FPS / 60))}:${two(Math.floor(frame / FPS) % 60)}:${two(frame % FPS)}`;
};
const post = (message: object, which: number = preview.value.front) =>
  frames[which]!.value?.contentWindow?.postMessage(message, "*");

// Building: a second frame loads the new version, then takes over without a flash.
type MonitorRunner<Tag extends MonitorCommand["_tag"]> = Runner<
  MonitorMessage,
  Extract<MonitorCommand, { readonly _tag: Tag }>
>;
const wait: MonitorRunner<"Wait"> = ({ ms }, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ _tag: "WaitedLongEnough" }), ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve(undefined);
      },
      { once: true },
    );
  });
// A request cannot be cancelled, so an aborted build only drops its answer.
const build: MonitorRunner<"Build"> = async (_command, signal) => {
  try {
    const program = await api.program(props.name, props.video, props.tall);
    return signal.aborted ? undefined : { _tag: "Built", program };
  } catch (error) {
    return signal.aborted ? undefined : { _tag: "FailedBuild", message: (error as Error).message };
  }
};
const { model: preview, send } = useProgram(Monitor, {
  props: () => ({ time: props.time, picked: props.picked }),
  runners: {
    Wait: wait,
    Build: build,
    Post: ({ frame, message }) => {
      post(message, frame);
      return Promise.resolve(undefined);
    },
    Announce: ({ program }) => {
      emit("program", program);
      return Promise.resolve(undefined);
    },
  },
});
const program = computed(() => preview.value.shown);
const playing = computed(() => preview.value.playing);

function seek(seconds: number) {
  const at = Math.min(program.value?.total ?? 0, Math.max(0, seconds));
  emit("update:time", at);
  post({ type: "seek", time: at });
}
function toggle() {
  closeField();
  zooming.value = false;
  post({ type: playing.value ? "pause" : "play" });
}
const step = (frames: number) => seek(Math.round(props.time * FPS + frames) / FPS);
/** Jumps to the scene before or after the playhead, and stops on the frame where it is complete. */
function jump(by: number) {
  const list = program.value?.scenes ?? [];
  const here = list.findLastIndex((s) => props.time >= s.start);
  const target = Math.min(list.length - 1, Math.max(0, here + by));
  showScene(target);
  // The inspector follows the playhead to the scene it landed on.
  emit("pick", { scene: target });
}
function showScene(index: number) {
  const target = program.value?.scenes[index];
  if (target) seek(target.start + target.duration - 0.05);
}
defineExpose({ seek, toggle, step, jump, showScene });

function onMessage(event: MessageEvent) {
  const data = event.data;
  if (data?.source !== "sketchcast") return;
  const from = frames.findIndex((frame) => frame.value?.contentWindow === event.source);
  if (from < 0) return;
  if (data.type === "ready") return send({ _tag: "LoadedPage", frame: from === 0 ? 0 : 1 });
  if (from !== preview.value.front) return;
  if (data.type === "time") emit("update:time", data.time);
  if (data.type === "playing") {
    send({ _tag: "ReportedPlaying", playing: data.playing });
    emit("playing", data.playing);
  }
  if (data.type === "key") emit("key", data);
  if (data.type === "click") {
    closeField();
    emit("pick", { scene: data.scene, edit: data.edit, line: data.line, alt: data.alt });
    zooming.value = data.edit === "focus";
  }
  if (data.type === "dblclick" && data.edit) openField(data);
}

/** Reads and writes the field of the script that an element on the picture shows. */
function access(target: SceneData, edit: string, line?: number) {
  const [kind, id, key] = edit.split(":");
  if (kind === "code") {
    return {
      mono: true,
      get: () => String(target.code).split("\n")[line! - 1] ?? "",
      set: (text: string) => {
        const lines = String(target.code).split("\n");
        lines[line! - 1] = text;
        target.code = lines.join("\n");
      },
    };
  }
  if (kind === "block") {
    const block = (target.blocks ?? []).find((b: any) => b.id === id) as
      | Record<string, any>
      | undefined;
    if (!block) return;
    if (key === "code") {
      return {
        mono: true,
        get: () => String(block.code).split("\n")[line! - 1] ?? "",
        set: (text: string) => {
          const lines = String(block.code).split("\n");
          lines[line! - 1] = text;
          block.code = lines.join("\n");
        },
      };
    }
    // A row of a list, a terminal or a file tree. A chart shows the label of its bar.
    if (key === "items" || key === "lines")
      return {
        mono: true,
        get: () => String(block[key][line! - 1] ?? ""),
        set: (text: string) => (block[key][line! - 1] = text),
      };
    if (key === "bars")
      return {
        mono: true,
        get: () => String(block.bars[line! - 1]?.label ?? ""),
        set: (text: string) => (block.bars[line! - 1].label = text),
      };
    return {
      mono: block.style === "mono",
      get: () => String(block.text ?? ""),
      set: (text: string) => (block.text = text),
    };
  }
  if (kind === "node") {
    const node = nodesOf(target).find((n) => n.id === id) as Record<string, any> | undefined;
    return (
      node && {
        mono: false,
        get: () => String(node[key!] ?? ""),
        set: (text: string) => (node[key!] = key === "sub" && !text ? undefined : text),
      }
    );
  }
  if (kind === "line") {
    const found = (target.lines ?? []).find((l: any) => `${l.from}-${l.to}` === id);
    return (
      found && {
        mono: false,
        get: () => String(found.label ?? ""),
        set: (text: string) => (found.label = text || undefined),
      }
    );
  }
  if (edit === "verdict.text")
    return {
      mono: false,
      get: () => String(target.verdict?.text ?? ""),
      set: (text: string) => (target.verdict.text = text),
    };
  if (edit === "text" || edit === "label" || edit === "title" || edit === "kicker")
    return {
      mono: target.type === "keyword",
      get: () => String(target[edit] ?? ""),
      set: (text: string) => (target[edit] = text || (edit === "text" ? "" : undefined)),
    };
}

function openField(data: {
  scene: number;
  edit: string;
  line?: number;
  box: { left: number; top: number; width: number; height: number };
  size: number;
}) {
  const target = scenes.value[data.scene];
  const found = target && access(target, data.edit, data.line);
  if (!found) return;
  // Typing happens here on the picture, so the inspector must not take the cursor away.
  emit("pick", { scene: data.scene, edit: data.edit, line: data.line, quiet: true });
  const width = Math.max(260, data.box.width + 40);
  field.value = {
    value: found.get(),
    left: Math.max(
      8,
      Math.min(
        data.box.left + data.box.width / 2 - width / 2,
        (screen.value?.clientWidth ?? 800) - width - 8,
      ),
    ),
    top: data.box.top + data.box.height / 2,
    width,
    size: Math.min(34, Math.max(15, data.size)),
    mono: found.mono,
    write: (text) => {
      found.set(text);
      emit("change");
    },
  };
  void nextTick(() =>
    (document.querySelector(".monitor .inline") as HTMLInputElement | null)?.select(),
  );
}
function closeField() {
  field.value = undefined;
}

// The zoom region of a screenshot is dragged on the picture itself.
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
  if (!drag.value || !scene.value) return;
  const now = share(event);
  const w = Math.abs(now.x - drag.value.x);
  const h = Math.abs(now.y - drag.value.y);
  if (w > 0.03 && h > 0.03)
    scene.value.focus = {
      x: round(Math.min(now.x, drag.value.x)),
      y: round(Math.min(now.y, drag.value.y)),
      w: round(w),
      h: round(h),
    };
}
function endRegion() {
  if (drag.value) emit("change");
  drag.value = undefined;
}
// Switching between the wide video and the tall Short draws the picture again.
watch(
  () => props.tall,
  () => send({ _tag: "Reshaped" }),
);
watch(zooming, (on) => {
  // The screenshot stands flat and undimmed half a second into its scene. That is the frame to draw on.
  const target = program.value?.scenes[props.selectedScene];
  if (target) seek(on ? target.start + 0.52 : target.start + target.duration - 0.05);
});
// oxlint-disable-next-line sketchcast/no-unreasoned-watch-sync -- Zooming is a toggle the user sets; leaving the scene only resets it.
watch(
  () => props.selectedScene,
  () => (zooming.value = false),
);

watch(
  () => props.picked,
  (picked) => post({ type: "pick", ...(picked ?? { scene: -1 }) }),
);
watch(
  () => [props.name, JSON.stringify(props.video)],
  (_, before) => send({ _tag: before ? "Edited" : "Opened" }),
  { immediate: true },
);
onMounted(() => window.addEventListener("message", onMessage));
onBeforeUnmount(() => {
  window.removeEventListener("message", onMessage);
  post({ type: "pause" });
});
</script>

<template>
  <section class="monitor">
    <div class="fit">
      <div ref="screen" class="screen" :class="{ tall }">
        <iframe
          ref="frameA"
          :srcdoc="preview.pages[0]"
          :class="{ front: preview.front === 0 }"
          title="Program monitor"
          allow="autoplay"
        />
        <iframe
          ref="frameB"
          :srcdoc="preview.pages[1]"
          :class="{ front: preview.front === 1 }"
          title="Program monitor, next version"
          allow="autoplay"
        />

        <div
          v-if="zooming && !tall && scene?.type === 'shot'"
          class="zoom"
          :style="{
            left: `${SHOT.left * 100}%`,
            top: `${SHOT.top * 100}%`,
            width: `${SHOT.width * 100}%`,
            height: `${SHOT.height * 100}%`,
          }"
          @pointerdown.prevent="startRegion"
          @pointermove="moveRegion"
          @pointerup="endRegion"
        >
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
          <span class="tip"
            >Drag to set the zoom region
            <button class="btn small" @pointerdown.stop @click="zooming = false">Done</button></span
          >
        </div>

        <input
          v-if="field"
          class="inline"
          :class="{ mono: field.mono }"
          :style="{
            left: `${field.left}px`,
            top: `${field.top}px`,
            width: `${field.width}px`,
            fontSize: `${field.size}px`,
          }"
          :value="field.value"
          aria-label="Edit on the picture"
          @input="field.write(($event.target as HTMLInputElement).value)"
          @keydown.enter="closeField"
          @keydown.esc="closeField"
          @keydown.stop
          @blur="closeField"
        />
        <span v-if="preview.failed" class="failed" :title="preview.failed"
          >cannot draw this yet</span
        >
      </div>
    </div>

    <div class="transport">
      <span class="timecode">{{ timecode(time) }}</span>
      <span class="grow" />
      <button class="key" title="Previous scene (↑)" aria-label="Previous scene" @click="jump(-1)">
        ⏮
      </button>
      <button class="key" title="One frame back (←)" aria-label="One frame back" @click="step(-1)">
        ◀
      </button>
      <button
        class="key play"
        :title="playing ? 'Pause (Space)' : 'Play (Space)'"
        :aria-label="playing ? 'Pause' : 'Play'"
        @click="toggle"
      >
        {{ playing ? "❚❚" : "▶" }}
      </button>
      <button
        class="key"
        title="One frame forward (→)"
        aria-label="One frame forward"
        @click="step(1)"
      >
        ▶
      </button>
      <button class="key" title="Next scene (↓)" aria-label="Next scene" @click="jump(1)">⏭</button>
      <span class="grow" />
      <span class="timecode dim">{{ timecode(program?.total ?? 0) }}</span>
    </div>
  </section>
</template>

<style scoped>
.monitor {
  min-height: 0;
  min-width: 0;
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  background: #0a0c10;
}
/* The picture is as large as fits, in both directions, and keeps its shape. */
.fit {
  min-width: 0;
  min-height: 0;
  margin: 12px 14px 0;
  display: grid;
  place-items: center;
  container-type: size;
}
.screen.tall {
  width: min(100cqw, 100cqh * 9 / 16);
  aspect-ratio: 9 / 16;
}
.screen {
  position: relative;
  width: min(100cqw, 100cqh * 16 / 9);
  aspect-ratio: 16 / 9;
  background: #13171d;
  box-shadow: 0 0 0 1px var(--line);
}
iframe {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  border: 0;
  visibility: hidden;
}
iframe.front {
  visibility: visible;
}
.zoom {
  position: absolute;
  cursor: crosshair;
  touch-action: none;
  user-select: none;
  overflow: hidden;
  border-radius: 4px;
}
.region {
  position: absolute;
  border: 2px solid var(--accent);
  border-radius: 3px;
  box-shadow: 0 0 0 100vmax rgba(12, 15, 19, 0.55);
  pointer-events: none;
}
.tip {
  position: absolute;
  left: 50%;
  bottom: 10px;
  translate: -50% 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 6px 5px 12px;
  border-radius: 999px;
  background: rgba(12, 15, 19, 0.9);
  font-size: 13px;
  white-space: nowrap;
}
.small {
  padding: 3px 10px;
  font-size: 12px;
}
.inline {
  position: absolute;
  translate: 0 -50%;
  padding: 6px 12px;
  border: 2px solid var(--accent);
  border-radius: 10px;
  background: #0c0f13;
  color: var(--ink);
  font-weight: 700;
  text-align: center;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
}
.inline.mono {
  font-family: var(--mono);
  font-weight: 400;
  text-align: left;
}
.inline:focus {
  outline: none;
}
.failed {
  position: absolute;
  left: 10px;
  top: 10px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--warn);
  color: #201a05;
  font-family: var(--mono);
  font-size: 12px;
}
.transport {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px 16px;
}
.timecode {
  font-family: var(--mono);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  color: var(--accent);
  letter-spacing: 0.04em;
  min-width: 92px;
}
.timecode.dim {
  color: var(--dim);
  text-align: right;
}
.grow {
  flex: 1;
}
.key {
  width: 34px;
  height: 30px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #c6ccd6;
  font-size: 13px;
  cursor: pointer;
}
.key:hover {
  background: var(--panel);
  color: var(--ink);
}
.key.play {
  width: 46px;
  background: var(--panel);
  color: var(--ink);
  font-size: 14px;
}
.key.play:hover {
  background: var(--accent);
  color: #1a0518;
}
</style>
