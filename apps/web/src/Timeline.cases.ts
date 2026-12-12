import { Case } from "@effect/ui/testing";

import { videoOf } from "../test/fixtures";
import { draftOf } from "./domain/Draft.ts";
import type { PartView } from "./domain/Editor.ts";
import type { Peaks, Program, VideoState } from "./domain/State.ts";
import { TimelineMessage, type TimelineProps } from "./Timeline.def.ts";
import { Timeline, TimelineTracks } from "./Timeline.ts";

// Six four-second scenes in two parts. Sentence 1 and 2 are recorded (2 also has an AI draft),
// 3 to 5 have the AI draft, 6 has no voice yet.
const { state: plain, program: bare } = videoOf(6);
const sources = ["recorded", "recorded", "ai", "ai", "ai", "none"] as const;
const state: VideoState = {
  ...plain,
  lines: plain.lines.map((line, index) => ({
    ...line,
    part: index < 2 ? 0 : 1,
    source: sources[index] ?? "none",
    hasAi: index > 0 && index < 5,
    hasRecorded: index < 2,
  })),
  scenes: plain.scenes.map((scene, index) => ({
    ...scene,
    type: ["code", "shot", "statement", "sketch", "blocks", "keyword"][index] ?? "statement",
  })),
};
const program: Program = {
  ...bare,
  scenes: bare.scenes.map((scene, index) => ({ ...scene, type: state.scenes[index]!.type })),
  clips: [
    ...state.lines.map((line) => ({
      kind: "voice" as const,
      src: line.source === "none" ? "" : `voice/${line.index}.mp3`,
      start: line.start + 0.3,
      length: 3.2,
      volume: 1,
      rate: 1,
      line: line.index,
    })),
    ...[1, 5, 9, 13].map((start) => ({
      kind: "sound" as const,
      src: "sounds/key-tick.mp3",
      start,
      length: 0.4,
      volume: 1,
      rate: 1,
    })),
  ],
};
// A made-up waveform: 48 buckets that swell and fade.
const wave = (seed: number) =>
  Array.from({ length: 48 }, (_, i) => Math.abs(Math.sin(i / 3 + seed)) * (0.3 + (i % 7) / 10));
const peaks: ReadonlyArray<Peaks> = state.lines.map((line) => ({
  ...(line.hasAi ? { ai: wave(line.index) } : {}),
  ...(line.hasRecorded ? { recorded: wave(line.index + 2) } : {}),
}));
const scenes = draftOf(state.video).parts.flatMap((part) => part.scenes);
const partOf = (index: number, name: string, first: number, count: number): PartView => {
  const lines = state.lines.filter((line) => line.part === index);
  return {
    index,
    name,
    first,
    scenes: scenes.slice(first, first + count),
    lines,
    recorded: lines.filter((line) => line.source === "recorded").length,
    seconds: lines.reduce((sum, line) => sum + line.seconds, 0),
  };
};
const parts = [partOf(0, "What we build", 0, 2), partOf(1, "Step by step", 2, 4)];

const props: TimelineProps = {
  state,
  program,
  scenes,
  peaks,
  parts,
  time: 6.5,
  playing: false,
  initialZoom: 22,
};

const model = { scale: 22, tip: null, room: null, scrubbing: false, itemsOpen: true };

// Each case is at /__workbench/Timeline/<key> while `pnpm exec vp dev` runs.
const examples = {
  tracks: { props },
  selected: {
    props: {
      ...props,
      selectedScene: 3,
      selectedLine: 3,
      notes: [[], [{ kind: "problem", text: "Too long" }], [], [{ kind: "tip", text: "Shorter" }]],
    },
  },
  empty: { props: { ...props, program: undefined, parts: [], time: 0 } },
  zoomed: { props, model: { ...model, scale: 60 } },
  tooltip: { props, messages: [TimelineMessage.RequestedOpenTip({ key: "fit" })] },
} satisfies Record<string, Case.Input<typeof Timeline>>;
export const TimelineCases = Case.make(Timeline, examples);

const { time: _time, playing: _playing, initialZoom: _zoom, ...shown } = props;
const tracks = { ...shown, scale: 22 };
const still = { drag: null, menuOpen: false, menuTarget: null };

// The rows under the menu on their own, at /__workbench/TimelineTracks/<key>. Outside the
// timeline's grid they stack thin; the case is for the dragged card and the drop line.
export const TimelineTracksCases = Case.make(TimelineTracks, {
  dragging: {
    props: tracks,
    model: { ...still, drag: { from: 0, startX: 40, dx: 150, before: 3, moved: true } },
  },
});
