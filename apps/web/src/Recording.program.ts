import { defineProgram, interrupt, type Step } from "./program/program";
import type { LineState, TakeResult, VideoState } from "./types";

// Recording one part in one take in the teleprompter: open the microphone, count in, record,
// let the server cut the take into sentences, then listen, keep, discard or record again.

type Line = Pick<LineState, "index" | "source" | "say" | "seconds">;

export interface Microphone {
  readonly id: string;
  readonly label: string;
}

// What the booth is doing. Ready, Review and Failed wait for you; the others run on their own.
export type Booth =
  | { readonly _tag: "Ready" }
  | { readonly _tag: "CountingDown"; readonly count: number }
  | { readonly _tag: "Recording"; readonly elapsed: number }
  | { readonly _tag: "Cutting" }
  | { readonly _tag: "Review"; readonly results: ReadonlyArray<TakeResult> }
  | { readonly _tag: "Failed"; readonly message: string };

// Asking: the browser has not answered yet. With `thenRecord`, the take starts once it has.
type Mic =
  | { readonly _tag: "Asking"; readonly thenRecord: boolean }
  | { readonly _tag: "Open" }
  | { readonly _tag: "Missing" };

// Through: the part plays on, sentence after sentence.
type Playback =
  | { readonly _tag: "Silent" }
  | { readonly _tag: "Playing"; readonly position: number; readonly through: boolean };

export interface RecordingModel {
  readonly part: number;
  readonly mic: Mic;
  readonly devices: ReadonlyArray<Microphone>;
  readonly booth: Booth;
  readonly playback: Playback;
}

export type RecordingMessage =
  | { readonly _tag: "Mounted" }
  | { readonly _tag: "PickedMicrophone" }
  | { readonly _tag: "OpenedMic"; readonly devices: ReadonlyArray<Microphone> }
  | { readonly _tag: "FailedMic" }
  | { readonly _tag: "PressedSpace" }
  | { readonly _tag: "ClickedRecord" }
  | { readonly _tag: "Ticked"; readonly seconds: number }
  | { readonly _tag: "FailedRecorder" }
  | { readonly _tag: "Recorded" }
  | {
      readonly _tag: "Cut";
      readonly results: ReadonlyArray<TakeResult>;
      readonly state: VideoState;
    }
  | { readonly _tag: "FailedUpload"; readonly message: string }
  | { readonly _tag: "ClickedDiscard" }
  | { readonly _tag: "Undone"; readonly state: VideoState }
  | { readonly _tag: "FailedUndo"; readonly message: string }
  | { readonly _tag: "ClickedPart"; readonly part: number }
  | { readonly _tag: "ClickedKeep" }
  | { readonly _tag: "ClickedClose" }
  // The button that plays the whole part, or stops it.
  | { readonly _tag: "ClickedHearPart" }
  // L, or "Play the take": the part from its first sentence.
  | { readonly _tag: "ClickedPlayPart" }
  | { readonly _tag: "ClickedSentence"; readonly position: number }
  | { readonly _tag: "EndedLine" };

export type RecordingCommand =
  | { readonly _tag: "OpenMic"; readonly device: string }
  // Keeps the microphone open and the level meter running until it is interrupted.
  | { readonly _tag: "HoldMic" }
  // A browser may start audio paused until a key is pressed.
  | { readonly _tag: "ResumeAudio" }
  | { readonly _tag: "Tick"; readonly ms: number }
  // Records until StopRecorder, with what the draft voice needs per sentence to guide you.
  | { readonly _tag: "Record"; readonly expected: ReadonlyArray<number> }
  | { readonly _tag: "StopRecorder" }
  | { readonly _tag: "Upload"; readonly part: number }
  | { readonly _tag: "Undo"; readonly part: number }
  | { readonly _tag: "Announce"; readonly state: VideoState }
  | { readonly _tag: "PlayLine"; readonly line: number }
  | { readonly _tag: "Close" };

