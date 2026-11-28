// What is known about a voice clip, kept in a file next to it: `voice/<hash>.mp3` has
// `voice/<hash>.json`. How long the clip is costs an ffprobe run and when each word is spoken
// costs a Whisper run, so both are worked out once and read from then on.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import type { HeardWord } from "./align.ts";

export const seconds = (file: string) =>
  Number(
    execFileSync("ffprobe", [
      "-v",
      "error",
      "-show_entries",
      "format=duration",
      "-of",
      "csv=p=0",
      file,
    ]).toString(),
  );

export interface Facts {
  length: number;
  /** When each word is spoken, in seconds from the start of the clip. Missing until Whisper has heard the clip. */
  words?: HeardWord[];
}

// The facts are only true for the file they were read from. A sentence recorded again keeps its
// name, so the size and the time of the clip are kept with them.
interface Stored extends Facts {
  size: number;
  modified: number;
}

const beside = (clip: string) => clip.replace(/\.[^./]+$/, ".json");

function write(clip: string, facts: Facts) {
  const stat = statSync(clip);
  const stored: Stored = { size: stat.size, modified: stat.mtimeMs, ...facts };
  writeFileSync(beside(clip), `${JSON.stringify(stored)}\n`);
}

/** The facts of a clip. The first call measures its length; later calls read the file beside it. */
export function factsOf(clip: string): Facts {
  const stat = statSync(clip);
  try {
    const stored = JSON.parse(readFileSync(beside(clip), "utf8")) as Stored;
    if (stored.size === stat.size && stored.modified === stat.mtimeMs) {
      return stored.words
        ? { length: stored.length, words: stored.words }
        : { length: stored.length };
    }
  } catch {
    // No file yet, or one that is being written right now. Either way the clip is measured again.
  }
  const facts = { length: seconds(clip) };
  write(clip, facts);
  return facts;
}

/** Keeps when each word of a clip is spoken. */
export function saveWords(clip: string, words: ReadonlyArray<HeardWord>) {
  write(clip, {
    length: factsOf(clip).length,
    words: words.map((word) => ({
      word: word.word.trim(),
      start: Math.round(word.start * 100) / 100,
      end: Math.round(word.end * 100) / 100,
    })),
  });
}
