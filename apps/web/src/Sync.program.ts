import { videoToOpen } from "./App.logic";
import { defineProgram, interrupt, type Step } from "./program/program";
import type { Ticked } from "./program/runners";
import type { DraftStage, Peaks, VideoState, ViewCommand } from "./types";

// Keeping the editor in step with the server and the agent: which video opens first and which
// one is remembered, a change an agent in a terminal made to the script on disk, the waveforms
// of the voice, and the agent steering the editor that has its video open.

export interface SyncModel {
  // A version check, or the load after it, is going. The next check waits for it.
  readonly checking: boolean;
  readonly peaks: ReadonlyArray<Peaks>;
}

export type SyncMessage =
  | { readonly _tag: "Mounted" }
  | Ticked
  | { readonly _tag: "FoundVersion"; readonly name: string; readonly version: number }
  | { readonly _tag: "FailedCheck" }
  | { readonly _tag: "LoadedChange"; readonly state: VideoState }
  | { readonly _tag: "ListedVideos"; readonly names: ReadonlyArray<string> }
  | {
      readonly _tag: "RecalledVideo";
      readonly names: ReadonlyArray<string>;
      readonly remembered: string | null;
    }
  | { readonly _tag: "OpenedVideo"; readonly name: string }
  // A voice file of the open video may have changed.
  | { readonly _tag: "ChangedVoice" }
  | { readonly _tag: "LoadedPeaks"; readonly name: string; readonly peaks: ReadonlyArray<Peaks> }
  | { readonly _tag: "FailedPeaks" }
  | { readonly _tag: "Viewed"; readonly view: ViewCommand };

export type SyncCommand =
  | { readonly _tag: "Tick"; readonly ms: number }
  // Asks for the list of videos again, while the server has not answered yet.
  | { readonly _tag: "RefreshVideos" }
  | { readonly _tag: "CheckVersion"; readonly name: string }
  | { readonly _tag: "LoadChange"; readonly name: string }
  // Shows the state from disk; it replaces the draft.
  | { readonly _tag: "Adopt"; readonly state: VideoState }
  // Reads which video was open last time.
  | { readonly _tag: "RecallVideo"; readonly names: ReadonlyArray<string> }
  | { readonly _tag: "OpenVideo"; readonly name: string }
  | { readonly _tag: "Remember"; readonly name: string }
  // Streams what the agent asks this editor to show, until another video opens.
  | { readonly _tag: "WatchView"; readonly name: string }
  | { readonly _tag: "ReadPeaks"; readonly name: string }
  | { readonly _tag: "ShowScene"; readonly scene: number; readonly play: boolean }
  | {
      readonly _tag: "ReportStage";
      readonly stage: DraftStage;
      readonly note?: string | undefined;
    };

export interface SyncProps {
  // The open video and the version of its script the editor shows.
  readonly name: string | undefined;
  readonly version: number | undefined;
  // The list of videos could not be loaded.
  readonly unreachable: boolean;
  // A change on disk is not picked up while you are mid-edit, a job runs or the agent works.
  readonly unsaved: boolean;
  readonly busy: boolean;
  readonly agentWorking: boolean;
  readonly sceneCount: number;
  readonly playing: boolean;
}

type SyncStep = Step<SyncModel, SyncCommand>;

const tick: SyncCommand = { _tag: "Tick", ms: 2000 };
const settled = (model: SyncModel): SyncModel => ({ ...model, checking: false });

const ticked = (model: SyncModel, props: SyncProps): SyncStep => {
  // Opened before the server was up: keep asking for the videos until it answers.
  if (!props.name && props.unreachable) return [model, tick, { _tag: "RefreshVideos" }];
  if (!props.name || props.unsaved || props.busy || props.agentWorking || model.checking)
    return [model, tick];
  return [{ ...model, checking: true }, tick, { _tag: "CheckVersion", name: props.name }];
};

const viewed = (model: SyncModel, view: ViewCommand, props: SyncProps): SyncStep => {
  if (view.type === "stage")
    return [model, { _tag: "ReportStage", stage: view.stage, note: view.note }];
  return [
    model,
    {
      _tag: "ShowScene",
      scene: Math.min(view.scene, props.sceneCount - 1),
      play: view.type === "playFrom" && !props.playing,
    },
  ];
};

export const Sync = defineProgram<SyncModel, SyncMessage, SyncCommand, SyncProps>({
  init: () => ({ checking: false, peaks: [] }),
  latestOnly: ["Tick", "CheckVersion", "LoadChange", "RecallVideo", "WatchView", "ReadPeaks"],
  update: (model, message, props) => {
    switch (message._tag) {
      case "Mounted":
        return [model, tick];
      case "Ticked":
        return ticked(model, props);
      case "FoundVersion":
        if (message.name !== props.name || message.version === props.version)
          return [settled(model)];
        return [model, { _tag: "LoadChange", name: message.name }];
      case "FailedCheck":
        return [settled(model)];
      case "LoadedChange":
        return message.state.name === props.name
          ? [settled(model), { _tag: "Adopt", state: message.state }]
          : [settled(model)];
      case "ListedVideos":
        return props.name || props.busy
          ? [model]
          : [model, { _tag: "RecallVideo", names: message.names }];
      case "RecalledVideo": {
        if (props.name || props.busy) return [model];
        const first = videoToOpen(message.names, message.remembered);
        return first ? [model, { _tag: "OpenVideo", name: first }] : [model];
      }
      case "OpenedVideo":
        // A check of the video before is for a state that is no longer shown.
        return [
          settled(model),
          interrupt("CheckVersion"),
          interrupt("LoadChange"),
          { _tag: "Remember", name: message.name },
          { _tag: "WatchView", name: message.name },
        ];
      case "ChangedVoice":
        return props.name ? [model, { _tag: "ReadPeaks", name: props.name }] : [model];
      case "LoadedPeaks":
        return message.name === props.name ? [{ ...model, peaks: message.peaks }] : [model];
      case "FailedPeaks":
        return [model];
      case "Viewed":
        return viewed(model, message.view, props);
    }
  },
});