export interface RecordingProps {
  readonly start: number;
  readonly parts: ReadonlyArray<{ readonly lines: ReadonlyArray<Line> }>;
  // The microphone picked in the list; empty for the system default.
  readonly device: string;
}

type RecordingStep = Step<RecordingModel, RecordingCommand>;

export const MIC_BLOCKED =
  "The browser could not open a microphone. Allow microphone access for this page in the address bar, then press Space.";
export const MIC_LOST =
  "The microphone stopped working. Check that it is connected, then press Space to try again.";
const COUNT_MS = 650;
const ELAPSED_MS = 100;

const READY: Booth = { _tag: "Ready" };
const SILENT: Playback = { _tag: "Silent" };
const close: RecordingCommand = { _tag: "Close" };

/** How long a sentence takes in the draft voice, in seconds. */
export const draftSeconds = (line: Pick<LineState, "say" | "seconds">) =>
  line.seconds || line.say.split(/\s+/).length / 2.7;

/** The booth waits for you, so you can move, listen and start a take. */
export const isIdle = (booth: Booth) =>
  booth._tag === "Ready" || booth._tag === "Review" || booth._tag === "Failed";

const linesOf = (props: RecordingProps, part: number) => props.parts[part]?.lines ?? [];

const silence = (model: RecordingModel): RecordingStep => [
  { ...model, playback: SILENT },
  interrupt("PlayLine"),
];

// A part stops at its end, and at the first sentence that has no voice yet.
const playFrom = (
  model: RecordingModel,
  props: RecordingProps,
  position: number,
  through: boolean,
): RecordingStep => {
  const line = linesOf(props, model.part)[position];
  if (!line || line.source === "none") return silence(model);
  return [
    { ...model, playback: { _tag: "Playing", position, through } },
    { _tag: "PlayLine", line: line.index },
  ];
};

const startTake = (model: RecordingModel, props: RecordingProps): RecordingStep => {
  if (model.mic._tag === "Asking") return [{ ...model, mic: { _tag: "Asking", thenRecord: true } }];
  if (model.mic._tag === "Missing")
    return [
      { ...model, mic: { _tag: "Asking", thenRecord: true } },
      { _tag: "OpenMic", device: props.device },
    ];
  return [
    { ...model, booth: { _tag: "CountingDown", count: 3 }, playback: SILENT },
    interrupt("PlayLine"),
    { _tag: "ResumeAudio" },
    { _tag: "Tick", ms: COUNT_MS },
  ];
};

const goTo = (model: RecordingModel, props: RecordingProps, part: number): RecordingStep => {
  if (part < 0 || part >= props.parts.length) return [model];
  return silence({ ...model, part, booth: READY });
};

const tick = (model: RecordingModel, props: RecordingProps, seconds: number): RecordingStep => {
  const { booth } = model;
  if (booth._tag === "Recording")
    return [
      { ...model, booth: { _tag: "Recording", elapsed: booth.elapsed + seconds } },
      { _tag: "Tick", ms: ELAPSED_MS },
    ];
  if (booth._tag !== "CountingDown") return [model];
  if (booth.count > 1)
    return [
      { ...model, booth: { _tag: "CountingDown", count: booth.count - 1 } },
      { _tag: "Tick", ms: COUNT_MS },
    ];
  return [
    { ...model, booth: { _tag: "Recording", elapsed: 0 } },
    { _tag: "Record", expected: linesOf(props, model.part).map(draftSeconds) },
    { _tag: "Tick", ms: ELAPSED_MS },
  ];
};

export const Recording = defineProgram<
  RecordingModel,
  RecordingMessage,
  RecordingCommand,
  RecordingProps
