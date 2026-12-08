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

// Built from its code, so the lint rule against long dashes in copy lets this file name one.
const EM = String.fromCharCode(0x2014);
const shows = (text: string): Scene => ({ type: "keyword", text, say: "So it works." });

it("a long dash in the words on screen is flagged, in the voice it is not", () => {
  expect(has(video([shows(`Fast ${EM} and small`)]), "long dash")).toBe(true);
  expect(has(video([shows("Fast \u2013 and small")]), "long dash")).toBe(true);
  expect(has(video([card(`It is fast ${EM} and small.`)]), "long dash")).toBe(false);
});

it("decorative numbering on screen is flagged", () => {
  expect(has(video([shows("01 Setup")]), 'like "01"')).toBe(true);
  expect(has(video([shows("[ 02 / 04 ] Build")]), 'like "01"')).toBe(true);
  expect(has(video([shows("Step 1: setup")]), 'like "01"')).toBe(false);
  expect(has(video([shows("0 dependencies")]), 'like "01"')).toBe(false);
});

it("words in all capitals are flagged, an acronym is not", () => {
  expect(has(video([shows("THE NEW WAY")]), "all capitals")).toBe(true);
  expect(has(video([shows("API")]), "all capitals")).toBe(false);
  expect(has(video([shows("The HTTP API")]), "all capitals")).toBe(false);
});

it("code on screen is not lettering", () => {
  const code: Scene = { type: "code", lang: "ts", code: `const A = 1 ${EM} 2`, say: "One." };
  expect(has(video([code]), "long dash")).toBe(false);
});

it("a canvas with text in more than three sizes is flagged", () => {
  const text = (id: string, h: number) => ({
    id,
    is: "text" as const,
    x: 0,
    y: 0,
    w: 0.2,
    h,
    text: id,
  });
  const canvas = (heights: number[]): Scene => ({
    type: "canvas",
    items: heights.map((h, i) => text(`t${i}`, h)),
    steps: [{ say: "So here it is." }],
  });
  expect(has(video([canvas([0.05, 0.08, 0.1, 0.14])]), "4 sizes")).toBe(true);
  expect(has(video([canvas([0.05, 0.08, 0.1, 0.1])]), "sizes")).toBe(false);
});
