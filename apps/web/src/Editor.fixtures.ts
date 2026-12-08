// What the editor's tests start from: remembered preferences, a video as the server has it, and
// the Model with that video open. Only tests import this file.
import { Command, Component } from "@effect/ui";
import type { Steps } from "@effect/ui/testing";

import type { EditorModel, EditorProps } from "./Editor.def.ts";
import { initialModel } from "./Editor.ts";
import { AppRoute } from "./routes.ts";
import { draftOf } from "./domain/Draft.ts";
import type { Program, VideoState, VoiceSource } from "./domain/State.ts";
import { WritePreference } from "./services/Preferences.ts";

export const props: EditorProps = {
  // The address of a video: the plain address is the library, which opens none.
  route: AppRoute.Video({ params: { name: "vapor" }, search: { scene: 1 } }),
  initialPreferences: {
    tab: "edit",
    sceneListWidth: null,
    inspectorWidth: null,
    timelineHeight: null,
    zoom: 22,
    teleprompterSize: 1,
    mic: "",
    camera: false,
    chatModel: "opus",
    lastVideo: null,
    // The tour is seen, so it does not start in every test.
    tourSeen: true,
    itemsOpen: true,
    guides: "off",
    snap: true,
    chatLevels: {},
    draftPhases: {},
  },
};

const SECONDS = 4;

/**
 * A video as the server has it. `parts` lists, per part, the voice of each of its scenes, one
 * sentence per scene and four seconds each.
 */
export const stateOf = (
  name = "vapor",
  parts: ReadonlyArray<ReadonlyArray<VoiceSource>> = [
    ["none", "none"],
    ["none", "none"],
  ],
  extra: Partial<VideoState> = {},
): VideoState => {
  const scenes = parts.flatMap((sources, part) =>
    sources.map((source, at) => ({ part, at, source })),
  );
  return {
    name,
    video: {
      title: `Video ${name}`,
      parts: parts.map((sources, part) => ({
        name: `Part ${part + 1}`,
        scenes: sources.map((_, at) => ({
          type: "statement" as const,
          text: `Scene ${part + 1}.${at + 1}`,
          say: `Sentence ${part + 1}.${at + 1}.`,
        })),
      })),
    },
    problems: [],
    advice: [],
    clips: ["demo.webm"],
    shots: ["release.png"],
    images: [],
    lines: scenes.map(({ part, at, source }, index) => ({
      index,
      part,
      scene: index,
      say: `Sentence ${part + 1}.${at + 1}.`,
      source,
      seconds: SECONDS,
      start: index * SECONDS,
      hasAi: source !== "none",
      hasRecorded: source === "recorded",
    })),
    scenes: scenes.map((_, index) => ({
      type: "statement",
      start: index * SECONDS,
      seconds: SECONDS,
    })),
    total: scenes.length * SECONDS,
    stale: false,
    stills: 0,
    takes: parts.map(() => 0),
    undo: parts.map(() => false),
    history: { undo: 0, redo: 0 },
    version: 3,
    starts: [],
    rendered: 0,
    ...extra,
  };
};

/** The picture the monitor built for a state: each scene where the state says it starts. */
export const programOf = (state: VideoState): Program => ({
  html: "",
  total: state.total,
  scenes: state.scenes.map((scene) => ({
    start: scene.start,
    duration: scene.seconds,
    type: scene.type,
  })),
  clips: [],
});

export const closed: EditorModel = initialModel(props);

/** The editor with `state` open and its draft as saved. */
export const opened = (state: VideoState = stateOf(), patch: Partial<EditorModel> = {}) => ({
  ...closed,
  state,
  draft: draftOf(state.video),
  lastVideo: state.name,
  route: AppRoute.Video({ params: { name: state.name }, search: { scene: 1 } }),
  ...patch,
});

/** Settles every preference written so far. They are silent and nothing waits for them. */
export const wrote = <S extends Steps.Steps.Any>(s: S): S => {
  while (s.pending.some((each) => each.command.name === Command.nameOf(WritePreference)))
    s.resolve(WritePreference, Component.noop);
  return s;
};
