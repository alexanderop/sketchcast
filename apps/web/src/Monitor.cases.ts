import { Component } from "@effect/ui";
import { Case } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import type { DraftVideo } from "./domain/Draft.ts";
import type { Program } from "./domain/State.ts";
import { BuildProgram, MonitorMessage, MonitorNoDeps, type MonitorProps } from "./Monitor.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";

// A tiny page that speaks the program's protocol (`packages/core/src/program.ts`): it keeps its own
// clock, reports the time on each animation frame while it plays, reports clicks, double-clicks
// and keys, and keeps every message it got in `window.__received` for a test to read.
export const fakeProgram = (title: string, total = 10): Program => ({
  html: `<!doctype html><html><body style="margin:0;background:#11151b;color:#e8ecf2;font:48px system-ui;height:100vh">
<h1 data-edit="text" style="position:absolute;inset:25% 10%;margin:0;display:grid;place-items:center">${title}</h1>
<p id="clock" style="position:absolute;bottom:8px;right:16px;margin:0;font:20px monospace">0.00</p>
<script>
  const total = ${total};
  let time = 0, playing = false, last = 0;
  window.__received = [];
  const tell = (message) => parent.postMessage({ source: "sketchcast", ...message }, "*");
  const show = () => { document.getElementById("clock").textContent = time.toFixed(2); };
  function frame(now) {
    if (!playing) return;
    time = Math.min(total, time + (now - last) / 1000);
    last = now;
    show();
    tell({ type: "time", time });
    if (time >= total) return pause();
    requestAnimationFrame(frame);
  }
  function pause() { playing = false; tell({ type: "playing", playing: false }); }
  addEventListener("message", ({ data }) => {
    window.__received.push(data);
    if (data.type === "play") { playing = true; last = performance.now(); requestAnimationFrame(frame); tell({ type: "playing", playing: true }); }
    if (data.type === "pause") pause();
    if (data.type === "seek") { time = Math.min(total, Math.max(0, data.time)); show(); }
    if (data.type === "sync") tell({ type: "synced" });
  });
  function report(type, event) {
    if (playing) return;
    const target = event.target.closest("[data-edit]");
    const box = target && target.getBoundingClientRect();
    tell({ type, scene: 1, edit: target ? target.dataset.edit : undefined, alt: event.altKey,
      box: box && { left: box.left, top: box.top, width: box.width, height: box.height }, size: 24 });
  }
  addEventListener("click", (event) => report("click", event));
  addEventListener("dblclick", (event) => report("dblclick", event));
  addEventListener("keydown", (event) => tell({ type: "key", key: event.key, code: event.code,
    shiftKey: event.shiftKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey, altKey: event.altKey }));
  tell({ type: "ready", total });
</script></body></html>`,
  total,
  scenes: [
    { start: 0, duration: total / 2, type: "shot" },
    { start: total / 2, duration: total / 2, type: "statement" },
  ],
  clips: [],
});

export const caseVideo: DraftVideo = {
  title: "Workbench",
  parts: [
    {
      name: "Part",
      scenes: [
        { type: "shot", say: "One.", file: "docs.png", focus: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 } },
        { type: "statement", say: "Two.", text: "Hello monitor" },
      ],
    },
  ],
};

export const caseProps: MonitorProps = {
  name: "workbench",
  video: caseVideo,
  time: 2,
  playing: false,
  selectedScene: 1,
  tall: false,
  voice: "",
};

// The build answers with the fake page at once, or fails.
const builds = BuildProgram.toLayer(({ draft }) =>
  Effect.succeed(
    MonitorMessage.SucceededBuildProgram({
      program: fakeProgram(draft.parts[0]?.scenes[1]?.text as string),
    }),
  ),
);
// The real server builds the saved script of a real video, so the frames play a real program.
// Needs the editor's server behind the dev server's proxy.
const server = BuildProgram.toLayer(
  Effect.gen(function* () {
    const client = yield* EditorClient;
    return ({ name, format }) =>
      client.buildProgram({ name, format }).pipe(
        Effect.match({
          onSuccess: (program) => MonitorMessage.SucceededBuildProgram({ program }),
          onFailure: ({ message }) => MonitorMessage.FailedBuildProgram({ message }),
        }),
      );
  }),
).pipe(Layer.provide(EditorClient.layerBrowser));
const fails = BuildProgram.toLayer(() =>
  Effect.succeed(MonitorMessage.FailedBuildProgram({ message: "Scene 2 needs a sentence" })),
);

// The guides are remembered in a store of this case only.
const MonitorCase = MonitorNoDeps.pipe(
  Component.provide(WritePreference.layer.pipe(Layer.provide(Preferences.layerMemory()))),
);

// Each case is at /__workbench/Monitor/<key> while `pnpm exec vp dev` runs.
export const MonitorCases = Case.make(MonitorCase, {
  paused: { props: caseProps, layer: builds },
  server: { props: { ...caseProps, name: "elm-architecture-in-vue" }, layer: server },
  playing: { props: { ...caseProps, playing: true }, layer: builds },
  tall: { props: { ...caseProps, tall: true }, layer: builds },
  guides: { props: { ...caseProps, initialGuides: "grid" }, layer: builds },
  tallGuides: { props: { ...caseProps, tall: true, initialGuides: "safe" }, layer: builds },
  failed: { props: caseProps, layer: fails },
  tooltip: {
    props: caseProps,
    layer: builds,
    messages: [MonitorMessage.RequestedOpenTip({ key: "play" })],
  },
  editing: {
    props: caseProps,
    layer: builds,
    messages: [
      MonitorMessage.DoubleClickedPicture({
        scene: 1,
        edit: "text",
        box: { left: 300, top: 180, width: 220, height: 50 },
        size: 24,
        screen: { width: 800, height: 450 },
      }),
    ],
  },
  zooming: {
    props: { ...caseProps, selectedScene: 0 },
    layer: builds,
    messages: [MonitorMessage.ClickedPicture({ scene: 0, edit: "focus", alt: false })],
  },
});
