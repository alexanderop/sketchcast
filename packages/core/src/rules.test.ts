import { expect, it } from "vite-plus/test";
import { advise } from "./advice.ts";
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

it("the critic asks for real material and a real opening", () => {
  const card = { type: "statement" as const, text: "A claim.", say: "A claim." };
  const advice = advise({
    title: "t",
    parts: [{ name: "p", scenes: [card, card, card, card, card, card] }],
  });
  expect(advice.join(" ")).toMatch(/Only 0 of 6 scenes show something real/);
  expect(advice.join(" ")).toMatch(/opens on a card/);
  expect(advice.join(" ")).toMatch(/three statement cards in a row/);
});

it("the critic is quiet about a script that follows the format", () => {
  const focus = { x: 0.1, y: 0.2, w: 0.5, h: 0.1 };
  const shot = { type: "shot" as const, image: "shots/a.png", focus, say: "A real page." };
  const code = { type: "code" as const, lang: "ts", code: "a()", say: "Real code." };
  expect(
    advise({ title: "t", parts: [{ name: "p", scenes: [code, shot, code, shot, code, shot] }] }),
  ).toEqual([]);
});

it("the critic asks an explainer for one question, a roadmap and a check in every part", () => {
  const shot = { type: "shot" as const, image: "shots/a.png", say: "A real page." };
  const code = { type: "code" as const, lang: "ts", code: "a()", say: "Real code." };
  const part = (name: string, proof: boolean) => ({
    name,
    scenes: proof ? [code, shot, code] : [code, code, code],
  });
  const flat = advise({
    title: "How it works (and how to build your own)",
    parts: [part("Hook", true), part("The stack", false), part("My take", true)],
  }).join(" ");
  expect(flat).toMatch(/promises two things/);
  expect(flat).toMatch(/never says where the video is going/);
  expect(flat).toMatch(/Nothing in "The stack" shows the claim being true/);

  const asked = { ...shot, say: "So what is actually running when you hit send?" };
  const sharp = advise({
    title: "How it works",
    parts: [
      { name: "Hook", scenes: [asked, code, shot] },
      part("The walk", true),
      part("My take", true),
    ],
  }).join(" ");
  expect(sharp).not.toMatch(/promises two things/);
  expect(sharp).not.toMatch(/never says where the video is going/);
  expect(sharp).not.toMatch(/shows the claim being true/);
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

it("the critic holds an article recap to a short length and does not ask for a demo", () => {
  const scene = (words: number) => ({
    type: "shot" as const,
    image: "shots/a.png",
    say: Array(words).fill("word").join(" "),
  });
  const recap = (scenes: number): Video => ({
    title: "Recap",
    source: "https://example.com/post",
    parts: [{ name: "Part", scenes: Array.from({ length: scenes }, () => scene(12)) }],
  });
  expect(advise(recap(10)).join(" ")).not.toMatch(/shown running/);
  expect(advise(recap(20)).join(" ")).not.toMatch(/at most two minutes/);
  expect(advise(recap(30)).join(" ")).toMatch(/at most two minutes/);
});

it("the critic wants a recap to explain with pictures, not to show the article", () => {
  const shot = { type: "shot" as const, image: "shots/a.png", say: "They found it." };
  const card = { type: "statement" as const, text: "One idea.", say: "Here is the idea." };
  const recap = (shots: number): Video => ({
    title: "Recap",
    source: "https://example.com/post",
    parts: [
      {
        name: "Part",
        scenes: Array.from({ length: 8 }, (_, index) => (index < 8 - shots ? card : shot)),
      },
    ],
  });
  expect(advise(recap(5)).join(" ")).toMatch(/5 of 8 scenes are screenshots of the article/);
  expect(advise(recap(2)).join(" ")).not.toMatch(/screenshots of the article/);
  // A recap is not pushed to add real material the way other videos are.
  expect(advise(recap(1)).join(" ")).not.toMatch(/show something real/);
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

it("the critic judges a tutorial by its own measure", () => {
  const code = {
    type: "code" as const,
    lang: "ts",
    code: "a()",
    say: Array(12).fill("word").join(" "),
  };
  const grows = {
    type: "blocks" as const,
    blocks: [{ id: "code", block: "code" as const, lang: "ts", code: "a()" }],
    steps: [
      { say: "It starts small." },
      { say: "Then it grows.", moves: [{ on: "code", do: "morph" as const, to: "a()\nb()" }] },
    ],
  };
  const video = (
    scenes: number,
    style?: "tutorial",
    first: Video["parts"][number]["scenes"] = [],
  ): Video => ({
    title: "Tutorial",
    ...(style ? { style } : {}),
    parts: [{ name: "Part", scenes: [...first, ...Array.from({ length: scenes }, () => code)] }],
  });

  expect(advise(video(40)).join(" ")).toMatch(/show something real/);
  expect(advise(video(40)).join(" ")).toMatch(/One idea fits in one to three/);

  const tutorial = advise(video(40, "tutorial")).join(" ");
  expect(tutorial).not.toMatch(/show something real/);
  expect(tutorial).not.toMatch(/One idea fits in one to three/);
  expect(tutorial).toMatch(/shown running/);
  expect(tutorial).toMatch(/The code never grows on screen/);

  expect(advise(video(40, "tutorial", [grows])).join(" ")).not.toMatch(/never grows/);
  expect(advise(video(70, "tutorial")).join(" ")).toMatch(/A tutorial is three to five/);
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

const spoken = (wordCounts: number[], fields: Partial<Video> = {}): Video => ({
  title: "Target",
  ...fields,
  parts: [
    {
      name: "Part",
      scenes: wordCounts.map((count) => ({
        type: "statement" as const,
        text: "One idea.",
        say: Array(count).fill("word").join(" "),
      })),
    },
  ],
});
const lengthTips = (video: Video) =>
  advise(video).filter((line) => line.startsWith("This runs about"));

it("a target length replaces the length tip and says how much over", () => {
  const script = spoken([...Array<number>(23).fill(12), 10], { targetSeconds: 90 });
  expect(lengthTips(script)).toEqual([
    "This runs about 130 seconds, 40 seconds over the 90-second target. Cut a side point, or raise the target.",
  ]);
});

it("a script one second over its target says so in the singular", () => {
  const script = spoken([...Array<number>(16).fill(12), 5], { targetSeconds: 89 });
  expect(lengthTips(script)).toEqual([
    "This runs about 90 seconds, 1 second over the 89-second target. Cut a side point, or raise the target.",
  ]);
});

it("a script at its target gets no length tip", () => {
  expect(lengthTips(spoken([...Array<number>(16).fill(12), 5], { targetSeconds: 90 }))).toEqual([]);
});

it.each([
  { style: "Short-only", scenes: 15, fields: { format: "short" }, tip: /made only as a Short/ },
  {
    style: "recap",
    scenes: 30,
    fields: { source: "https://example.com/post" },
    tip: /at most two minutes/,
  },
  {
    style: "tutorial",
    scenes: 70,
    fields: { style: "tutorial" },
    tip: /A tutorial is three to five/,
  },
  { style: "report", scenes: 100, fields: { style: "report" }, tip: /A report is three to six/ },
  { style: "explainer", scenes: 40, fields: {}, tip: /One idea fits in one to three/ },
] satisfies { style: string; scenes: number; fields: Partial<Video>; tip: RegExp }[])(
  "a target replaces the fixed length of the $style style",
  ({ scenes, fields, tip }) => {
    const script = (targetSeconds?: number) =>
      spoken(Array<number>(scenes).fill(12), {
        ...fields,
        ...(targetSeconds === undefined ? {} : { targetSeconds }),
      });

    expect(advise(script()).join(" ")).toMatch(tip);

    expect(lengthTips(script(1000))).toEqual([]);

    const over = advise(script(30));
    expect(over.filter((line) => /-second target/.test(line))).toHaveLength(1);
    expect(over.join(" ")).not.toMatch(tip);
  },
);

it("an invalid target is a problem", () => {
  for (const targetSeconds of [-5, 0, 0.4, "90" as unknown as number]) {
    expect(checkVideo({ ...video, targetSeconds })).toEqual([
      expect.stringMatching(
        /^"targetSeconds" is .+\. A target length is a number of seconds, 1 or more, like 90\.$/,
      ),
    ]);
  }
  expect(checkVideo({ ...video, targetSeconds: 90 })).toEqual([]);
});
