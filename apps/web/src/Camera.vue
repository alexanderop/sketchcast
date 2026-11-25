<script setup lang="ts">
// Film yourself for a scene: the camera and the microphone, recorded in the
// browser. Nothing leaves this machine; the file goes into the video's folder.
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";

const emit = defineEmits<{ file: [file: File] }>();
const preview = useTemplateRef<HTMLVideoElement>("preview");
const state = ref<"asking" | "ready" | "recording" | "blocked">("asking");
const seconds = ref(0);
const problem = ref("");
let stream: MediaStream | undefined;
let recorder: MediaRecorder | undefined;
let timer: ReturnType<typeof setInterval> | undefined;
let chunks: Blob[] = [];

onMounted(async () => {
  try {
    // Upright, like a phone, because a filmed scene is almost always for a Short.
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1080 }, height: { ideal: 1920 }, aspectRatio: { ideal: 9 / 16 } },
      audio: true,
    });
    preview.value!.srcObject = stream;
    state.value = "ready";
  } catch (error) {
    state.value = "blocked";
    problem.value = `The browser did not give access to the camera and microphone (${(error as Error).name}). Allow both for this page and open this again.`;
  }
});
onBeforeUnmount(() => {
  clearInterval(timer);
  stream?.getTracks().forEach((track) => track.stop());
});

function start() {
  chunks = [];
  recorder = new MediaRecorder(stream!, {
    mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
      ? "video/webm;codecs=vp9,opus"
      : "video/webm",
  });
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
  recorder.onstop = () =>
    emit("file", new File(chunks, `camera-${Date.now()}.webm`, { type: "video/webm" }));
  recorder.start(250);
  seconds.value = 0;
  timer = setInterval(() => seconds.value++, 1000);
  state.value = "recording";
}
function stop() {
  clearInterval(timer);
  recorder?.stop();
  state.value = "ready";
}
</script>

<template>
  <div class="camera">
    <video ref="preview" autoplay muted playsinline />
    <p v-if="problem" class="problem">{{ problem }}</p>
    <button v-if="state === 'ready'" type="button" class="go" @click="start">
      ● Start filming
    </button>
    <button v-if="state === 'recording'" type="button" class="go on" @click="stop">
      ■ Stop and use it · {{ seconds }} s
    </button>
    <small v-if="state === 'asking'">Waiting for the camera…</small>
    <small v-else-if="!problem"
      >Say your sentences to the camera. When you stop, the footage becomes this scene and keeps its
      own sound.</small
    >
  </div>
</template>

<style scoped>
.camera {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 10px;
}
video {
  display: block;
  width: 100%;
  max-height: 300px;
  border-radius: 8px;
  background: #000;
  object-fit: contain;
  transform: scaleX(-1);
}
.go {
  padding: 8px 12px;
  border: 1.5px solid var(--rec);
  border-radius: 9px;
  background: transparent;
  color: var(--rec);
  font-weight: 700;
  cursor: pointer;
}
.go.on {
  background: var(--rec);
  color: #fff;
}
.problem {
  margin: 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: #331a20;
  color: #ffb3bd;
  font-size: 13px;
}
small {
  font-size: 12px;
  color: var(--dim);
}
</style>
