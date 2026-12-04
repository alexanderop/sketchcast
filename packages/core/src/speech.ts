import { createHash } from "node:crypto";
import type { Spoken, Video } from "./types.ts";

export interface Line {
  /** Part index, scene index in the whole video, and step index inside a sketch scene. */
  part: number;
  scene: number;
  step: number;
  say: string;
  /** The text handed to the AI voice. */
  spoken: string;
  /** Names the AI clip. Changing the spoken text makes a new clip. */
  hash: string;
  /** How fast the AI voice speaks this sentence. 1 is as generated. */
  tempo: number;
  /** Names your recording of the sentence. Changing the sentence makes the recording stale. */
  sayHash: string;
  previousTake?: { hash: string; text: string };
  manual?: boolean;
  silent?: boolean;
}

const sha = (text: string) => createHash("sha1").update(text).digest("hex").slice(0, 12);

/** Turns a sentence into something a voice model reads well: no brackets, no underscores, known words respelled. */
export function toSpeech(text: string, pronounce: Record<string, string> = {}): string {
  let spoken = text;
  for (const [word, sound] of Object.entries(pronounce)) {
    spoken = spoken.split(word).join(sound);
  }
  return spoken
    .replace(/`/g, "")
    .replace(/\(\)/g, "")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every sentence of a video, in the order it is spoken. */
export function linesOf(video: Video): Line[] {
  const lines: Line[] = [];
  const tempo = Math.min(1.5, Math.max(0.8, video.speed ?? 1));
  let scene = 0;
  video.parts.forEach((part, partIndex) => {
    for (const item of part.scenes) {
      const spoken: ReadonlyArray<Spoken> =
        item.type === "sketch" ||
        item.type === "diagram" ||
        item.type === "blocks" ||
        item.type === "canvas"
          ? item.steps
          : [item];
      spoken.forEach((sentence, step) => {
        const text = sentence.speak ?? toSpeech(sentence.say, video.pronounce);
        lines.push({
          part: partIndex,
          scene,
          step,
          say: sentence.say,
          spoken: text,
          // A clip made at another speed is another file.
          hash: sha(tempo === 1 ? text : `${text}@${tempo}`),
          tempo,
          sayHash: sha(sentence.say),
          ...(sentence.recordingText && sentence.recordingText !== sentence.say
            ? { previousTake: { hash: sha(sentence.recordingText), text: sentence.recordingText } }
            : {}),
          ...(video.manual ? { manual: true } : {}),
          ...(sentence.silent ? { silent: true } : {}),
        });
      });
      scene++;
    }
  });
  return lines;
}
