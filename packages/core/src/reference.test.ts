import { expect, it } from "vite-plus/test";
import { advise } from "./advice.ts";
import {
  chooseFound,
  describeReference,
  measured,
  overlap,
  parseFound,
  queryOf,
  styleFor,
  videoId,
  wordsOfSubtitles,
} from "./reference.ts";
import type { Scene, Video } from "./types.ts";

it("reads the id of a video from every form of its address", () => {
  expect(videoId("https://www.youtube.com/watch?v=Jatwf_XOncE&t=10s")).toBe("Jatwf_XOncE");
  expect(videoId("https://youtu.be/Jatwf_XOncE")).toBe("Jatwf_XOncE");
  expect(videoId("Jatwf_XOncE")).toBe("Jatwf_XOncE");
  expect(() => videoId("https://example.com/a-post")).toThrow(/not the address of a YouTube video/);
});

it("searches for what the idea is about: no links, no signs, no filler words", () => {
  expect(
    queryOf("Vue 3.6 ships Vapor mode. What is it, and should I switch? https://example.com/x"),
  ).toBe("Vue 3.6 ships Vapor mode. switch");
  // A long idea is searched by its first seven words that carry meaning.
  expect(queryOf("alpha beta gamma delta epsilon zeta eta theta iota").split(" ")).toHaveLength(7);
  expect(queryOf("  ")).toBe("");
});

it("keeps a found video of a few minutes, and drops Shorts and long talks", () => {
  expect(parseFound("abcdefghijk\tLearnVue\t249\t30104\tVapor Mode is the Future")).toEqual({
    id: "abcdefghijk",
    channel: "LearnVue",
    seconds: 249,
    views: 30104,
    title: "Vapor Mode is the Future",
  });
  expect(parseFound("abcdefghijk\tSomeone\t45\t9\tA Short")).toBeUndefined();
  expect(parseFound("abcdefghijk\tSomeone\t3600\t9\tA talk")).toBeUndefined();
  expect(parseFound("")).toBeUndefined();
});

it("offers the videos whose title is about the topic first, one per channel", () => {
  const found = (id: string, channel: string, title: string) => ({
    id,
    channel,
    title,
    seconds: 240,
    views: 1,
  });
  const chosen = chooseFound(
    "Vue Vapor mode explained",
    [
      found("a", "Vape Shop", "The RAZ VUE 50 kit"),
      found("b", "LearnVue", "Vapor Mode is the Future of Vue"),
      found("c", "LearnVue", "Vue Vapor mode, again"),
      found("d", "Pods", "Why my pods taste different"),
      found("e", "Better Stack", "Vue 3.6 is out, with Vapor"),
    ],
    3,
  );
  // Two shared words first, then one; a second upload of a channel and a title with none are out.
  expect(chosen.map((video) => video.id)).toEqual(["b", "e", "a"]);
  expect(overlap("Vue Vapor mode", "VAPOR mode in vue")).toBe(3);
});

it("takes the words of auto-subtitles once, though each line is written twice", () => {
  const vtt = `WEBVTT
Kind: captions
Language: en

00:00:00.000 --> 00:00:02.000
Last <c>Friday</c> a proof

00:00:02.000 --> 00:00:04.000
Last Friday a proof
was posted`;
  expect(wordsOfSubtitles(vtt)).toBe("Last Friday a proof was posted");
});

const video = { id: "abcdefghijk", title: "A fast one", channel: "Someone", seconds: 300 };

it("turns a length, the words and the cuts into the numbers of a reference", () => {
  const reference = measured(video, Array.from({ length: 1000 }, () => "word").join(" "), 100);
  expect(reference).toMatchObject({ words: 1000, wordsPerMinute: 200, secondsPerCut: 3 });
  // A fast video with many cuts is a report, a calm one an explainer.
  expect(styleFor(reference)).toEqual({ style: "report", speed: 1.2 });
  expect(styleFor({ wordsPerMinute: 160, secondsPerCut: 9 })).toEqual({
    style: "explainer",
    speed: 1,
  });
  expect(describeReference(reference)).toContain('`"speed": 1.2`');
  expect(describeReference(reference)).toContain("https://www.youtube.com/watch?v=abcdefghijk");
});

it("the critic holds a draft against its reference", () => {
  const scene: Scene = {
    type: "statement",
    text: "A claim.",
    say: "This is one long sentence of about sixteen words that holds one single picture for a while.",
  };
  const draft: Video = {
    title: "Draft",
    parts: [
      { name: "One", scenes: [scene, scene, scene] },
      { name: "Two", scenes: [scene, scene, scene] },
    ],
  };
  const reference = measured(video, Array.from({ length: 1000 }, () => "word").join(" "), 100);
  const advice = advise(draft, reference).join("\n");
  expect(advice).toMatch(/speaks 200 words a minute, and this draft about 170\. Set "speed": 1\.2/);
  expect(advice).toMatch(/changes the picture every 3 seconds, and this draft every/);
  // Without a reference the critic does not compare.
  expect(advise(draft).join("\n")).not.toMatch(/reference/);
});
