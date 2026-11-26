// Finds each sentence of a script inside one recorded take.
//
// You read a whole part in one go. Whisper says when every word was spoken, and
// this lines the heard words up with the written ones, so the take can be cut
// into one clip per sentence.

export interface HeardWord {
  word: string;
  start: number;
  end: number;
}

export interface Cut {
  start: number;
  end: number;
  /** Share of the sentence's words that were found in the take, 0 to 1. */
  found: number;
}

// Quiet kept before and after a sentence, so a cut never clips a word.
const PAD_BEFORE = 0.1;
const PAD_AFTER = 0.22;
// Below this share of found words the sentence counts as not spoken.
const MIN_FOUND = 0.5;
// Words closer together than this belong to the same breath.
const PAUSE = 0.3;

// "don't" and "A.I." are one word each, whichever way Whisper writes them.
// Digits are compared one by one, because Whisper splits "4.7" into "4" and ".7".
export const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.'’]/g, "")
    .replace(/\d/g, (digit) => ` ${digit} `)
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Where each sentence is in the take, or `undefined` for a sentence that was skipped or misread. */
export function alignSentences(sentences: string[], heard: HeardWord[]): (Cut | undefined)[] {
  const expected = sentences.flatMap((sentence, index) =>
    normalize(sentence).map((word) => ({ word, index })),
  );
  const spoken = heard.map((h) => normalize(h.word).join(""));

  // Longest common subsequence of written and heard words. It skips words Whisper
  // misheard and words you added, and keeps everything else in order.
  const cols = spoken.length + 1;
  const table = new Uint16Array((expected.length + 1) * cols);
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = spoken.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        expected[i]!.word === spoken[j]
          ? table[(i + 1) * cols + j + 1]! + 1
          : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
    }
  }
  const matches: number[][] = sentences.map(() => []);
  for (let i = 0, j = 0; i < expected.length && j < spoken.length;) {
    if (expected[i]!.word === spoken[j]) {
      matches[expected[i]!.index]!.push(j);
      i++;
      j++;
    } else if (table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!) {
      i++;
    } else {
      j++;
    }
  }

  // A sentence is anchored by its first and last matched word.
  const anchors = sentences.map((sentence, index) => {
    const hit = matches[index]!;
    const found = hit.length / Math.max(1, normalize(sentence).length);
    return found < MIN_FOUND ? undefined : { first: hit[0]!, last: hit.at(-1)!, found };
  });

  return anchors.map((anchor, index) => {
    if (!anchor) {
      return undefined;
    }
    const previous = anchors.slice(0, index).findLast(Boolean);
    const next = anchors.slice(index + 1).find(Boolean);
    // The first or last word may be one Whisper misheard, so it has no match. Grow
    // the sentence over neighbouring words until there is a pause, without
    // reaching a word that belongs to another sentence.
    let first = anchor.first;
    while (
      first > (previous ? previous.last + 1 : 0) &&
      heard[first]!.start - heard[first - 1]!.end < PAUSE
    ) {
      first--;
    }
    let last = anchor.last;
    while (
      last < (next ? next.first - 1 : heard.length - 1) &&
      heard[last + 1]!.start - heard[last]!.end < PAUSE
    ) {
      last++;
    }
    const start = heard[first]!.start;
    const end = heard[last]!.end;
    return {
      start: Math.max(start - PAD_BEFORE, first > 0 ? (heard[first - 1]!.end + start) / 2 : 0),
      end: Math.min(
        end + PAD_AFTER,
        last < heard.length - 1 ? (end + heard[last + 1]!.start) / 2 : Infinity,
      ),
      found: Math.round(anchor.found * 100) / 100,
    };
  });
}

/** What the transcript of a recording becomes as a caption. */
export const captionOf = (words: ReadonlyArray<string>) =>
  words
    .map((word) => word.trim())
    .join(" ")
    .replace(/\s+([.,!?])/g, "$1")
    .trim();
