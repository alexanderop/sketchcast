import { expect, it } from "vite-plus/test";
import { advise } from "../advice.ts";
import { checkVideo } from "../rules.ts";
import { linesOf } from "../speech.ts";
import { paceOf } from "../theme.ts";
import { plan } from "../timeline.ts";
import type { Cut, Scene, Video } from "../types.ts";
import { autoEntrance, cutsScene, cutTimes } from "./cuts.ts";

const say = "The notes promised this, and it took three years to arrive.";
const cuts = (list: Cut[]): Scene => ({ type: "cuts", cuts: list, say });
const video = (scenes: Scene[], style?: Video["style"]): Video => ({
  title: "Test",
  ...(style ? { style } : {}),
  parts: [{ name: "One", scenes }],
});
const beat = { at: 0.12, length: 4 };

it("a picture comes in on its word, and the others share the sentence evenly", () => {
  const times = cutTimes(
    { say, cuts: [{ image: "a.png" }, { image: "b.png", on: "three" }, { image: "c.png" }] },
    beat,
  );
  expect(times[0]).toBe(0);
  // "three" starts 37 characters into a sentence of 59.
  expect(times[1]).toBe(2.63);
  expect(times[2]).toBeGreaterThanOrEqual(times[1]! + 0.5);
});

it("a picture comes in at the second its word was heard, not where the text puts it", () => {
  // The speaker pauses after the comma, so "three" is said later than its place in the text.
  const words = "The notes promised this, and it took three years to arrive."
    .split(" ")
    .map((word, i) => ({ word, start: i < 4 ? i * 0.3 : 1 + i * 0.3, end: 0 }));
  const times = cutTimes(
    { say, cuts: [{ image: "a.png" }, { image: "b.png", on: "three" }] },
    { ...beat, words },
  );
  expect(times[1]).toBe(3.22);
});

it("two pictures never cut closer than half a second", () => {
  const times = cutTimes(
    {
      say,
      cuts: [{ image: "a.png" }, { image: "b.png", on: "The" }, { image: "c.png", on: "notes" }],
    },
    beat,
  );
  expect(times).toEqual([0, 0.5, 1]);
});

it("a cuts scene is checked: one file per picture, short words, regions inside, words in order", () => {
  expect(checkVideo(video([cuts([{ image: "a.png" }, { video: "b.webm", on: "three" }])]))).toEqual(
    [],
  );
  const problems = checkVideo(
    video([
      cuts([
        { image: "a.png", video: "b.webm", on: "notes" },
        { image: "a.png", on: "years", caption: "far too many words in here" },
        { image: "a.png", on: "three", zoom: { x: 0.8, y: 0, w: 0.5, h: 0.2 } },
        { video: "b.webm", on: "never said", zoom: { x: 0, y: 0, w: 0.5, h: 0.5 } },
      ]),
    ]),
  );
  expect(problems.join("\n")).toMatch(/picture 1: give it one thing to show/);
  expect(problems.join("\n")).toMatch(/picture 1: the first picture is there from the start/);
  expect(problems.join("\n")).toMatch(/picture 2: the caption has 6 words/);
  expect(problems.join("\n")).toMatch(/picture 3: a region leaves the picture/);
  expect(problems.join("\n")).toMatch(/picture 3: "three" is spoken before/);
  expect(problems.join("\n")).toMatch(/picture 4: "on" is "never said"/);
  expect(problems.join("\n")).toMatch(/picture 4: "zoom" works on an image/);
  expect(checkVideo(video([cuts([])])).join("\n")).toMatch(/0 pictures/);
});

it("a report leaves almost no pause between sentences", () => {
  const report = video([cuts([{ image: "a.png" }]), cuts([{ image: "a.png" }])], "report");
  const clips = linesOf(report).map(() => ({ file: "", length: 2 }));
  const [first, second] = plan(linesOf(report), clips, paceOf(report));
  // 2.32 s, rounded up to whole frames.
  expect(first).toMatchObject({ start: 0, duration: 70 / 30 });
  expect(second!.start).toBe(70 / 30);
  expect(plan(linesOf(report), clips)[0]!.duration).toBe(3);
});

it("every picture of a scene is a timed layer that ends where the next begins", () => {
  const scene = cuts([
    { image: "a.png", marks: [{ x: 0.1, y: 0.1, w: 0.4, h: 0.05 }], tag: "the notes" },
    { video: "b.webm", on: "three", caption: "3 years" },
  ]);
  const sounds: string[] = [];
  const html = cutsScene(
    scene as Extract<Scene, { type: "cuts" }>,
    { start: 0, duration: 4.32, beats: [{ file: "", at: 0.12, length: 4 }] },
    "scene-01",
    (path) => `media/${path}`,
    (_, sound) => sounds.push(sound),
  );
  expect(html).toContain(
    'id="scene-01-c0" class="clip scene-01-cut" data-start="0.00" data-duration="2.63"',
  );
  expect(html).toContain('data-start="2.63" data-duration="1.69" data-media-start="0"');
  expect(html).toContain("THE NOTES");
  expect(html).toContain("3 YEARS");
  expect(sounds).toEqual(["pop"]);
});

