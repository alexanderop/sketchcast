import { expect, it } from "vite-plus/test";
import { advise } from "./advice.ts";
import { filesOf } from "./files.ts";
import { checkVideo } from "./rules.ts";
import { linesOf, toSpeech } from "./speech.ts";
import { placeSound, SOUNDS } from "./sound.ts";
import { plan } from "./timeline.ts";
import type { Video } from "./types.ts";

const video: Video = {
  title: "Test",
  pronounce: { WebMCP: "web M C P" },
  parts: [
    {
      name: "Hook",
      scenes: [{ type: "keyword", text: "@tool", say: "WebMCP has list_targets()." }],
    },
    {
      name: "How",
      scenes: [
        {
          type: "sketch",
          rows: [[{ id: "a", text: "A" }], [{ id: "b", text: "B", box: true }]],
          lines: [{ from: "a", to: "b" }],
          steps: [
            { show: ["a"], say: "First A." },
            { show: ["a-b", "b"], say: "Then B." },
          ],
        },
      ],
    },
  ],
};

it("a valid script has no problems", () => {
  expect(checkVideo(video)).toEqual([]);
});

it("a shot names a file that must be in the video's folder", () => {
  const shot: Video = {
    title: "Shot",
    parts: [
      {
        name: "Proof",
        scenes: [{ type: "shot", image: "shots/page.png", say: "Here is the page." }],
      },
    ],
  };
  expect(checkVideo(shot, filesOf(["shots/page.png"]))).toEqual([]);
  expect(checkVideo(shot, filesOf([]))[0]).toMatch(/there is no file shots\/page.png/);
});

it("code longer than five lines is rejected", () => {
  const problems = checkVideo({
    title: "t",
    parts: [
      {
        name: "p",
        scenes: [{ type: "code", lang: "ts", code: "1\n2\n3\n4\n5\n6", say: "Too long." }],
      },
    ],
  });
  expect(problems.join(" ")).toMatch(/6 lines of code/);
});

it("a step that shows an unknown id is rejected, and so is a node no step shows", () => {
  const problems = checkVideo({
    title: "t",
    parts: [
      {
        name: "p",
        scenes: [
          {
            type: "sketch",
            rows: [
              [
                { id: "a", text: "A" },
                { id: "b", text: "B" },
              ],
            ],
            steps: [{ show: ["a", "nope"], say: "Hi." }],
          },
        ],
      },
    ],
  });
  expect(problems.join(" ")).toMatch(/"nope", which is not a node id/);
  expect(problems.join(" ")).toMatch(/"b" is never shown/);
});

it("speech text drops code punctuation and uses the pronunciation list", () => {
  expect(toSpeech("WebMCP has list_targets().", video.pronounce)).toBe(
    "web M C P has list targets.",
  );
});

it("a screenshot scene needs a region inside the image and a short label", () => {
  const problems = checkVideo({
    title: "t",
    parts: [
      {
        name: "p",
        scenes: [
          {
            type: "shot",
            image: "shots/x.png",
            focus: { x: 0.8, y: 0, w: 0.4, h: 0.2 },
            label: "one two three four five",
            say: "Look.",
          },
        ],
      },
    ],
  });
  expect(problems.join(" ")).toMatch(/focus region leaves the image/);
  expect(problems.join(" ")).toMatch(/label has 5 words/);
});

it("a recording belongs to the sentence, the AI clip to its pronunciation", () => {
  const [line] = linesOf(video);
  const [respelled] = linesOf({ ...video, pronounce: { WebMCP: "web em see pee" } });
  expect(line!.sayHash).toBe(respelled!.sayHash);
  expect(line!.hash).not.toBe(respelled!.hash);
});

