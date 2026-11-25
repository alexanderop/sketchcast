<script setup lang="ts">
// The recording booth. You read one part in one take; the server finds each
// sentence in the take and cuts it out. Everything here is reachable from the
// keyboard, because your eyes are on the text and your hands are not on a mouse.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createFollower, type Follower } from "@sketchcast/core/follow";
import { api } from "./rpc/commands";
import type { LineState, TakeResult, VideoState } from "./types";

interface PartView {
  index: number;
  name: string;
  lines: LineState[];
  recorded: number;
}

const props = defineProps<{ state: VideoState; parts: PartView[]; start: number }>();
const emit = defineEmits<{ close: []; updated: [state: VideoState] }>();

type Phase = "setup" | "countdown" | "recording" | "cutting" | "review" | "error";
const phase = ref<Phase>("setup");
const current = ref(props.start);
const count = ref(3);
const elapsed = ref(0);
const level = ref(0);
const peak = ref(0);
const loudest = ref(0);
const results = ref<ReadonlyArray<TakeResult>>([]);
const message = ref("");
const devices = ref<MediaDeviceInfo[]>([]);
const deviceId = ref(localStorage.getItem("sketchcast-mic") ?? "");
const size = ref(Number(localStorage.getItem("sketchcast-size") ?? 1));
const playing = ref(-1);
const ready = ref(false);

let stream: MediaStream | undefined;
let recorder: MediaRecorder | undefined;
let context: AudioContext | undefined;
let frame = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let startedAt = 0;
let chunks: Blob[] = [];
let player: HTMLAudioElement | undefined;

const part = computed(() => props.parts[current.value]!);
const lines = computed(() => part.value.lines);
// How long each sentence takes in the draft voice. It paces the guide and sets the target.
const lengths = computed(() =>
  lines.value.map((line) => (line.seconds || line.say.split(/\s+/).length / 2.7) + 0.5),
);
const target = computed(() => Math.round(lengths.value.reduce((sum, length) => sum + length, 0)));
const missed = computed(() => results.value.filter((result) => !result.found).length);
const isLast = computed(() => current.value === props.parts.length - 1);
const takeNumber = computed(
  () =>
    (props.state.takes[current.value] ?? 0) +
    (phase.value === "review" || phase.value === "cutting" ? 0 : 1),
);

// The sentence you are on. It follows your voice: it moves on when you pause after a sentence.
const guide = ref(-1);
let follower: Follower | undefined;
let lastFrame = 0;

const advice = computed(() => {
  if (!ready.value) return "Waiting for the microphone…";
  if (loudest.value < 0.12) return "Say a few words. The bar should reach the green zone.";
  if (loudest.value > 0.97)
    return "Too loud: the bar hits the end. Move back a little or lower the input.";
  if (loudest.value < 0.35) return "A bit quiet. Move closer to the microphone.";
  return "Level is good.";
});

const still = (line: LineState) =>
  line.scene < props.state.stills
    ? `/media/${props.state.name}/still/${line.scene + 1}?v=${props.state.rendered}`
    : undefined;

async function openMic() {
  stream?.getTracks().forEach((track) => track.stop());
  cancelAnimationFrame(frame);
  await context?.close();
  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      ...(deviceId.value ? { deviceId: { exact: deviceId.value } } : {}),
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  devices.value = (await navigator.mediaDevices.enumerateDevices()).filter(
    (device) => device.kind === "audioinput",
  );
  ready.value = true;
  context = new AudioContext();
  // A browser may start an audio context paused. Without this the meter and the guide hear nothing.
  void context.resume();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const meter = () => {
    analyser.getByteTimeDomainData(samples);
    let max = 0;
    for (const sample of samples) max = Math.max(max, Math.abs(sample - 128));
    level.value = Math.min(1, max / 110);
    peak.value = Math.max(level.value, peak.value * 0.97);
    loudest.value = Math.max(level.value, loudest.value * 0.999);
    const now = performance.now();
    if (phase.value === "recording" && follower) {
      guide.value = follower.step(level.value, Math.min(0.1, (now - lastFrame) / 1000));
    }
    lastFrame = now;
    frame = requestAnimationFrame(meter);
  };
  meter();
}

async function prepare() {
  try {
    await openMic();
    if (phase.value === "error") phase.value = "setup";
  } catch {
    phase.value = "error";
    message.value =
      "The browser could not open a microphone. Allow microphone access for this page in the address bar, then press Space.";
  }
}

async function beginTake() {
  if (!stream) {
    await prepare();
    if (!stream) return;
  }
  stopAudio();
  void context?.resume();
  phase.value = "countdown";
  count.value = 3;
  timer = setInterval(() => {
    count.value--;
    if (count.value === 0) {
      clearInterval(timer);
      record();
    }
  }, 650);
}

