import { expect, it } from "vite-plus/test";
import { alignSentences, captionOf, type HeardWord } from "./align.ts";

const say = (text: string, from: number): HeardWord[] =>
  text.split(" ").map((word, i) => ({ word, start: from + i * 0.4, end: from + i * 0.4 + 0.3 }));

it("each sentence is found at the time its words were spoken", () => {
  const heard = [...say("Agents guess at your page.", 1), ...say("WebMCP fixes that.", 5)];
  const [first, second] = alignSentences(
    ["Agents guess at your page.", "WebMCP fixes that."],
    heard,
  );
  expect(first!.found).toBe(1);
  expect(Math.abs(first!.start - 0.9) < 0.01 && first!.end > 2.9 && first!.end < 3.2).toBeTruthy();
  expect(second!.start > first!.end && Math.abs(second!.start - 4.9) < 0.01).toBeTruthy();
});

it("a misheard first or last word is kept, because the cut grows to the next pause", () => {
  const heard = [
    ...say("Next four seven added one tag.", 0),
    ...say("It is experimental right now okay.", 5),
  ];
  const [first, second] = alignSentences(
    ["Nuxt 4.7 added one tag.", "It is experimental right now."],
    heard,
  );
  expect(first!.start < 0.01).toBeTruthy();
  expect(second!.end > 5 + 5 * 0.4 + 0.3).toBeTruthy();
});

it("words like don't and A.I. match however Whisper writes them", () => {
  const [cut] = alignSentences(
    ["You don't need an A.I. agent."],
    say("You don't need an AI agent.", 0),
  );
  expect(cut!.found).toBe(1);
});

it("a number matches when Whisper splits it", () => {
  const heard = [
    { word: "Nuxt", start: 0, end: 0.3 },
    { word: "4", start: 0.3, end: 0.6 },
    { word: ".7", start: 0.6, end: 0.9 },
    { word: "ships.", start: 0.9, end: 1.2 },
  ];
  expect(alignSentences(["Nuxt 4.7 ships."], heard)[0]!.found).toBe(1);
});

it("a skipped sentence is reported and does not steal words from its neighbours", () => {
  const heard = [...say("Agents guess at your page.", 0), ...say("It is one tag.", 4)];
  const cuts = alignSentences(
    ["Agents guess at your page.", "WebMCP fixes that for you.", "It is one tag."],
    heard,
  );
  expect(cuts[1]).toBe(undefined);
  expect(cuts[2]!.found).toBe(1);
});

it("joins a transcript into a caption without space before punctuation", () => {
  expect(captionOf([" Change", " my", " mind", " ."])).toBe("Change my mind.");
});
