import { expect, it } from "vite-plus/test";
import { advise } from "./advice.ts";
import type { Scene, Video } from "./types.ts";

const card = (say: string): Scene => ({ type: "keyword", text: "ref", say });
const video = (scenes: Scene[], extra: Partial<Video> = {}): Video => ({
  title: "Test",
  ...extra,
  parts: [{ name: "One", scenes }],
});
const has = (v: Video, text: string) => advise(v).some((line) => line.includes(text));

it("hype words are named", () => {
  expect(has(video([card("This is a game-changer for forms.")]), "game-changer")).toBe(true);
  expect(has(video([card("This changes how forms work.")]), "sounds like an ad")).toBe(false);
});

it("a greeting as the first sentence is flagged", () => {
  expect(has(video([card("Hey everyone, welcome back.")]), "greets")).toBe(true);
  expect(has(video([card("Your form loses its state.")]), "greets")).toBe(false);
});

it("two code cards in a row ask for one morph", () => {
  const code: Scene = { type: "code", lang: "ts", code: "const a = 1", say: "One." };
  expect(has(video([code, code]), "two code cards")).toBe(true);
  expect(has(video([code, card("Two."), code]), "two code cards")).toBe(false);
});

it("a command in a code card belongs in a terminal", () => {
  const code: Scene = { type: "code", lang: "sh", code: "pnpm add vue", say: "Install it." };
  expect(has(video([code]), "terminal block")).toBe(true);
});

it("screenshots without a focus are listed once", () => {
  const shot: Scene = { type: "shot", image: "shots/a.png", say: "The docs say so." };
  const lines = advise(video([shot, shot])).filter((line) => line.includes("no focus"));
  expect(lines).toEqual([expect.stringContaining("Scene 1, 2:")]);
});

it("a part of one scene among several parts is flagged", () => {
  const v: Video = {
    title: "T",
    parts: [
      { name: "Solo", scenes: [card("One.")] },
      { name: "Pair", scenes: [card("Two."), card("Three.")] },
    ],
  };
  expect(has(v, 'part "Solo" has one scene')).toBe(true);
  expect(has(v, 'part "Pair"')).toBe(false);
});

it("a report keeps hard cuts", () => {
  const faded: Scene = { ...card("One."), into: "fade" } as Scene;
  expect(has(video([faded], { style: "report" }), "cuts hard")).toBe(true);
});

it("a voice with no connectors reads as a list", () => {
  const flat = Array.from({ length: 8 }, (_, i) => card(`Fact number ${i}.`));
  expect(has(video(flat), "reads as a list")).toBe(true);
  const carried = flat.map((scene, i) => (i % 2 ? card("So it follows.") : scene));
  expect(has(video(carried), "reads as a list")).toBe(false);
});

it("judges each step sentence of a diagram on its own", () => {
  const long = Array.from({ length: 19 }, () => "word").join(" ");
  const diagram: Scene = {
    type: "diagram",
    diagram: {
      kind: "sequence",
      actors: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
      messages: [{ id: "ask", from: "a", to: "b", text: "ask" }],
    },
    steps: [
      { show: ["a", "b"], say: "Two actors." },
      { show: ["ask"], say: long },
    ],
  };
  expect(has(video([diagram]), "Scene 1: a sentence of 19 words holds the picture still")).toBe(
    true,
  );
});
