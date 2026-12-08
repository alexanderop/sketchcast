// A spoken sentence: its words, its length before there is a voice, and the scenes that speak one per step.
import type { Scene, Spoken } from "./types.ts";

export const WORDS_PER_SECOND = 2.7;
const SHORTEST = 1.2;

export const wordsIn = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
export const estimateSeconds = (say: string) => Math.max(SHORTEST, wordsIn(say) / WORDS_PER_SECOND);

const STEPPED = ["sketch", "diagram", "blocks", "canvas"] as const satisfies ReadonlyArray<
  Scene["type"]
>;
type SteppedScene = Extract<Scene, { readonly type: (typeof STEPPED)[number] }>;
export const hasSteps = (type: string) => STEPPED.some((stepped) => stepped === type);
const isStepped = (scene: Scene): scene is SteppedScene => hasSteps(scene.type);
export const spokenOf = (scene: Scene): ReadonlyArray<Spoken> =>
  isStepped(scene) ? scene.steps : [scene];