it("scenes follow the voice: lead, clip, gap, clip, tail", () => {
  const lines = linesOf(video);
  const [first, second] = plan(
    lines,
    lines.map((_, i) => ({ file: `${i}.mp3`, length: i + 1 })),
  );
  expect(first).toEqual({ start: 0, duration: 2, beats: [{ file: "0.mp3", at: 0.3, length: 1 }] });
  expect(second!.start).toBe(2);
  expect(second!.beats.map((b) => b.at)).toEqual([0.3, 2.65]);
  // 6.35 s, rounded up to whole frames so a scene starts on a frame.
  expect(second!.duration).toBe(191 / 30);
});

it("a sound starts early enough that its peak lands one frame after the picture", () => {
  const pop = placeSound(10, "pop", 0);
  expect(Math.abs(pop.start + SOUNDS.pop.peak - (10 + 1 / 30)) < 0.001).toBeTruthy();
});

it("the whoosh is not the same take twice in a row", () => {
  expect(placeSound(1, "whoosh", 0).rate).not.toBe(placeSound(2, "whoosh", 1).rate);
});

it("a blocks scene needs moves on real blocks, and morph only on code", () => {
  const problems = checkVideo({
    title: "t",
    parts: [
      {
        name: "p",
        scenes: [
          {
            type: "blocks",
            blocks: [{ id: "a", block: "text", text: "Hello" }],
            steps: [
              {
                say: "Hi.",
                moves: [
                  { on: "nope", do: "enter" },
                  { on: "a", do: "morph", to: "x" },
                ],
              },
            ],
          },
        ],
      },
    ],
  });
  expect(problems.join(" ")).toMatch(/"nope", which is not a block/);
  expect(problems.join(" ")).toMatch(/"morph" only works on a code block/);
});

