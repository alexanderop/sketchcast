import { describe, expect, it } from "vite-plus/test";

import {
  articleOf,
  clock60,
  namesOfIdea,
  markOf,
  nextToFix,
  notesByScene,
  stepsOf,
  videoToOpen,
  type Progress,
} from "./App.logic.ts";
import type { Note } from "./domain/Editor.ts";
import { textsOf } from "./i18n/texts.ts";

describe("notes by scene", () => {
  const problem = (text: string): Note => ({ kind: "problem", text });
  const tip = (text: string): Note => ({ kind: "tip", text });

  it("puts a problem of the check on its scene, without the scene's name in front", () => {
    const { scenes, video } = notesByScene(["Scene 2 (code): too long"], [], 3);
    expect(scenes).toEqual([[], [problem("Too long")], []]);
    expect(video).toEqual([]);
  });

  it("puts a tip that names one scene on that scene", () => {
    const { scenes } = notesByScene([], ["Scene 3: a sentence of 20 words."], 3);
    expect(scenes[2]).toEqual([tip("A sentence of 20 words.")]);
  });

  it("puts a tip about a run of scenes on every scene of the run, in full", () => {
    const text = "Scenes 2 to 4 are three statement cards in a row.";
    const { scenes } = notesByScene([], [text], 5);
    expect(scenes.map((notes) => notes.length)).toEqual([0, 1, 1, 1, 0]);
    expect(scenes[3]).toEqual([tip(text)]);
  });

  it("lists the problems of a scene before its tips", () => {
    const { scenes } = notesByScene(["Scene 1 (code): broken"], ["Scene 1: long"], 1);
    expect(scenes[0]).toEqual([problem("Broken"), tip("Long")]);
  });

  it.each([
    { text: "Scene 4 (code): too long", why: "a scene past the end" },
    { text: "Scene 0: too long", why: "scene 0" },
    { text: "Scenes 2 to 9 are three cards.", why: "a run past the end" },
    { text: "Only 2 of 12 scenes show something real.", why: "no scene named" },
    { text: 'Part "Intro" has 6 scenes.', why: "a part" },
  ])("keeps $why for the whole video", ({ text }) => {
    const { scenes, video } = notesByScene([], [text], 3);
    expect(scenes.flat()).toEqual([]);
    expect(video).toEqual([tip(text)]);
  });

  it("marks a scene red for a problem and amber for tips only, and names what it holds", () => {
    expect(markOf([])).toBeUndefined();
    expect(markOf([tip("a"), tip("b")])).toEqual({ kind: "tip", count: 2, label: "2 tips" });
    expect(markOf([problem("a"), tip("b"), tip("c")])).toEqual({
      kind: "problem",
      count: 3,
      label: "1 problem, 2 tips",
    });
  });

  it("steps to the next scene with something to fix and wraps around", () => {
    const scenes: Note[][] = [[tip("a")], [], [problem("b")], []];
    expect(nextToFix(scenes, 0)).toBe(2);
    expect(nextToFix(scenes, 2)).toBe(0);
    expect(nextToFix(scenes, 3)).toBe(0);
    expect(nextToFix([[], []], 0)).toBeUndefined();
  });
});

