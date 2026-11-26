<script setup lang="ts">
// The recording booth. You read one part in one take; the server finds each
// sentence in the take and cuts it out. Everything here is reachable from the
// keyboard, because your eyes are on the text and your hands are not on a mouse.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { createFollower, type Follower } from "@sketchcast/core/follow";
import type { Runner } from "./program/program";
import { release, tick } from "./program/runners";
import { useProgram } from "./program/useProgram";
import {
  draftSeconds,
  isIdle,
  Recording,
  type Booth,
  type RecordingCommand,
  type RecordingMessage,
} from "./Recording.program";
import { api } from "./rpc/commands";
import type { LineState, VideoState } from "./types";

interface PartView {
  index: number;
  name: string;
  lines: LineState[];
  recorded: number;
}

const props = defineProps<{ state: VideoState; parts: PartView[]; start: number }>();
const emit = defineEmits<{ close: []; updated: [state: VideoState] }>();

const deviceId = ref(localStorage.getItem("sketchcast-mic") ?? "");
const size = ref(Number(localStorage.getItem("sketchcast-size") ?? 1));

// The level meter and the guide change every frame, so they are refs the meter loop writes, not
// Messages. The loop runs while HoldMic holds the microphone.
const level = ref(0);
const peak = ref(0);
const loudest = ref(0);
// The sentence you are on. It follows your voice: it moves on when you pause after a sentence.
const guide = ref(-1);

// The devices behind the Commands. OpenMic hands the stream it opened to HoldMic.
let opened: MediaStream | undefined;
let held: { stream: MediaStream; audio: AudioContext } | undefined;
let recorder: MediaRecorder | undefined;
let follower: Follower | undefined;
let take: Blob | undefined;

const stopGuide = () => {
  follower = undefined;
  guide.value = -1;
};

type RecordingRunner<Tag extends RecordingCommand["_tag"]> = Runner<
  RecordingMessage,
  Extract<RecordingCommand, { readonly _tag: Tag }>
>;

const openMic: RecordingRunner<"OpenMic"> = async ({ device }, signal) => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(device ? { deviceId: { exact: device } } : {}),
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const devices = (await navigator.mediaDevices.enumerateDevices())
      .filter((each) => each.kind === "audioinput")
      .map((each) => ({ id: each.deviceId, label: each.label }));
    if (signal.aborted) {
      release(stream);
      return undefined;
    }
    if (opened) release(opened);
    opened = stream;
    return { _tag: "OpenedMic", devices };
  } catch {
    return signal.aborted ? undefined : { _tag: "FailedMic" };
  }
};

const holdMic: RecordingRunner<"HoldMic"> = (_command, signal) =>
  new Promise((resolve) => {
    const stream = opened;
    opened = undefined;
    if (!stream) return resolve(undefined);
    const audio = new AudioContext();
    // A browser may start an audio context paused. Without this the meter and the guide hear nothing.
    void audio.resume();
    const analyser = audio.createAnalyser();
    analyser.fftSize = 1024;
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0;
    let lastFrame = performance.now();
    const meter = () => {
      analyser.getByteTimeDomainData(samples);
      let max = 0;
      for (const sample of samples) max = Math.max(max, Math.abs(sample - 128));
      level.value = Math.min(1, max / 110);
      peak.value = Math.max(level.value, peak.value * 0.97);
      loudest.value = Math.max(level.value, loudest.value * 0.999);
      const now = performance.now();
      if (follower) {
        guide.value = follower.step(level.value, Math.min(0.1, (now - lastFrame) / 1000));
      }
      lastFrame = now;
      frame = requestAnimationFrame(meter);
    };
    meter();
    held = { stream, audio };
    signal.addEventListener(
      "abort",
      () => {
        cancelAnimationFrame(frame);
        release(stream);
        void audio.close();
        if (held?.stream === stream) held = undefined;
        resolve(undefined);
      },
      { once: true },
    );
  });

const record: RecordingRunner<"Record"> = ({ expected }, signal) =>
  new Promise((resolve) => {
    const chunks: Blob[] = [];
    let running: MediaRecorder;
    try {
      running = new MediaRecorder(held!.stream);
      running.ondataavailable = (event) => chunks.push(event.data);
      running.onstop = () => {
        take = new Blob(chunks, { type: running.mimeType });
        resolve({ _tag: "Recorded" });
      };
      running.start();
    } catch {
      // The microphone went away between the level check and the take, for example when it was unplugged.
      return resolve({ _tag: "FailedRecorder" });
    }
    recorder = running;
    follower = createFollower([...expected]);
    guide.value = 0;
    signal.addEventListener(
      "abort",
      () => {
        running.ondataavailable = null;
        running.onstop = null;
        if (running.state !== "inactive") running.stop();
        if (recorder === running) recorder = undefined;
        stopGuide();
        resolve(undefined);
      },
      { once: true },
    );
  });

const upload: RecordingRunner<"Upload"> = async ({ part }, signal) => {
  const audio = take;
  take = undefined;
  if (!audio) return { _tag: "FailedUpload", message: "The take is empty. Record it again." };
  try {
    const { results, state } = await api.take(props.state.name, part, audio);
    return signal.aborted ? undefined : { _tag: "Cut", results, state };
  } catch (error) {
    return signal.aborted ? undefined : { _tag: "FailedUpload", message: (error as Error).message };
  }
};

const undo: RecordingRunner<"Undo"> = async ({ part }, signal) => {
  try {
    const state = await api.undo(props.state.name, part);
    return signal.aborted ? undefined : { _tag: "Undone", state };
  } catch (error) {
    return signal.aborted ? undefined : { _tag: "FailedUndo", message: (error as Error).message };
  }
};

