import type { ProgramClip } from "@sketchcast/contracts/state";
import { wordAt, wordStarts } from "./align.ts";
import type { Beat, ScenePlan } from "./timeline.ts";
import type { Move, Scene } from "./types.ts";

// Keep the written word stable when the voice changes. A second "go" is "go#2".
export function cueWords(say: string) {
  const counts = new Map<string, number>();
  return Array.from(say.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu), (match) => {
    const label = match[0];
    const key = label.toLowerCase();
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return {
      word: n === 1 ? key : key + "#" + n,
      label: n === 1 ? label : label + " (" + n + ")",
      index: match.index,
    };
  });
}

type Step = {
  readonly lens?: { readonly cue?: string };
  readonly say: string;
  readonly moves?: readonly Move[];
};

export function spokenCues(step: Step, beat: Pick<Beat, "words" | "length">) {
  if (!step.lens?.cue && !step.moves?.some((move) => move.cue !== undefined)) return [];
  const heard = beat.words && wordStarts(step.say, beat.words);
  const words = cueWords(step.say);
  return words.map(({ word, index }, i) => ({
    word,
    at: heard?.[wordAt(step.say, index)] ?? (beat.length * i) / words.length,
  }));
}

export function cueDelay(cues: readonly { word: string; at: number }[], cue: string | undefined) {
  return cues.find((c) => c.word === cue?.toLowerCase())?.at ?? 0;
}

// Before recording, order cues by their position in the sentence.
export function estimated(step: Step) {
  const cues = spokenCues(step, { length: cueWords(step.say).length * 0.35 });
  return (step.moves ?? []).map((move) =>
    move.cue === undefined
      ? move
      : {
          ...move,
          after: cueDelay(cues, move.cue) + (move.after ?? 0),
        },
  );
}

// The editor receives the same word times as the renderer, even for an estimated voice.
export function voiceTrack(scene: Scene, scenePlan: ScenePlan, first: number): ProgramClip[] {
  return scenePlan.beats.map((beat, index) => {
    const step =
      scene.type === "canvas" || scene.type === "blocks" ? scene.steps[index] : undefined;
    const cues = step ? spokenCues(step, beat) : [];
    return {
      kind: "voice",
      ...(cues.length ? { cues } : {}),
      src: beat.file,
      start: scenePlan.start + beat.at,
      length: beat.length,
      volume: 1,
      rate: 1,
      line: first + index,
    };
  });
}
