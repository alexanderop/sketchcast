import { describe, expect, it } from "vite-plus/test";

import {
  articleOf,
  clock60,
  copyScene,
  insertScene,
  locate,
  moveScene,
  namesOfIdea,
  nextToRecord,
  partViews,
  placeScene,
  problemsOfScene,
  removeScene,
  videoToOpen,
  type DraftPart,
} from "./App.logic";
import type { LineState } from "./types";

const scene = (text: string) => ({ type: "statement", text, say: text });
// Two parts: [a, b] and [c].
const outline = (): DraftPart[] => [
  { name: "One", scenes: [scene("a"), scene("b")] },
  { name: "Two", scenes: [scene("c")] },
];
const order = (parts: DraftPart[]) => parts.map((part) => part.scenes.map((each) => each.text));

describe("outline", () => {
  it.each([
    { index: 0, place: { part: 0, at: 0 } },
    { index: 2, place: { part: 1, at: 0 } },
    { index: 9, place: { part: 1, at: 0 } },
  ])("scene $index lives at $place", ({ index, place }) => {
    expect(locate(outline(), index)).toEqual(place);
  });

  it("inserts a scene and selects it", () => {
    const parts = outline();
    expect(insertScene(parts, 1, 1, scene("new"))).toBe(3);
    expect(order(parts)).toEqual([
      ["a", "b"],
      ["c", "new"],
    ]);
  });

  it("removes a scene and selects the one before it", () => {
    const parts = outline();
    expect(removeScene(parts, 1)).toBe(0);
    expect(removeScene(parts, 0)).toBe(0);
    expect(order(parts)).toEqual([[], ["c"]]);
  });

  it("copies a scene as its own object, right after the original", () => {
    const parts = outline();
    expect(copyScene(parts, 0)).toBe(1);
    expect(order(parts)).toEqual([["a", "a", "b"], ["c"]]);
    expect(parts[0]?.scenes[1]).not.toBe(parts[0]?.scenes[0]);
  });

  it.each([
    { name: "down inside a part", index: 0, by: 1, after: [["b", "a"], ["c"]], selected: 1 },
    { name: "down across a part edge", index: 1, by: 1, after: [["a"], ["b", "c"]], selected: 1 },
    { name: "up across a part edge", index: 2, by: -1, after: [["a", "b", "c"], []], selected: 2 },
    { name: "up at the very start", index: 0, by: -1, after: [["a", "b"], ["c"]], selected: 0 },
    { name: "down at the very end", index: 2, by: 1, after: [["a", "b"], ["c"]], selected: 2 },
  ])("moves a scene $name", ({ index, by, after, selected }) => {
    const parts = outline();
    expect(moveScene(parts, index, by)).toBe(selected);
    expect(order(parts)).toEqual(after);
  });

  it.each([
    {
      name: "in front of another scene",
      from: 2,
      before: 0,
      after: [["c", "a", "b"], []],
      selected: 0,
    },
    { name: "to the very end", from: 0, before: 3, after: [["b"], ["c", "a"]], selected: 2 },
    { name: "onto itself", from: 1, before: 1, after: [["a", "b"], ["c"]], selected: 1 },
  ])("places a scene $name", ({ from, before, after, selected }) => {
    const parts = outline();
    expect(placeScene(parts, from, before)).toBe(selected);
    expect(order(parts)).toEqual(after);
  });
});

const line = (part: number, source: LineState["source"], seconds: number): LineState => ({
  index: 0,
  part,
  scene: 0,
  say: "",
  source,
  seconds,
  start: 0,
  hasAi: true,
  hasRecorded: source === "recorded",
});

describe("parts", () => {
  const views = partViews(outline(), [
    line(0, "recorded", 2),
    line(0, "recorded", 3),
    line(1, "ai", 4),
  ]);

  it("sums each part's sentences and says where its scenes start", () => {
    expect(views.map(({ first, recorded, seconds }) => ({ first, recorded, seconds }))).toEqual([
      { first: 0, recorded: 2, seconds: 5 },
      { first: 2, recorded: 0, seconds: 4 },
    ]);
  });

  it("the next part to record is the first one with an unrecorded sentence", () => {
    expect(nextToRecord(views)).toBe(1);
  });
});

describe("small helpers", () => {
  it("splits the problems of the selected scene from the rest", () => {
    const problems = ["Scene 2 (code): too long", "Scene 12 (shot): no file", "Part 1: empty"];
    expect(problemsOfScene(problems, 1)).toEqual({
      scene: ["Scene 2 (code): too long"],
      other: ["Scene 12 (shot): no file", "Part 1: empty"],
    });
  });

  it.each([
    { seconds: 0, text: "0:00" },
    { seconds: 65.4, text: "1:05" },
    { seconds: 59.6, text: "1:00" },
  ])("$seconds seconds reads $text", ({ seconds, text }) => {
    expect(clock60(seconds)).toBe(text);
  });

  it("names a new video from its idea unless a folder name is given", () => {
    expect(namesOfIdea("  Explain Vue watchers. They are lazy.\nMore", "")).toEqual({
      name: "Explain-Vue-watchers.-They",
      title: "Explain Vue watchers",
    });
    expect(namesOfIdea("Explain Vue watchers", "watchers").name).toBe("watchers");
  });

  it.each([
    {
      idea: "https://www.anthropic.com/research/migrating-api-to-rust",
      article: { url: "https://www.anthropic.com/research/migrating-api-to-rust", note: "" },
    },
    {
      idea: "Share this, focus on the numbers: https://example.com/post/why-rust.",
      article: {
        url: "https://example.com/post/why-rust",
        note: "Share this, focus on the numbers:",
      },
    },
    { idea: "Compare https://a.dev/x and https://b.dev/y", article: undefined },
    { idea: "Vue 3.6 ships Vapor mode", article: undefined },
  ])("finds the article in: $idea", ({ idea, article }) => {
    expect(articleOf(idea)).toEqual(article);
  });

  it.each([
    { last: "b", opens: "b" },
    { last: "gone", opens: "a" },
    { last: null, opens: "a" },
  ])("after a reload with $last remembered, the editor opens $opens", ({ last, opens }) => {
    expect(videoToOpen(["a", "b"], last)).toBe(opens);
  });

  it("names a video about an article after the article's address", () => {
    expect(namesOfIdea("https://www.anthropic.com/research/migrating-api-to-rust", "")).toEqual({
      name: "migrating-api-to-rust",
      title: "migrating-api-to-rust",
    });
  });
});