it("a thing never leaves before it comes in", () => {
  const scene = (steps: ReadonlyArray<{ say: string; moves?: ReadonlyArray<unknown> }>) =>
    checkVideo({
      title: "t",
      parts: [
        {
          name: "p",
          scenes: [
            {
              type: "canvas",
              items: [
                { id: "a", is: "rect", x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
                { id: "b", is: "rect", x: 0.5, y: 0.1, w: 0.2, h: 0.2 },
              ],
              steps,
            },
          ],
        },
      ],
    } as Video);
  const early = scene([
    { say: "One.", moves: [{ on: "a", do: "leave" }] },
    { say: "Two.", moves: [{ on: "a", do: "enter" }] },
  ]);
  expect(early.join(" ")).toMatch(/"a" leaves in step 1 before it comes in, in step 2/);
  // Earlier in the same sentence, and given away by a swap before a swap brings it in.
  expect(
    scene([
      {
        say: "One.",
        moves: [
          { on: "a", do: "enter", after: 2 },
          { on: "a", do: "leave" },
        ],
      },
    ]),
  ).toHaveLength(1);
  expect(
    scene([
      { say: "One.", moves: [{ on: "b", do: "swap", with: "c" }] },
      { say: "Two.", moves: [{ on: "a", do: "swap", with: "b" }] },
    ]).join(" "),
  ).toMatch(/"b" leaves in step 1 before it comes in, in step 2/);
  // In order, it is fine.
  expect(
    scene([
      { say: "One.", moves: [{ on: "a", do: "enter" }] },
      { say: "Two.", moves: [{ on: "a", do: "leave" }] },
    ]),
  ).toEqual([]);
});

it("code that a block morphs into has to fit too", () => {
  const problems = checkVideo({
    title: "t",
    parts: [
      {
        name: "p",
        scenes: [
          {
            type: "blocks",
            blocks: [{ id: "c", block: "code", lang: "ts", code: "a" }],
            steps: [{ say: "Hi.", moves: [{ on: "c", do: "morph", to: "1\n2\n3\n4\n5\n6" }] }],
          },
        ],
      },
    ],
  });
  expect(problems.join(" ")).toMatch(/has 6 lines/);
});

it("leaves structure, narration and scene choices to the author across categories", () => {
  const card = { type: "statement" as const, text: "Hello", say: "Welcome to this video." };
  for (const style of ["explainer", "tutorial", "report"] as const) {
    expect(
      advise({
        style,
        title: "What happened and why",
        parts: [
          { name: "Intro", scenes: [card] },
          { name: "Story", scenes: Array.from({ length: 12 }, () => card) },
          { name: "End", scenes: [card] },
        ],
      }),
    ).toEqual([]);
  }
});

it("a thumbnail is a few words", () => {
  const base = {
    title: "T",
    parts: [
      { name: "P", scenes: [{ type: "keyword" as const, text: "ref", say: "It is called ref." }] },
    ],
  };
  expect(checkVideo({ ...base, thumbnail: { text: "Stop writing watchers" } })).toEqual([]);
  expect(
    checkVideo({ ...base, thumbnail: { text: "This thumbnail has far too many words" } })[0]!,
  ).toMatch(/thumbnail/);
});

it("a move has to fit the kind of block it is on", () => {
  const scene = (move: object) => ({
    title: "T",
    parts: [
      {
        name: "P",
        scenes: [
          {
            type: "blocks" as const,
            blocks: [{ id: "t", block: "terminal" as const, lines: ["$ pnpm dev"] }],
            steps: [{ say: "Run it.", moves: [move as never] }],
          },
        ],
      },
    ],
  });
  expect(checkVideo(scene({ on: "t", do: "reveal" }))).toEqual([]);
  expect(checkVideo(scene({ on: "t", do: "morph", to: "x" }))[0]!).toMatch(/morph/);
  expect(checkVideo(scene({ on: "t", do: "highlight", lines: [1] }))[0]!).toMatch(/highlight/);
});

it("filmed footage gets no voice and lasts as long as the footage", async () => {
  const { voiceClips } = await import("./voice.ts");
  const film: Video = {
    title: "T",
    parts: [
      {
        name: "P",
        scenes: [{ type: "clip", video: "clips/none.mp4", sound: true, say: "Me, on camera." }],
      },
    ],
  };
  // The file does not exist here, so the scene falls back to three seconds of footage and never asks for a voice.
  const [clip] = voiceClips(film, "/nonexistent", linesOf(film));
  expect(clip!.file).toBe("");
  expect(clip!.length > 1).toBeTruthy();
});

it("allows article storyboards made entirely of focused screenshots", () => {
  const shot = {
    type: "shot" as const,
    image: "shots/page.png",
    focus: { x: 0, y: 0, w: 1, h: 1 },
    say: "This is the passage.",
  };
  expect(
    advise({
      title: "Article",
      source: "https://example.com",
      parts: [{ name: "Article", scenes: Array.from({ length: 40 }, () => shot) }],
    }),
  ).toEqual([]);
});

it("the critic asks to split a diagram that would be drawn small", () => {
  const node = (id: string) => ({ id, text: id });
  const sketch = (rows: string[][]): Video => ({
    title: "Diagram",
    parts: [
      {
        name: "Part",
        scenes: [
          {
            type: "sketch",
            rows: rows.map((row) => row.map(node)),
            steps: [{ show: rows.flat(), say: "Here is the system." }],
          },
        ],
      },
    ],
  });
  expect(advise(sketch([["a", "b"], ["c"]])).join(" ")).not.toMatch(/drawn small/);
  expect(advise(sketch([["a"], ["b"], ["c"]])).join(" ")).toMatch(
    /3 rows and 3 nodes is drawn small/,
  );
  expect(advise(sketch([["a", "b", "c", "d", "e", "f"]])).join(" ")).toMatch(/drawn small/);
});

it("a video made only as a Short is held to under a minute", () => {
  const scene = { type: "statement" as const, text: "Hi.", say: "One two three four five six." };
  const video = (scenes: number): Video => ({
    title: "Short",
    format: "short",
    parts: [{ name: "Part", scenes: Array.from({ length: scenes }, () => scene) }],
  });

  expect(advise(video(5)).join(" ")).not.toMatch(/made only as a Short/);
  expect(advise(video(20)).join(" ")).toMatch(/made only as a Short/);
});