function record() {
  chunks = [];
  try {
    recorder = new MediaRecorder(stream!);
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = upload;
    recorder.start();
  } catch {
    // The microphone went away between the level check and the take, for example when it was unplugged.
    stream = undefined;
    ready.value = false;
    phase.value = "error";
    message.value =
      "The microphone stopped working. Check that it is connected, then press Space to try again.";
    return;
  }
  // What the draft voice needs for each sentence is the first guess at what you need.
  follower = createFollower(
    lines.value.map((line) => line.seconds || line.say.split(/\s+/).length / 2.7),
  );
  guide.value = 0;
  phase.value = "recording";
  elapsed.value = 0;
  startedAt = performance.now();
  timer = setInterval(() => (elapsed.value = (performance.now() - startedAt) / 1000), 100);
}

function stop() {
  guide.value = -1;
  clearInterval(timer);
  recorder?.stop();
  phase.value = "cutting";
}

async function upload() {
  try {
    const { results: cut, state } = await api.take(
      props.state.name,
      current.value,
      new Blob(chunks, { type: recorder!.mimeType }),
    );
    results.value = cut;
    emit("updated", state);
    phase.value = "review";
  } catch (error) {
    phase.value = "error";
    message.value = (error as Error).message;
  }
}

function stopAudio() {
  player?.pause();
  playing.value = -1;
}

/** Plays the voice a sentence has right now: your take after a recording, the draft before. */
function play(position: number, through = false) {
  stopAudio();
  const line = lines.value[position];
  if (!line || line.source === "none") return;
  playing.value = position;
  player = new Audio(`/media/${props.state.name}/voice/${line.index}?t=${Date.now()}`);
  player.addEventListener(
    "ended",
    () =>
      through && position + 1 < lines.value.length
        ? play(position + 1, true)
        : (playing.value = -1),
    { once: true },
  );
  void player.play();
}

async function discard() {
  stopAudio();
  emit("updated", await api.undo(props.state.name, current.value));
  results.value = [];
  phase.value = "setup";
}

function go(to: number) {
  if (to < 0 || to >= props.parts.length) return;
  stopAudio();
  current.value = to;
  results.value = [];
  phase.value = "setup";
}

function keep() {
  if (isLast.value) emit("close");
  else go(current.value + 1);
}

function resize(step: number) {
  size.value = Math.min(1.6, Math.max(0.6, Math.round((size.value + step) * 10) / 10));
  localStorage.setItem("sketchcast-size", String(size.value));
}

const idle = computed(
  () => phase.value === "setup" || phase.value === "review" || phase.value === "error",
);

function onKey(event: KeyboardEvent) {
  if ((event.target as HTMLElement).tagName === "SELECT") return;
  const key = event.code;
  if (key === "Space") {
    event.preventDefault();
    if (phase.value === "recording") stop();
    else if (idle.value) void beginTake();
  } else if (phase.value === "recording" && (key === "ArrowDown" || key === "ArrowUp")) {
    // The guide is only a guess. Correct it by hand without touching the take.
    event.preventDefault();
    follower?.jump(guide.value + (key === "ArrowDown" ? 1 : -1));
  } else if (!idle.value) {
    return;
  } else if (key === "Escape") emit("close");
  else if (key === "ArrowRight") go(current.value + 1);
  else if (key === "ArrowLeft") go(current.value - 1);
  else if (key === "KeyL") play(0, true);
  else if (key === "Enter" && phase.value === "review") keep();
  else if (key === "Backspace" && phase.value === "review") void discard();
  else if (key === "Equal") resize(0.1);
  else if (key === "Minus") resize(-0.1);
}

// Keep the sentence you are on in view when a part is longer than the screen.
watch(guide, async (index) => {
  if (index < 0) return;
  await nextTick();
  document.querySelector(".row-line.now")?.scrollIntoView({ block: "center", behavior: "smooth" });
});

watch(deviceId, (id) => {
  localStorage.setItem("sketchcast-mic", id);
  void prepare();
});

onMounted(() => {
  window.addEventListener("keydown", onKey);
  void prepare();
});
onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKey);
  clearInterval(timer);
  cancelAnimationFrame(frame);
  stopAudio();
  stream?.getTracks().forEach((track) => track.stop());
  void context?.close();
});
</script>

