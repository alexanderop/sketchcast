<script setup lang="ts">
// Film yourself for a scene: the camera and the microphone, recorded in the
// browser. Nothing leaves this machine; the file goes into the video's folder.
import { computed, onMounted, useTemplateRef } from "vue";
import { Filming, type FilmingCommand, type FilmingMessage } from "./Filming.program";
import type { Runner } from "./program/program";
import { release, tick } from "./program/runners";
import { useProgram } from "./program/useProgram";

const emit = defineEmits<{ file: [file: File] }>();
const preview = useTemplateRef<HTMLVideoElement>("preview");

// The devices behind the Commands. OpenCamera hands the stream it opened to HoldCamera.
let opened: MediaStream | undefined;
let held: MediaStream | undefined;
let recorder: MediaRecorder | undefined;
let footage: File | undefined;

type FilmingRunner<Tag extends FilmingCommand["_tag"]> = Runner<
  FilmingMessage,
  Extract<FilmingCommand, { readonly _tag: Tag }>
>;

const openCamera: FilmingRunner<"OpenCamera"> = async (_command, signal) => {
  try {
    // Upright, like a phone, because a filmed scene is almost always for a Short.
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1080 }, height: { ideal: 1920 }, aspectRatio: { ideal: 9 / 16 } },
      audio: true,
    });
    if (signal.aborted) {
      release(stream);
      return undefined;
    }
    if (opened) release(opened);
    opened = stream;
    return { _tag: "OpenedCamera" };
  } catch (error) {
    return signal.aborted ? undefined : { _tag: "FailedCamera", reason: (error as Error).name };
  }
};

const holdCamera: FilmingRunner<"HoldCamera"> = (_command, signal) =>
  new Promise((resolve) => {
    const stream = opened;
    opened = undefined;
    if (!stream) return resolve(undefined);
    held = stream;
    if (preview.value) preview.value.srcObject = stream;
    signal.addEventListener(
      "abort",
      () => {
        release(stream);
        if (preview.value?.srcObject === stream) preview.value.srcObject = null;
        if (held === stream) held = undefined;
        resolve(undefined);
      },
      { once: true },
    );
  });

const record: FilmingRunner<"Record"> = (_command, signal) =>
  new Promise((resolve) => {
    const chunks: Blob[] = [];
    let running: MediaRecorder;
    try {
      running = new MediaRecorder(held!, {
        mimeType: MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : "video/webm",
      });
      running.ondataavailable = (event) => event.data.size && chunks.push(event.data);
      running.onstop = () => {
        footage = new File(chunks, `camera-${Date.now()}.webm`, { type: "video/webm" });
        resolve({ _tag: "Filmed" });
      };
      running.start(250);
    } catch (error) {
      return resolve({ _tag: "FailedRecorder", reason: (error as Error).name });
    }
    recorder = running;
    // Closing the camera while filming drops the footage: nothing is handed over.
    signal.addEventListener(
      "abort",
      () => {
        running.ondataavailable = null;
        running.onstop = null;
        if (running.state !== "inactive") running.stop();
        if (recorder === running) recorder = undefined;
        resolve(undefined);
      },
      { once: true },
    );
  });

const { model, send } = useProgram(Filming, {
  props: () => undefined,
  runners: {
    OpenCamera: openCamera,
    HoldCamera: holdCamera,
    Record: record,
    StopRecorder: () => {
      recorder?.stop();
      recorder = undefined;
      return Promise.resolve(undefined);
    },
    Tick: tick,
    HandOver: () => {
      if (footage) emit("file", footage);
      footage = undefined;
      return Promise.resolve(undefined);
    },
  },
});

const seconds = computed(() =>
  model.value._tag === "Recording" ? Math.floor(model.value.elapsed) : 0,
);

onMounted(() => send({ _tag: "Mounted" }));
</script>

<template>
  <div class="camera">
    <video ref="preview" autoplay muted playsinline />
    <p v-if="model._tag === 'Failed'" class="problem">{{ model.message }}</p>
    <button
      v-if="model._tag === 'Ready'"
      type="button"
      class="go"
      @click="send({ _tag: 'ClickedStart' })"
    >
      ● Start filming
    </button>
    <button
      v-if="model._tag === 'Recording'"
      type="button"
      class="go on"
      @click="send({ _tag: 'ClickedStop' })"
    >
      ■ Stop and use it · {{ seconds }} s
    </button>
    <small v-if="model._tag === 'Asking'">Waiting for the camera…</small>
    <small v-else-if="model._tag !== 'Failed'"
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
