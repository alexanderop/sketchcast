import type { Program, VideoState } from "../src/domain/State.ts";

const SCENE_SECONDS = 4;

// A video of `count` statement scenes, each one sentence and four seconds long.
export const videoOf = (count: number): { state: VideoState; program: Program } => {
  const scenes = Array.from({ length: count }, (_, index) => ({
    type: "statement" as const,
    text: `Scene ${index + 1}`,
    say: `Sentence ${index + 1}.`,
  }));
  const state: VideoState = {
    name: "fixture",
    video: { title: "Fixture", parts: [{ name: "Part", scenes }] },
    problems: [],
    advice: [],
    clips: [],
    shots: [],
    images: [],
    lines: scenes.map((scene, index) => ({
      index,
      part: 0,
      scene: index,
      say: scene.say,
      source: "none",
      seconds: SCENE_SECONDS,
      start: index * SCENE_SECONDS,
      hasAi: false,
      hasRecorded: false,
    })),
    scenes: scenes.map((scene, index) => ({
      type: scene.type,
      start: index * SCENE_SECONDS,
      seconds: SCENE_SECONDS,
    })),
    total: count * SCENE_SECONDS,
    stale: false,
    stills: 0,
    takes: [0],
    undo: [false],
    history: { undo: 0, redo: 0 },
    version: 1,
    starts: [],
    rendered: 0,
  };
  const program: Program = {
    html: "",
    total: state.total,
    scenes: state.scenes.map((scene) => ({
      start: scene.start,
      duration: scene.seconds,
      type: scene.type,
    })),
    clips: [],
  };
  return { state, program };
};