describe("small helpers", () => {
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

describe("the steps of a video", () => {
  type Source = Progress["lines"][number]["source"];
  // Four sentences: `recorded` with the owner's voice, `ai` with the AI voice, the rest silent.
  const progress = ({
    recorded = 0,
    ai = 0,
    rendered = 0,
    stale = false,
    problems = 0,
  }): Progress => ({
    lines: Array.from({ length: 4 }, (_, index): { source: Source } => ({
      source: index < recorded ? "recorded" : index < recorded + ai ? "ai" : "none",
    })),
    rendered,
    stale,
    problems,
    nextPart: 1,
  });
  const nextOf = (input: Progress) => stepsOf(input, textsOf("en")).filter((step) => step.next);
  const doneOf = (input: Progress) =>
    stepsOf(input, textsOf("en"))
      .filter((step) => step.done)
      .map((step) => step.id);

  it.each([
    { when: "no sentence has a voice yet", input: progress({}), next: "voice", done: [] },
    {
      when: "some sentences still have no voice",
      input: progress({ recorded: 1, ai: 2 }),
      next: "voice",
      done: [],
    },
    {
      when: "every sentence has the AI voice and none is recorded",
      input: progress({ ai: 4 }),
      next: "render",
      done: ["voice"],
    },
    {
      when: "recording has started and is not finished",
      input: progress({ recorded: 2, ai: 2, rendered: 5 }),
      next: "record",
      done: ["voice", "render"],
    },
    {
      when: "every sentence is recorded and nothing is rendered",
      input: progress({ recorded: 4 }),
      next: "render",
      done: ["voice", "record"],
    },
    {
      when: "the render is out of date",
      input: progress({ recorded: 4, rendered: 5, stale: true }),
      next: "render",
      done: ["voice", "record"],
    },
    {
      when: "the render is up to date",
      input: progress({ ai: 4, rendered: 5 }),
      next: "export",
      done: ["voice", "render"],
    },
  ])("when $when, $next is next", ({ input, next, done }) => {
    expect(nextOf(input).map((step) => step.id)).toEqual([next]);
    expect(doneOf(input)).toEqual(done);
  });

  it("counts the sentences with a voice and the ones recorded", () => {
    const [voice, record] = stepsOf(progress({ recorded: 1, ai: 2 }), textsOf("en"));
    expect(voice?.detail).toBe("3/4");
    expect(record?.detail).toBe("1/4");
    expect(record?.says).toBe("1 of 4 sentences recorded");
  });

  it.each([
    { recorded: 0, action: "Start recording" },
    { recorded: 2, action: "Continue recording with part 2" },
    { recorded: 4, action: "Record again" },
  ])("with $recorded recorded, the Record step says $action", ({ recorded, action }) => {
    const record = stepsOf(progress({ recorded, ai: 4 - recorded }), textsOf("en"))[1];
    expect(record?.action).toBe(action);
  });

  it.each([
    { rendered: 0, stale: false, action: "Render" },
    { rendered: 5, stale: true, action: "Render" },
    { rendered: 5, stale: false, action: "Show render" },
  ])("a render made at $rendered, stale $stale, offers $action", ({ rendered, stale, action }) => {
    expect(stepsOf(progress({ ai: 4, rendered, stale }), textsOf("en"))[2]?.action).toBe(action);
  });

  it("blocks rendering and exporting while the check finds problems", () => {
    const blocked = stepsOf(progress({ ai: 4, problems: 2 }), textsOf("en"))
      .filter((step) => step.blocked)
      .map((step) => step.id);
    expect(blocked).toEqual(["render", "export"]);
  });

  it.each([
    { language: "en", labels: ["AI voice", "Record", "Render", "Export"] },
    { language: "de", labels: ["KI-Stimme", "Aufnehmen", "Rendern", "Exportieren"] },
  ] as const)("names the steps in $language", ({ language, labels }) => {
    expect(stepsOf(progress({}), textsOf(language)).map((step) => step.label)).toEqual(labels);
  });

  it("says the details, the counts and what a click does in German", () => {
    const steps = (input: Progress) =>
      stepsOf(input, textsOf("de")).map(({ detail, says, action }) => [detail, says, action]);
    expect(steps(progress({ recorded: 1, ai: 3 }))).toEqual([
      ["4/4", "4 von 4 Sätzen haben eine Stimme", "KI-Stimme erzeugen"],
      ["1/4", "1 von 4 Sätzen aufgenommen", "Aufnahme mit Teil 2 fortsetzen"],
      ["fehlt", "noch nicht gerendert", "Rendern"],
      ["MP4", "wird zuerst gerendert", "Rendern, dann MP4 exportieren"],
    ]);
    expect(steps(progress({ recorded: 4, rendered: 1, stale: true })).slice(1, 3)).toEqual([
      ["4/4", "4 von 4 Sätzen aufgenommen", "Erneut aufnehmen"],
      ["veraltet", "veraltet", "Rendern"],
    ]);
    expect(steps(progress({ ai: 4, rendered: 1 })).slice(1)).toEqual([
      ["0/4", "0 von 4 Sätzen aufgenommen", "Aufnahme starten"],
      ["aktuell", "aktuell", "Gerendertes Video zeigen"],
      ["MP4", "MP4 bereit zum Speichern", "MP4 exportieren"],
    ]);
  });
});