/** Plays the voice a sentence has right now: your take after a recording, the draft before. */
const playLine: RecordingRunner<"PlayLine"> = ({ line }, signal) =>
  new Promise((resolve) => {
    const player = new Audio(`/media/${props.state.name}/voice/${line}?t=${Date.now()}`);
    player.addEventListener("ended", () => resolve({ _tag: "EndedLine" }), { once: true });
    signal.addEventListener(
      "abort",
      () => {
        player.pause();
        resolve(undefined);
      },
      { once: true },
    );
    void player.play();
  });

const { model, send } = useProgram(Recording, {
  props: () => ({ start: props.start, parts: props.parts, device: deviceId.value }),
  runners: {
    OpenMic: openMic,
    HoldMic: holdMic,
    ResumeAudio: () => {
      void held?.audio.resume();
      return Promise.resolve(undefined);
    },
    Tick: tick,
    Record: record,
    StopRecorder: () => {
      recorder?.stop();
      recorder = undefined;
      stopGuide();
      return Promise.resolve(undefined);
    },
    Upload: upload,
    Undo: undo,
    Announce: ({ state }) => {
      emit("updated", state);
      return Promise.resolve(undefined);
    },
    PlayLine: playLine,
    Close: () => {
      emit("close");
      return Promise.resolve(undefined);
    },
  },
});

// The class names the styles use for each state of the booth.
const PHASES: { readonly [Tag in Booth["_tag"]]: string } = {
  Ready: "setup",
  CountingDown: "countdown",
  Recording: "recording",
  Cutting: "cutting",
  Review: "review",
  Failed: "error",
};
const booth = computed(() => model.value.booth);
const phase = computed(() => PHASES[booth.value._tag]);
const idle = computed(() => isIdle(booth.value));
const current = computed(() => model.value.part);
const results = computed(() => (booth.value._tag === "Review" ? booth.value.results : []));
const playing = computed(() =>
  model.value.playback._tag === "Playing" ? model.value.playback.position : -1,
);
const ready = computed(() => model.value.mic._tag === "Open");
const elapsed = computed(() => (booth.value._tag === "Recording" ? booth.value.elapsed : 0));

const part = computed(() => props.parts[current.value]!);
const lines = computed(() => part.value.lines);
// How long each sentence takes in the draft voice. It paces the guide and sets the target.
const lengths = computed(() => lines.value.map((line) => draftSeconds(line) + 0.5));
const target = computed(() => Math.round(lengths.value.reduce((sum, length) => sum + length, 0)));
const missed = computed(() => results.value.filter((result) => !result.found).length);
const isLast = computed(() => current.value === props.parts.length - 1);
const takeNumber = computed(
  () =>
    (props.state.takes[current.value] ?? 0) +
    (phase.value === "review" || phase.value === "cutting" ? 0 : 1),
);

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

function resize(step: number) {
  size.value = Math.min(1.6, Math.max(0.6, Math.round((size.value + step) * 10) / 10));
  localStorage.setItem("sketchcast-size", String(size.value));
}

function onKey(event: KeyboardEvent) {
  if ((event.target as HTMLElement).tagName === "SELECT") return;
  const key = event.code;
  if (key === "Space") {
    event.preventDefault();
    send({ _tag: "PressedSpace" });
  } else if (booth.value._tag === "Recording" && (key === "ArrowDown" || key === "ArrowUp")) {
    // The guide is only a guess. Correct it by hand without touching the take.
    event.preventDefault();
    follower?.jump(guide.value + (key === "ArrowDown" ? 1 : -1));
  } else if (!idle.value) {
    return;
  } else if (key === "Escape") send({ _tag: "ClickedClose" });
  else if (key === "ArrowRight") send({ _tag: "ClickedPart", part: current.value + 1 });
  else if (key === "ArrowLeft") send({ _tag: "ClickedPart", part: current.value - 1 });
  else if (key === "KeyL") send({ _tag: "ClickedPlayPart" });
  else if (key === "Enter") send({ _tag: "ClickedKeep" });
  else if (key === "Backspace") send({ _tag: "ClickedDiscard" });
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
  send({ _tag: "PickedMicrophone" });
});

onMounted(() => {
  window.addEventListener("keydown", onKey);
  send({ _tag: "Mounted" });
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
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
          @click="send({ _tag: 'ClickedPart', part: item.index })"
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
      <button class="btn ghost" :disabled="!idle" @click="send({ _tag: 'ClickedClose' })">
        Close <kbd>Esc</kbd>
      </button>
    </header>

    <aside>
      <h3>Microphone</h3>
      <select v-model="deviceId" :disabled="!idle" aria-label="Microphone">
        <option value="">System default</option>
        <option v-for="device in model.devices" :key="device.id" :value="device.id">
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
      <button class="btn" :disabled="!idle" @click="send({ _tag: 'ClickedHearPart' })">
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
            @click="send({ _tag: 'ClickedSentence', position: i })"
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
        <button class="btn" @click="send({ _tag: 'ClickedPlayPart' })">Play the take</button>
        <button class="btn" @click="send({ _tag: 'ClickedDiscard' })">Discard <kbd>⌫</kbd></button>
        <button class="btn accent" @click="send({ _tag: 'ClickedRecord' })">
          Record again <kbd>Space</kbd>
        </button>
        <button class="btn solid" @click="send({ _tag: 'ClickedKeep' })">
          {{ isLast ? "Keep and finish" : "Keep, next part" }} <kbd>↵</kbd>
        </button>
      </div>
      <p v-else-if="booth._tag === 'Failed'" class="status bad">{{ booth.message }}</p>
    </footer>

    <div v-if="booth._tag === 'CountingDown'" class="count" aria-live="assertive">
      {{ booth.count }}
    </div>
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