<template>
  <div class="booth" :class="phase" :style="{ '--size': size }">
    <header>
      <nav class="parts" aria-label="Parts">
        <button
          v-for="item in parts"
          :key="item.index"
          class="tab"
          :class="{
            on: item.index === current,
            done: item.recorded === item.lines.length,
            some: item.recorded > 0,
          }"
          :disabled="!idle"
          @click="go(item.index)"
        >
          <span class="num">{{ item.index + 1 }}</span>{{ item.name }}
        </button>
      </nav>
      <div class="air" aria-live="polite">
        <template v-if="phase === 'recording'"
          ><span class="lamp" /> REC {{ elapsed.toFixed(1) }} s
          <span class="of">/ about {{ target }} s</span></template
        >
        <template v-else>TAKE {{ String(takeNumber).padStart(2, "0") }}</template>
      </div>
      <button class="btn ghost" :disabled="!idle" @click="emit('close')">
        Close <kbd>Esc</kbd>
      </button>
    </header>

    <aside>
      <h3>Microphone</h3>
      <select v-model="deviceId" :disabled="!idle" aria-label="Microphone">
        <option value="">System default</option>
        <option v-for="device in devices" :key="device.deviceId" :value="device.deviceId">
          {{ device.label || "Microphone" }}
        </option>
      </select>
      <div
        class="vu"
        role="meter"
        aria-label="Input level"
        :aria-valuenow="Math.round(level * 100)"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span class="fill" :style="{ width: `${level * 100}%` }" />
        <span class="hold" :style="{ left: `${peak * 100}%` }" />
      </div>
      <p class="advice">{{ advice }}</p>

      <h3>Text size</h3>
      <div class="row">
        <button class="btn" aria-label="Smaller text" @click="resize(-0.1)">A−</button>
        <button class="btn" aria-label="Larger text" @click="resize(0.1)">A+</button>
      </div>

      <h3>Before you record</h3>
      <button class="btn" :disabled="!idle" @click="playing >= 0 ? stopAudio() : play(0, true)">
        {{ playing >= 0 ? "Stop" : "Hear this part" }} <kbd>L</kbd>
      </button>
      <ul class="tips">
        <li>Read the whole part in one go.</li>
        <li>Leave a short pause between sentences. The highlight moves on when you pause.</li>
        <li>A slip is fine. Finish the part and record it again.</li>
      </ul>
    </aside>

    <main>
      <p class="kicker">Part {{ part.index + 1 }} of {{ parts.length }} · {{ part.name }}</p>
      <div
        v-for="(line, i) in lines"
        :key="line.index"
        class="row-line"
        :class="{
          now: guide === i,
          past: guide > i,
          lost: phase === 'review' && results[i] && !results[i]!.found,
          got: phase === 'review' && results[i]?.found,
        }"
      >
        <img v-if="still(line)" class="frame" :src="still(line)" alt="" />
        <p class="sentence">{{ line.say }}</p>
        <div v-if="phase === 'review' && results[i]" class="verdict">
          <span class="meta">{{
            results[i]!.found ? `${results[i]!.seconds} s` : "not found"
          }}</span>
          <button
            v-if="results[i]!.found"
            class="btn"
            :aria-label="`Play sentence ${i + 1}`"
            @click="playing === i ? stopAudio() : play(i)"
          >
            {{ playing === i ? "■" : "▶" }}
          </button>
        </div>
      </div>
    </main>

    <footer>
      <p v-if="phase === 'setup'" class="status">
        <kbd>Space</kbd> start recording <span class="sep" /> <kbd>←</kbd><kbd>→</kbd> other part
        <span class="sep" /> <kbd>L</kbd> hear it first
      </p>
      <p v-else-if="phase === 'recording'" class="status">
        <kbd>Space</kbd> stop after the last sentence <span class="sep" /> <kbd>↓</kbd> if the
        highlight falls behind
      </p>
      <p v-else-if="phase === 'cutting'" class="status working">
        Finding your sentences in the take…
      </p>
      <div v-else-if="phase === 'review'" class="actions">
        <p class="status">
          <template v-if="missed"
            >{{ missed }} of {{ results.length }} sentences were not found. They keep their old
            voice.</template
          >
          <template v-else>All {{ results.length }} sentences are your voice now.</template>
        </p>
        <button class="btn" @click="play(0, true)">Play the take</button>
        <button class="btn" @click="discard">Discard <kbd>⌫</kbd></button>
        <button class="btn accent" @click="beginTake">Record again <kbd>Space</kbd></button>
        <button class="btn solid" @click="keep">
          {{ isLast ? "Keep and finish" : "Keep, next part" }} <kbd>↵</kbd>
        </button>
      </div>
      <p v-else-if="phase === 'error'" class="status bad">{{ message }}</p>
    </footer>

    <div v-if="phase === 'countdown'" class="count" aria-live="assertive">{{ count }}</div>
  </div>
</template>

