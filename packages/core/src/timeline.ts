import type { Line } from "./speech.ts";
import { GAP, LEAD, TAIL } from "./theme.ts";

/** The voice clip of one sentence: a file and how long it is. */
export interface Clip {
  file: string;
  length: number;
}

export interface Beat extends Clip {
  /** Seconds from the start of the scene to the start of the clip. */
  at: number;
}

export interface ScenePlan {
  start: number;
  duration: number;
  beats: Beat[];
}

const round = (value: number) => Math.round(value * 100) / 100;

/** When each scene starts and how long it lasts. The picture follows the voice, never the reverse. */
export function plan(lines: Line[], clips: Clip[]): ScenePlan[] {
  const scenes: ScenePlan[] = [];
  let start = 0;
  lines.forEach((line, index) => {
    const clip = clips[index];
    if (!clip) {
      throw new Error(`No voice clip for "${line.say}". Run the voice step first.`);
    }
    let scene = scenes[line.scene];
    if (!scene) {
      scene = scenes[line.scene] = { start, duration: 0, beats: [] };
    }
    const previous = scene.beats.at(-1);
    const at = round(previous ? previous.at + previous.length + GAP : LEAD);
    scene.beats.push({ ...clip, at });
    scene.duration = round(at + clip.length + TAIL);
    start = round(scene.start + scene.duration);
  });
  return scenes;
}