it("the critic holds a report to a new picture every few seconds", () => {
  const still = video(
    Array.from({ length: 6 }, () => ({
      ...cuts([{ image: "a.png" }]),
      say: "The notes promised this a long time ago, and it took three whole years to arrive.",
    })),
    "report",
  );
  expect(advise(still).join("\n")).toMatch(/A picture stays for about/);
  const quick = video(
    Array.from({ length: 6 }, () =>
      cuts([
        { image: "a.png", caption: "three years" },
        { graphic: { kind: "count", to: 3, unit: "years" }, on: "three" },
      ]),
    ),
    "report",
  );
  expect(advise(quick).join("\n")).toMatch(/set "speed": 1.2/);
  expect(advise({ ...quick, speed: 1.2 })).toEqual([]);
});

it("a drawn picture is checked against its limits", () => {
  const ok = cuts([
    { graphic: { kind: "grid", count: 20, lit: [2, 3, 5, 7], label: "primes" } },
    {
      graphic: {
        kind: "line",
        from: 0,
        to: 30,
        points: [{ at: 14.1, label: "first zero" }],
        band: { from: 10, to: 20, label: "here" },
      },
      on: "it",
    },
    {
      graphic: {
        kind: "compare",
        bars: [
          { label: "guess", value: 24, text: "24 years" },
          { label: "took", value: 0.11, text: "41 days" },
        ],
      },
      on: "three",
    },
    { graphic: { kind: "count", to: 17_000_000, unit: "lines" }, on: "arrive" },
  ]);
  expect(checkVideo(video([ok]))).toEqual([]);
  const problems = checkVideo(
    video([
      cuts([
        { graphic: { kind: "grid", count: 500, lit: [900] }, image: "a.png" },
        { graphic: { kind: "grid", count: 500, lit: [900] }, on: "notes", tilt: true },
        { graphic: { kind: "line", from: 5, to: 1, points: [] }, on: "this" },
        { graphic: { kind: "compare", bars: [{ label: "a", value: 0, text: "" }] }, on: "three" },
        { graphic: { kind: "count", to: 0, unit: "" }, on: "years" },
        { video: "b.webm", tilt: true, on: "arrive" },
      ]),
    ]),
  ).join("\n");
  expect(problems).toMatch(/picture 1: give it one thing to show/);
  expect(problems).toMatch(/picture 2: the grid has 500 cells/);
  expect(problems).toMatch(/picture 2: "lit" names the cells/);
  expect(problems).toMatch(/picture 2: "zoom", "marks" and "tilt" work on an image/);
  expect(problems).toMatch(/picture 3: the line runs from/);
  expect(problems).toMatch(/picture 4: a comparison holds 2 to 4 bars/);
  expect(problems).toMatch(/picture 5: a count needs a number above 0/);
  expect(problems).toMatch(/picture 6: "tilt" works on an image/);
});

it("draws each kind of graphic into its picture, and tilts a page", () => {
  const scene = cuts([
    { graphic: { kind: "grid", count: 10, lit: [2, 3, 5, 7] } },
    { graphic: { kind: "count", to: 1500, prefix: "$", unit: "a month" }, on: "three" },
    { image: "a.png", tilt: true, on: "arrive" },
  ]);
  const html = cutsScene(
    scene as Extract<Scene, { type: "cuts" }>,
    { start: 0, duration: 4.32, beats: [{ file: "", at: 0.12, length: 4 }] },
    "scene-01",
    (path) => `media/${path}`,
    () => undefined,
  );
  expect(html.match(/scene-01-c0-lit/g)).toHaveLength(5);
  expect(html).toContain('<div id="scene-01-c1-n">$1,500</div>');
  expect(html).toContain("A MONTH");
  expect(html).toContain(
    '<div class="scene-01-tilt"><div class="scene-01-pic" id="scene-01-c2-pic">',
  );
});