<style scoped>
.booth {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: grid;
  grid-template: "head head" auto "side main" 1fr "foot foot" auto / 280px 1fr;
  background: radial-gradient(1200px 600px at 70% -10%, #1b2230 0%, var(--deep) 60%);
  box-shadow: inset 0 3px 0 transparent;
  transition: box-shadow 200ms;
}
.booth.recording {
  box-shadow:
    inset 0 4px 0 var(--rec),
    inset 0 0 120px rgba(255, 77, 94, 0.14);
}

header {
  grid-area: head;
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 12px 20px;
  border-bottom: 1px solid var(--line);
}
.parts {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-right: auto;
}
.tab {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px 6px 6px;
  border: 1.5px solid var(--line);
  border-radius: 999px;
  background: transparent;
  font-weight: 700;
  color: var(--dim);
  cursor: pointer;
}
.tab .num {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--line);
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink);
}
.tab.some .num {
  background: var(--warn);
  color: #201a05;
}
.tab.done .num {
  background: var(--good);
  color: #06200c;
}
.tab.on {
  border-color: var(--accent);
  color: var(--ink);
}
.tab:disabled {
  cursor: default;
  opacity: 0.5;
}
.tab.on:disabled {
  opacity: 1;
}
.air {
  font-family: var(--mono);
  font-size: 13px;
  letter-spacing: 0.12em;
  color: var(--dim);
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
}
.recording .air {
  color: var(--rec);
  font-weight: 600;
}
.air .of {
  color: var(--dim);
  font-weight: 400;
}
.lamp {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--rec);
  box-shadow: 0 0 14px var(--rec);
  animation: blink 1s steps(2) infinite;
}
@keyframes blink {
  50% {
    opacity: 0.35;
  }
}

aside {
  grid-area: side;
  padding: 22px 20px;
  border-right: 1px solid var(--line);
  overflow-y: auto;
  transition: opacity 200ms;
}
.recording aside,
.countdown aside {
  opacity: 0.25;
}
h3 {
  margin: 22px 0 8px;
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--dim);
}
h3:first-child {
  margin-top: 0;
}
select {
  width: 100%;
  padding: 8px 10px;
  border: 1.5px solid var(--line);
  border-radius: 10px;
  background: var(--deep);
}
.vu {
  position: relative;
  height: 16px;
  margin-top: 12px;
  border-radius: 5px;
  overflow: hidden;
  background: linear-gradient(90deg, #232a35 0 35%, #1f3326 35% 88%, #3a1f24 88% 100%);
}
.vu .fill {
  position: absolute;
  inset: 0 auto 0 0;
  background: linear-gradient(90deg, #6f7785 0 35%, var(--good) 35% 88%, var(--rec) 88%);
  background-size: 240px 100%;
  transition: width 50ms linear;
}
.vu .hold {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--ink);
}
.advice {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--dim);
  min-height: 2.6em;
}
.row {
  display: flex;
  gap: 8px;
}
.tips {
  margin: 14px 0 0;
  padding-left: 18px;
  font-family: var(--hand);
  font-size: 16px;
  line-height: 1.35;
  color: #c6ccd6;
}
.tips li {
  margin-bottom: 6px;
}

main {
  grid-area: main;
  overflow-y: auto;
  padding: 5vh 7vw 8vh;
}
.kicker {
  margin: 0 0 3vh;
  font-family: var(--mono);
  font-size: 13px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--accent);
}
.row-line {
  display: grid;
  grid-template-columns: auto 1fr 112px;
  gap: 22px;
  align-items: center;
  margin-bottom: 3.4vh;
  transition: opacity 250ms;
}
.frame {
  width: 128px;
  aspect-ratio: 16 / 9;
  border-radius: 8px;
  border: 1.5px solid var(--line);
  object-fit: cover;
  opacity: 0.85;
}
.sentence {
  margin: 0;
  font-size: calc(clamp(26px, 3.5vw, 52px) * var(--size));
  line-height: 1.22;
  font-weight: 700;
  letter-spacing: -0.01em;
  text-wrap: pretty;
}
.recording .row-line {
  opacity: 0.42;
}
.recording .row-line.now {
  opacity: 1;
}
.recording .row-line.past {
  opacity: 0.22;
}
.row-line.now .frame {
  border-color: var(--accent);
}
.row-line.lost .sentence {
  color: var(--rec);
}
.row-line.got .frame {
  border-color: var(--good);
}
.verdict {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
.row-line.lost .meta {
  color: var(--rec);
}
.row-line.got .meta {
  color: var(--good);
}

footer {
  grid-area: foot;
  padding: 14px 20px;
  border-top: 1px solid var(--line);
  min-height: 62px;
  display: flex;
  align-items: center;
}
.status {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  color: #c6ccd6;
}
.status.bad {
  color: var(--rec);
}
.sep {
  width: 1px;
  height: 16px;
  background: var(--line);
  margin: 0 8px;
}
.working::before {
  content: "";
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid var(--line);
  border-top-color: var(--accent);
  animation: spin 700ms linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}
.actions {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.actions .status {
  margin-right: auto;
}

.count {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--hand);
  font-size: 38vh;
  color: var(--accent);
  background: rgba(12, 15, 19, 0.72);
  pointer-events: none;
}
</style>
