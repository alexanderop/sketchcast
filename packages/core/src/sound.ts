// Sound effects. Every sound has a cause on screen: something lands, lifts out or is drawn.
// A scene says "this happens at this second"; this file decides where the clip has to start
// so that its loudest moment lands on that picture.
import { theme } from "./theme.ts";

export type Sound = "whoosh" | "pop" | "tick" | "key";

/** A scene reports a sound with this: seconds from the start of the scene, and what it is. */
export type Cue = (at: number, sound: Sound) => void;

interface Clip {
  file: string;
  /** Seconds from the start of the file to its loudest moment. */
  peak: number;
  length: number;
  /** Effects sit under the voice. The quieter the file, the higher the gain. */
  volume: number;
}

// Peaks and lengths are measured with `npx hyperframes audio <file> --json`.
export const SOUNDS: Record<Sound, Clip> = {
  whoosh: { file: "whoosh.mp3", peak: 0.162, length: 0.575, volume: 0.22 },
  pop: { file: "pop.mp3", peak: 0.12, length: 0.72, volume: 0.4 },
  tick: { file: "click-soft.mp3", peak: 0.073, length: 0.366, volume: 0.55 },
  key: { file: "key-press.mp3", peak: 0.076, length: 0.4, volume: 1 },
};

// The same whoosh on every move is the most common tell of a template.
// Playing it a little slower or faster gives three takes from one file.
const WHOOSH_RATES = [1, 0.86, 1.16];

export interface PlacedSound {
  file: string;
  start: number;
  duration: number;
  volume: number;
  rate: number;
}

/** Where a clip starts so that its peak lands one frame after the picture it belongs to. */
export function placeSound(moment: number, sound: Sound, count: number): PlacedSound {
  const clip = SOUNDS[sound];
  const rate = sound === "whoosh" ? WHOOSH_RATES[count % WHOOSH_RATES.length]! : 1;
  const start = Math.max(0, moment + 1 / theme.fps - clip.peak / rate);
  return {
    file: clip.file,
    start: Math.round(start * 1000) / 1000,
    duration: Math.round((clip.length / rate) * 1000) / 1000,
    volume: clip.volume,
    rate,
  };
}
