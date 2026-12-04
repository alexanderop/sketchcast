import { Component } from "@effect/ui";
import { Case } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import type { PartView } from "./domain/Editor.ts";
import type { LineState, TakeResult, VideoState } from "./domain/State.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences } from "./services/Preferences.ts";
import { Studio } from "./Studio.ts";
import {
  MIC_BLOCKED,
  teleprompterLayer,
  TeleprompterNoDeps,
  type TeleprompterModel,
  type TeleprompterProps,
} from "./Teleprompter.ts";

const line = (
  index: number,
  part: number,
  say: string,
  fields: Partial<LineState> = {},
): LineState => ({
  index,
  part,
  scene: index,
  say,
  source: "ai",
  seconds: 3,
  start: index * 3,
  hasAi: true,
  hasRecorded: false,
  ...fields,
});

const lines: ReadonlyArray<LineState> = [
  line(0, 0, "Vue 3.6 ships a new way to render without a virtual DOM."),
  line(1, 0, "It is called Vapor mode, and you turn it on per component.", {
    source: "recorded",
    hasRecorded: true,
  }),
  line(2, 0, "Your templates stay the same. Only the output changes."),
  line(3, 1, "So how much faster is it?"),
  line(4, 1, "I measured a list of ten thousand rows.", { source: "none", hasAi: false }),
];

const partOf = (index: number, name: string, recorded: number): PartView => {
  const own = lines.filter((each) => each.part === index);
  return {
    index,
    name,
    first: own[0]!.scene,
    scenes: [],
    lines: own,
    recorded,
    seconds: own.reduce((sum, each) => sum + each.seconds, 0),
  };
};

export const parts: ReadonlyArray<PartView> = [
  partOf(0, "The problem", 1),
  partOf(1, "The numbers", 0),
];

export const state: VideoState = {
  name: "vapor",
  video: {
    title: "Vapor mode",
    parts: [
      { name: "The problem", scenes: [] },
      { name: "The numbers", scenes: [] },
    ],
  },
  problems: [],
  advice: [],
  clips: [],
  shots: [],
  images: [],
  lines,
  scenes: [],
  total: 15,
  stale: false,
  stills: 0,
  takes: [1, 0],
  undo: [true, false],
  history: { undo: 0, redo: 0 },
  version: 1,
  starts: [],
  rendered: 0,
} as unknown as VideoState;

export const props: TeleprompterProps = {
  state,
  parts,
  start: 0,
  initialMic: "",
  initialSize: 1,
};

export const results: ReadonlyArray<TakeResult> = [
  { say: lines[0]!.say, found: true, seconds: 3.4 },
  { say: lines[1]!.say, found: false },
  { say: lines[2]!.say, found: true, seconds: 2.9 },
];

export const microphones = [
  { id: "usb", label: "USB microphone" },
  { id: "built-in", label: "MacBook Pro Microphone" },
];

const model = (fields: Partial<TeleprompterModel>): TeleprompterModel => ({
  part: 0,
  device: "",
  camera: false,
  size: 1,
  take: 1,
  mic: { _tag: "Open" },
  devices: microphones,
  booth: { _tag: "Ready" },
  playback: { _tag: "Silent" },
  guide: -1,
  loudness: "good",
  ...fields,
});

// A voice that rises and falls, so the meter moves while you look at it.
const breathing = Stream.tick("50 millis").pipe(
  Stream.mapAccum(
    () => 0,
    (frame: number) => [frame + 1, [0.45 + 0.35 * Math.abs(Math.sin(frame / 6))]] as const,
  ),
);

// The workbench has no microphone and no server: a booth that hears a steady voice, keeps every
// take and answers every upload with `results`.
const TeleprompterBench = TeleprompterNoDeps.pipe(
  Component.provide(
    teleprompterLayer(
      Studio.layerTest({ hold: () => Effect.succeed(microphones), levels: breathing }),
      EditorClient.layerTest({
        uploadTake: () => Effect.succeed({ results, state }),
        undoTake: () => Effect.succeed(state),
      }),
      Preferences.layerMemory(),
    ),
  ),
);

// Each case is at /__workbench/Teleprompter/<key> while `pnpm exec vp dev` runs. The count-in
// and the recording clock run on, as they do in the booth.
export const TeleprompterCases = Case.make(TeleprompterBench, {
  ready: { props, model: model({}) },
  countingIn: { props, model: model({ booth: { _tag: "CountingDown", count: 3 } }) },
  recording: {
    props,
    model: model({ booth: { _tag: "Recording", elapsed: 4.2 }, guide: 1 }),
  },
  uploading: { props, model: model({ booth: { _tag: "Cutting" } }) },
  resultWithProblem: {
    props,
    model: model({ booth: { _tag: "Review", results } }),
  },
  failed: {
    props,
    model: model({
      mic: { _tag: "Missing" },
      devices: [],
      booth: { _tag: "Failed", message: MIC_BLOCKED },
    }),
  },
});
