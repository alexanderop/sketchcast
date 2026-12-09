import * as Arbitrary from "effect/Arbitrary";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "@effect/vitest";

import { alignSentences, type HeardWord, normalize, wordAt, wordStarts } from "./align.ts";

// A thrown error is a defect the checker does not shrink, so it counts as a failed run instead.
const holds = <A>(arbitrary: Arbitrary.Arbitrary<A>, property: (value: A) => boolean) =>
  Arbitrary.checkEffect(
    arbitrary,
    (value) => {
      try {
        return property(value);
      } catch {
        return false;
      }
    },
    { runs: 500 },
  ).pipe(Effect.map((result) => expect(Arbitrary.formatCheckFailure(result)).toBeUndefined()));

const texts = Arbitrary.schema(Schema.String);
// Few words, so the written and the heard text share many of them, written the ways Whisper writes them.
const Word = Schema.Literals(["the", "ref", "is", "don't", "A.I.", "4.7", "Vue", "it's", "3"]);
const sentences = Arbitrary.map(
  Arbitrary.schema(
    Schema.Array(Schema.Array(Word).check(Schema.isMaxLength(8))).check(Schema.isMaxLength(5)),
  ),
  (all) => all.map((words) => words.join(" ")),
);
// Words in the order they were spoken: each starts after the one before it ended.
const takes = Arbitrary.map(
  Arbitrary.schema(
    Schema.Array(
      Schema.Struct({
        word: Word,
        length: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 80 })),
        pause: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
      }),
    ).check(Schema.isMaxLength(30)),
  ),
  (spoken): HeardWord[] => {
    let at = 0;
    return spoken.map(({ word, length, pause }) => {
      const start = at + pause / 100;
      at = start + length / 100;
      return { word, start, end: at };
    });
  },
);
const spokenAs = (text: string): HeardWord[] =>
  normalize(text).map((word, i) => ({ word, start: i, end: i + 0.5 }));
const ordered = (times: ReadonlyArray<number>) =>
  times.every((t, i) => i === 0 || times[i - 1]! <= t);

describe("normalizing a text, for any text", () => {
  it.effect("gives only lowercase letters and digits", () => {
    return holds(texts, (text) => normalize(text).every((word) => /^[a-z0-9]+$/.test(word)));
  });

  it.effect("gives the same words when its own words are normalized again", () => {
    return holds(texts, (text) => {
      const words = normalize(text);
      return normalize(words.join(" ")).join(" ") === words.join(" ");
    });
  });

  it.effect("places every character in one of its words, or just after the last", () => {
    return holds(texts, (text) => {
      const count = normalize(text).length;
      for (let at = 0; at <= text.length; at++) {
        const word = wordAt(text, at);
        if (word < 0 || word > count) return false;
      }
      return true;
    });
  });
});

describe("timing written words, for any sentence and any take", () => {
  it.effect("gives each word the time it was heard at when the take reads it word for word", () => {
    return holds(texts, (text) => {
      const heard = spokenAs(text);
      const starts = wordStarts(text, heard);
      return heard.length === 0
        ? starts === undefined
        : starts?.join() === heard.map((h) => h.start).join();
    });
  });

  it.effect("gives one time per written word, in the order they are written", () => {
    return holds(Arbitrary.all({ say: sentences, heard: takes }), ({ say, heard }) => {
      const sentence = say.join(" ");
      const starts = wordStarts(sentence, heard);
      return (
        starts === undefined || (starts.length === normalize(sentence).length && ordered(starts))
      );
    });
  });
});

describe("cutting a take into sentences, for any script and any take", () => {
  it.effect("cuts the sentences in order, without overlap, inside the take", () => {
    return holds(Arbitrary.all({ say: sentences, heard: takes }), ({ say, heard }) => {
      const cuts = alignSentences(say, heard).filter((cut) => cut !== undefined);
      const end = heard.at(-1)?.end ?? 0;
      return (
        cuts.every(
          (cut) => cut.start >= 0 && cut.start < cut.end && cut.found > 0 && cut.found <= 1,
        ) &&
        cuts.every((cut, i) => i === 0 || cuts[i - 1]!.end <= cut.start) &&
        cuts.every((cut) => cut.end <= end + 0.22 + 1e-9)
      );
    });
  });

  // A misheard word between two sentences, with no pause around it, was grown into by both.
  it("gives a misheard word between two sentences to only one of them", () => {
    const heard = [
      { word: "the", start: 0, end: 0.01 },
      { word: "A.I.", start: 0.01, end: 0.02 },
      { word: "the", start: 0.02, end: 0.03 },
    ];
    const [one, two] = alignSentences(["the the", "the"], heard);
    expect(one!.end).toBeLessThanOrEqual(two!.start);
  });

  it.effect("finds every sentence of a take that reads the script word for word", () => {
    return holds(sentences, (say) => {
      const heard = spokenAs(say.join(" "));
      return alignSentences(say, heard).every((cut, i) =>
        normalize(say[i]!).length === 0 ? cut === undefined : cut?.found === 1,
      );
    });
  });
});