>({
  init: (props) => ({
    part: props.start,
    mic: { _tag: "Asking", thenRecord: false },
    devices: [],
    booth: READY,
    playback: SILENT,
  }),
  latestOnly: ["OpenMic", "HoldMic", "Tick", "Record", "PlayLine"],
  update: (model, message, props) => {
    const idle = isIdle(model.booth);
    switch (message._tag) {
      case "Mounted":
        return [model, { _tag: "OpenMic", device: props.device }];
      case "PickedMicrophone":
        if (!idle) return [model];
        return [
          { ...model, mic: { _tag: "Asking", thenRecord: false } },
          interrupt("HoldMic"),
          { _tag: "OpenMic", device: props.device },
        ];
      case "OpenedMic": {
        if (model.mic._tag !== "Asking") return [model];
        const opened: RecordingModel = {
          ...model,
          mic: { _tag: "Open" },
          devices: message.devices,
          booth: model.booth._tag === "Failed" ? READY : model.booth,
        };
        const [next, ...commands] =
          model.mic.thenRecord && isIdle(opened.booth) ? startTake(opened, props) : [opened];
        return [next, { _tag: "HoldMic" }, ...commands];
      }
      case "FailedMic":
        if (model.mic._tag !== "Asking") return [model];
        return [
          { ...model, mic: { _tag: "Missing" }, booth: { _tag: "Failed", message: MIC_BLOCKED } },
        ];
      case "PressedSpace":
        if (model.booth._tag === "Recording")
          return [
            { ...model, booth: { _tag: "Cutting" } },
            interrupt("Tick"),
            { _tag: "StopRecorder" },
          ];
        return idle ? startTake(model, props) : [model];
      case "ClickedRecord":
        return idle ? startTake(model, props) : [model];
      case "Ticked":
        return tick(model, props, message.seconds);
      case "FailedRecorder":
        if (model.booth._tag !== "Recording") return [model];
        return [
          { ...model, mic: { _tag: "Missing" }, booth: { _tag: "Failed", message: MIC_LOST } },
          interrupt("Tick"),
          interrupt("HoldMic"),
        ];
      case "Recorded":
        return model.booth._tag === "Cutting"
          ? [model, { _tag: "Upload", part: model.part }]
          : [model];
      case "Cut":
        if (model.booth._tag !== "Cutting") return [model];
        return [
          { ...model, booth: { _tag: "Review", results: message.results } },
          { _tag: "Announce", state: message.state },
        ];
      case "FailedUpload":
        if (model.booth._tag !== "Cutting") return [model];
        return [{ ...model, booth: { _tag: "Failed", message: message.message } }];
      case "ClickedDiscard": {
        if (model.booth._tag !== "Review") return [model];
        const [next, ...commands] = silence(model);
        return [next, ...commands, { _tag: "Undo", part: model.part }];
      }
      case "Undone":
        return [
          idle ? { ...model, booth: READY } : model,
          { _tag: "Announce", state: message.state },
        ];
      case "FailedUndo":
        return idle ? [{ ...model, booth: { _tag: "Failed", message: message.message } }] : [model];
      case "ClickedPart":
        return idle ? goTo(model, props, message.part) : [model];
      case "ClickedKeep":
        if (model.booth._tag !== "Review") return [model];
        return model.part === props.parts.length - 1
          ? [model, close]
          : goTo(model, props, model.part + 1);
      case "ClickedClose":
        return idle ? [model, close] : [model];
      case "ClickedHearPart":
        if (!idle) return [model];
        return model.playback._tag === "Playing" ? silence(model) : playFrom(model, props, 0, true);
      case "ClickedPlayPart":
        return idle ? playFrom(model, props, 0, true) : [model];
      case "ClickedSentence":
        if (model.booth._tag !== "Review") return [model];
        return model.playback._tag === "Playing" && model.playback.position === message.position
          ? silence(model)
          : playFrom(model, props, message.position, false);
      case "EndedLine": {
        const { playback } = model;
        if (playback._tag !== "Playing") return [model];
        return playback.through
          ? playFrom(model, props, playback.position + 1, true)
          : [{ ...model, playback: SILENT }];
      }
    }
  },
});
