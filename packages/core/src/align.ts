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

/**
 * For each written word, the place of the heard word it matches, or -1.
 * It is the longest common subsequence of both: it skips words Whisper misheard and words you
 * added, and keeps everything else in order.
 */
function matchWords(written: string[], heard: ReadonlyArray<HeardWord>): number[] {
  const spoken = heard.map((h) => normalize(h.word).join(""));
  const cols = spoken.length + 1;
  const table = new Uint16Array((written.length + 1) * cols);
  for (let i = written.length - 1; i >= 0; i--) {
    for (let j = spoken.length - 1; j >= 0; j--) {
      table[i * cols + j] =
        written[i] === spoken[j]
          ? table[(i + 1) * cols + j + 1]! + 1
          : Math.max(table[(i + 1) * cols + j]!, table[i * cols + j + 1]!);
    }
  }
  const places = written.map(() => -1);
  for (let i = 0, j = 0; i < written.length && j < spoken.length;) {
    if (written[i] === spoken[j]) {
      places[i] = j;
      i++;
      j++;
    } else if (table[(i + 1) * cols + j]! >= table[i * cols + j + 1]!) {
      i++;
    } else {
      j++;
    }
  }
  return places;
}

/**
 * The second each written word of a sentence starts at in its clip, or `undefined` when too
 * little of the sentence was heard to trust it. A word Whisper misheard has no time of its own,
 * so it takes its place between the words around it.
 */
export function wordStarts(say: string, heard: ReadonlyArray<HeardWord>): number[] | undefined {
  const written = normalize(say);
  const places = matchWords(written, heard);
  const found = places.filter((place) => place >= 0).length;
  if (!written.length || found / written.length < MIN_FOUND) return undefined;
  return written.map((_, index) => {
    if (places[index]! >= 0) return heard[places[index]!]!.start;
    let before = index - 1;
    while (before >= 0 && places[before]! < 0) before--;
    let after = index + 1;
    while (after < written.length && places[after]! < 0) after++;
    // The word after a heard one starts where that one ends.
    const from =
      before >= 0
        ? { index: before + 1, time: heard[places[before]!]!.end }
        : { index: 0, time: heard[0]!.start };
    const until =
      after < written.length
        ? { index: after, time: heard[places[after]!]!.start }
        : { index: written.length, time: heard.at(-1)!.end };
    const share = (index - from.index) / Math.max(1, until.index - from.index);
    return Math.round((from.time + (until.time - from.time) * share) * 100) / 100;
  });
}

/** Which written word of a sentence holds the character at `at`, counted the way `wordStarts` counts. */
export function wordAt(say: string, at: number): number {
  const before = normalize(say.slice(0, at)).length;
  // A place inside a word belongs to that word, which the text before it has already counted.
  const inside = /[a-z]/i.test(say[at - 1] ?? "") && /[a-z]/i.test(say[at] ?? "");
  return Math.max(0, inside ? before - 1 : before);
}

/** Where each sentence is in the take, or `undefined` for a sentence that was skipped or misread. */
export function alignSentences(sentences: string[], heard: HeardWord[]): (Cut | undefined)[] {
  const expected = sentences.flatMap((sentence, index) =>
    normalize(sentence).map((word) => ({ word, index })),
  );
  const matches: number[][] = sentences.map(() => []);
  matchWords(
    expected.map((entry) => entry.word),
    heard,
  ).forEach((place, i) => {
    if (place >= 0) matches[expected[i]!.index]!.push(place);
  });

  // A sentence is anchored by its first and last matched word.
  const anchors = sentences.map((sentence, index) => {
    const hit = matches[index]!;
    const found = hit.length / Math.max(1, normalize(sentence).length);
    return found < MIN_FOUND ? undefined : { first: hit[0]!, last: hit.at(-1)!, found };
  });

  // The last heard word the sentences so far have taken, grown ones included.
  let taken = -1;
  return anchors.map((anchor, index) => {
    if (!anchor) {
      return undefined;
    }
    const next = anchors.slice(index + 1).find(Boolean);
    // The first or last word may be one Whisper misheard, so it has no match. Grow
    // the sentence over neighbouring words until there is a pause, without
    // reaching a word that belongs to another sentence.
    let first = anchor.first;
    while (first > taken + 1 && heard[first]!.start - heard[first - 1]!.end < PAUSE) {
      first--;
    }
    let last = anchor.last;
    while (
      last < (next ? next.first - 1 : heard.length - 1) &&
      heard[last + 1]!.start - heard[last]!.end < PAUSE
    ) {
      last++;
    }
    taken = last;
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
