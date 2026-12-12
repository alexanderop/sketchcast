import type { SpokenWord } from "@sketchcast/contracts/state";
import { cueDelay } from "@sketchcast/core/cues";
import type { SceneData } from "./domain/Draft.ts";

export interface Timed {
  readonly scenes: ReadonlyArray<{ readonly start: number; readonly duration?: number }>;
  readonly clips: ReadonlyArray<{
    readonly kind: string;
    readonly start: number;
    readonly cues?: readonly SpokenWord[] | undefined;
    readonly line?: number | undefined;
  }>;
}

// When each sentence of a scene starts, in seconds into the video. Sentences are counted through
// the whole video, so a scene's own start after the ones of the scenes before it.
export const stepStarts = (
  program: Timed,
  scenes: ReadonlyArray<SceneData>,
  scene: number,
): ReadonlyArray<number> => {
  const first = scenes.slice(0, scene).reduce((sum, each) => sum + (each.steps?.length ?? 1), 0);
  const count = scenes[scene]?.steps?.length ?? 1;
  const voices = program.clips.filter((clip) => clip.kind === "voice");
  return Array.from({ length: count }, (_, step) => {
    const clip = voices.find((each) => each.line === first + step);
    return step === 0 ? (program.scenes[scene]?.start ?? 0) : (clip?.start ?? 0);
  });
};

export function offsetsOf(program: Timed, scenes: readonly SceneData[], scene: number) {
  const first = scenes.slice(0, scene).reduce((sum, each) => sum + (each.steps?.length ?? 1), 0);
  const offsets = (scenes[scene]?.steps ?? []).map((_, step) => {
    const clip = program.clips.find((c) => c.kind === "voice" && c.line === first + step);
    if (!clip?.cues?.length) return undefined;
    const lead = step === 0 ? clip.start - (program.scenes[scene]?.start ?? 0) : 0;
    return (cue: string) => lead + cueDelay(clip?.cues ?? [], cue);
  });
  if (!offsets.some(Boolean)) return undefined;
  return (step: number, move: { readonly cue?: string; readonly after?: number }) =>
    Math.max(0, move.after ?? 0) + (move.cue ? (offsets[step]?.(move.cue) ?? 0) : 0);
}