it("draws notes, a header, a dimmed picture and a punch, and checks them", () => {
  const scene = cuts([
    {
      image: "a.png",
      header: "the old way",
      punch: true,
      dim: true,
      notes: [
        { note: "box", x: 0.1, y: 0.2, w: 0.3, h: 0.1 },
        { note: "arrow", from: { x: 0.8, y: 0.5 }, to: { x: 0.45, y: 0.25 }, text: "this line" },
        { note: "sticker", text: "always true", x: 0.5, y: 0.6, color: "yellow" },
        { note: "point", x: 0.2, y: 0.8 },
      ],
    },
    {
      graphic: {
        kind: "quote",
        text: "It compiles. Nobody read it.",
        mark: "Nobody read it",
        by: "a reviewer",
      },
      on: "three",
    },
  ]);
  expect(checkVideo(video([scene]))).toEqual([]);
  const html = cutsScene(
    scene as Extract<Scene, { type: "cuts" }>,
    { start: 0, duration: 4.32, beats: [{ file: "", at: 0.12, length: 4 }] },
    "scene-01",
    (path) => `media/${path}`,
    () => undefined,
  );
  expect(html).toContain('class="scene-01-kick" id="scene-01-c0-kick"');
  expect(html).toContain("THE OLD WAY");
  expect(html).toContain('class="scene-01-dim"');
  expect(html).toContain('id="scene-01-c0-note1-line"');
  expect(html).toContain("ALWAYS TRUE");
  expect(html).toContain('<span id="scene-01-c1-mark">Nobody read it</span>');

  const problems = checkVideo(
    video([
      cuts([
        {
          image: "a.png",
          header: "far too many words up here",
          notes: [
            { note: "box", x: 0.9, y: 0.2, w: 0.3, h: 0.1 },
            { note: "sticker", text: "", x: 0.5, y: 0.5 },
          ],
        },
        {
          graphic: { kind: "logos", logos: ["a.png", "b.png", "c.png"], joiner: "vs" },
          on: "this",
        },
        { graphic: { kind: "quote", text: "Short.", mark: "long", by: "" }, on: "three" },
      ]),
    ]),
  ).join("\n");
  expect(problems).toMatch(/picture 1: the header has 6 words/);
  expect(problems).toMatch(/picture 1: a box leaves the picture/);
  expect(problems).toMatch(/picture 1: a sticker needs its words/);
  expect(problems).toMatch(/picture 2: a "joiner" stands between exactly two logos/);
  expect(problems).toMatch(/picture 3: "mark" is not part of the quote/);
  expect(problems).toMatch(/picture 3: "by" names who said it/);
});

it("a faster AI voice is another clip, and the speed has limits", () => {
  const plain = linesOf(video([cuts([{ image: "a.png" }])]));
  const fast = linesOf({ ...video([cuts([{ image: "a.png" }])]), speed: 1.2 });
  expect(plain[0]!.tempo).toBe(1);
  expect(fast[0]!.tempo).toBe(1.2);
  expect(fast[0]!.hash).not.toBe(plain[0]!.hash);
  // Your own recording is found by the sentence, whatever the speed.
  expect(fast[0]!.sayHash).toBe(plain[0]!.sayHash);
  expect(checkVideo({ ...video([cuts([{ image: "a.png" }])]), speed: 3 }).join()).toMatch(
    /"speed" is 3/,
  );
});

it("a report moves about one picture in three in, never the same way twice in a row", () => {
  const picked = Array.from({ length: 30 }, (_, scene) =>
    [0, 1, 2].map((index) => autoEntrance(scene, index)),
  ).flat();
  const moving = picked.filter((kind) => kind !== "cut");
  expect(moving.length / picked.length).toBeGreaterThan(0.25);
  expect(moving.length / picked.length).toBeLessThan(0.4);
  expect(new Set(moving).size).toBeGreaterThanOrEqual(4);
  // The first picture of a scene has nothing under it to push away.
  for (let scene = 0; scene < 30; scene++) {
    expect(["push", "rise"]).not.toContain(autoEntrance(scene, 0));
  }
});

it("the picture before one that moves in stays under it, and leaves the same way", () => {
  const scene = cuts([{ image: "a.png" }, { image: "b.png", on: "three", in: "push" }]);
  const html = cutsScene(
    scene as Extract<Scene, { type: "cuts" }>,
    { start: 0, duration: 4.32, beats: [{ file: "", at: 0.12, length: 4 }] },
    "scene-01",
    (path) => `media/${path}`,
    () => undefined,
  );
  // 2.63 s of its own, and 0.3 s more while the next one slides over it.
  expect(html).toContain(
    'id="scene-01-c0" class="clip scene-01-cut" data-start="0.00" data-duration="2.93"',
  );
  expect(html).toContain('tl.to("#scene-01-c0-kick", { x: -1920, duration: 0.3');
  expect(html).toContain('tl.fromTo("#scene-01-c1-kick", { x: 1920 }, { x: 0, duration: 0.3');
  // A script that names no entrance, outside a report, cuts hard.
  const plain = cutsScene(
    cuts([{ image: "a.png" }, { image: "b.png", on: "three" }]) as Extract<Scene, { type: "cuts" }>,
    { start: 0, duration: 4.32, beats: [{ file: "", at: 0.12, length: 4 }] },
    "scene-01",
    (path) => `media/${path}`,
    () => undefined,
  );
  expect(plain).not.toContain("c1-kick");
});
