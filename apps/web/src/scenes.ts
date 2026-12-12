// What the editor knows about each kind of scene: its name, and what a new one starts as.
import { canvas, say, flow, label, meter, onWord, enter } from "@sketchcast/core/motion";
import { LIMITS } from "@sketchcast/core/limits";
import type { SceneData } from "./domain/Draft.ts";
import type { Look } from "./ui/KindLook.ts";

export { LIMITS };

// The picker shows the kinds in these sections, in this order.
export const KIND_GROUPS = [
  { group: "real", title: "Real material" },
  { group: "code", title: "Code" },
  { group: "diagram", title: "Diagrams" },
  { group: "text", title: "Text and numbers" },
] as const;
export type KindGroup = (typeof KIND_GROUPS)[number]["group"];

export const KINDS: {
  type: string;
  label: string;
  hint: string;
  group: KindGroup;
  look: Look;
  blank: (firstShot?: string, firstClip?: string) => SceneData;
}[] = [
  {
    type: "code",
    label: "Code",
    group: "code",
    look: "code",
    hint: "A few lines of floating code",
    blank: () => ({
      type: "code",
      lang: "ts",
      code: "const answer = 42",
      say: "Say what this code shows.",
    }),
  },
  {
    type: "shot",
    label: "Screenshot",
    group: "real",
    look: "shot",
    hint: "A real page, with a zoom",
    blank: (shot) => ({
      type: "shot",
      image: shot ? `shots/${shot}` : "",
      say: "Say what this page shows.",
    }),
  },
  {
    type: "clip",
    label: "Recording",
    group: "real",
    look: "clip",
    hint: "A screen recording of it working",
    blank: (_, clip) => ({
      type: "clip",
      video: clip ? `clips/${clip}` : "",
      say: "Say what happens in the recording.",
    }),
  },
  {
    type: "cuts",
    label: "Fast cuts",
    group: "real",
    look: "cuts",
    hint: "Several pictures under one sentence",
    blank: (shot) => ({
      type: "cuts",
      cuts: [{ image: shot ? `shots/${shot}` : "" }, { image: shot ? `shots/${shot}` : "" }],
      say: "Say one sentence that the pictures follow.",
    }),
  },
  {
    type: "blocks",
    label: "Before and after",
    group: "code",
    look: "split",
    hint: "Two pieces of code, side by side",
    blank: () => ({
      type: "blocks",
      layout: "split",
      blocks: [
        { id: "old", block: "code", lang: "ts", code: "doItByHand({\n  every: 'time',\n})" },
        { id: "bad", block: "verdict", ok: false, text: "by hand" },
        { id: "new", block: "code", lang: "ts", code: "doIt()", side: "right" },
        { id: "good", block: "verdict", ok: true, text: "one call", side: "right" },
      ],
      steps: [
        {
          say: "This is the old way.",
          moves: [
            { on: "bad", do: "pop" },
            { on: "new", do: "enter" },
            { on: "good", do: "pop" },
          ],
        },
      ],
    }),
  },
  {
    type: "blocks",
    label: "Code that changes",
    group: "code",
    look: "morph",
    hint: "Code morphs from one version to the next",
    blank: () => ({
      type: "blocks",
      blocks: [
        { id: "code", block: "code", lang: "ts", code: "function greet () {\n  return 'hi'\n}" },
      ],
      steps: [
        { say: "Start with the code as it is." },
        {
          say: "Then say what changes.",
          moves: [
            {
              on: "code",
              do: "morph",
              to: "function greet (name: string) {\n  return `hi ${name}`\n}",
            },
          ],
        },
      ],
    }),
  },
  {
    type: "blocks",
    label: "Terminal",
    group: "code",
    look: "term",
    hint: "Commands typed out, with their output",
    blank: () => ({
      type: "blocks",
      blocks: [{ id: "term", block: "terminal", lines: ["$ pnpm add vue@latest", "+ vue 3.6.0"] }],
      steps: [
        {
          say: "Say what you install or run.",
          moves: [
            { on: "term", do: "reveal" },
            { on: "term", do: "reveal" },
          ],
        },
      ],
    }),
  },
  {
    type: "blocks",
    label: "Numbers",
    group: "text",
    look: "bars",
    hint: "A bar chart for a benchmark or a size",
    blank: () => ({
      type: "blocks",
      blocks: [
        { id: "title", block: "text", text: "bundle size", style: "hand" },
        {
          id: "chart",
          block: "chart",
          unit: " kB",
          best: "low",
          bars: [
            { label: "before", value: 48 },
            { label: "after", value: 12 },
          ],
        },
      ],
      steps: [{ say: "Say what was measured and who wins." }],
    }),
  },
  {
    type: "blocks",
    label: "Files",
    group: "code",
    look: "tree",
    hint: "A file tree, with the file that matters",
    blank: () => ({
      type: "blocks",
      blocks: [
        {
          id: "files",
          block: "tree",
          lines: ["src/", "  components/", "    App.vue", "  main.ts"],
        },
      ],
      steps: [
        {
          say: "Say where the file lives.",
          moves: [{ on: "files", do: "highlight", lines: [3] }],
        },
      ],
    }),
  },
  {
    type: "statement",
    label: "Statement",
    group: "text",
    look: "statement",
    hint: "A claim in capitals",
    blank: () => ({
      type: "statement",
      text: "One clear claim.",
      say: "Say the claim as a full sentence.",
    }),
  },
  {
    type: "keyword",
    label: "Keyword",
    group: "text",
    look: "keyword",
    hint: "One word in the middle",
    blank: () => ({ type: "keyword", text: "keyword", say: "Name the thing." }),
  },
  {
    type: "sketch",
    label: "Diagram",
    group: "diagram",
    look: "sketch",
    hint: "Hand-drawn, built in steps",
    blank: () => ({
      type: "sketch",
      rows: [
        [
          { id: "a", text: "First" },
          { id: "b", text: "Second", box: true },
        ],
      ],
      lines: [{ from: "a", to: "b", arrow: true }],
      steps: [{ show: ["a", "b", "a-b"], say: "Say what the diagram shows." }],
    }),
  },
  {
    type: "canvas",
    label: "Whiteboard",
    group: "diagram",
    look: "canvas",
    hint: "Shapes, words and code you place by hand",
    blank: () => ({
      type: "canvas",
      items: [
        { id: "left", is: "rect", x: 0.14, y: 0.36, w: 0.24, h: 0.26, text: "This", fill: true },
        { id: "right", is: "ellipse", x: 0.62, y: 0.36, w: 0.24, h: 0.26, text: "That" },
        { id: "arrow", is: "arrow", x: 0.4, y: 0.49, w: 0.2, h: 0 },
      ],
      steps: [
        { say: "Say what the first thing is." },
        {
          say: "Say how it gets to the second.",
          moves: [
            { on: "arrow", do: "enter", how: "draw" },
            { on: "right", do: "enter", after: 0.4 },
          ],
        },
      ],
    }),
  },
  {
    type: "canvas",
    label: "Animated flow",
    group: "diagram",
    look: "canvas",
    hint: "Pass a signal between cards on spoken words",
    blank: () => {
      const route = flow([
        { id: "request", text: "Request", cue: "request" },
        { id: "build", text: "Build", cue: "build", color: "accent" },
        { id: "review", text: "Review", cue: "review", color: "good" },
      ]);
      return {
        ...canvas(
          route.items,
          say("Start with a request, build the change, then review it.", route.moves),
        ),
      };
    },
  },
  {
    type: "canvas",
    label: "Animated meter",
    group: "diagram",
    look: "canvas",
    hint: "Animate a value past a threshold",
    blank: () => {
      const gauge = meter("score", [0.14, 0.47, 0.72, 0.06], 20, 100, 70);
      return {
        ...canvas(
          [
            ...gauge.items,
            label("goal", "Target 70%", [0.49, 0.62, 0.31, 0.06], "yellow"),
            label("result", "90%", [0.3, 0.19, 0.4, 0.15], "good"),
          ],
          say(
            "Our score rises above the target to ninety percent.",
            onWord("rises", gauge.to(90, 1.1)),
            onWord("ninety", enter("result", "zoom")),
          ),
        ),
      };
    },
  },
  {
    type: "diagram",
    label: "Sequence",
    group: "diagram",
    look: "sequence",
    hint: "Who sends what to whom",
    blank: () => ({
      type: "diagram",
      diagram: {
        kind: "sequence",
        actors: [
          { id: "a", text: "Browser" },
          { id: "b", text: "Server" },
        ],
        messages: [
          { id: "ask", from: "a", to: "b", text: "request" },
          { id: "answer", from: "b", to: "a", text: "response", reply: true },
        ],
      },
      steps: [{ show: ["a", "b", "ask", "answer"], say: "Say who talks to whom." }],
    }),
  },
  {
    type: "diagram",
    label: "Timeline",
    group: "diagram",
    look: "timeline",
    hint: "What happened when",
    blank: () => ({
      type: "diagram",
      diagram: {
        kind: "timeline",
        events: [
          { id: "first", when: "2020", text: "It starts" },
          { id: "then", when: "2026", text: "It ships" },
        ],
      },
      steps: [{ show: ["first", "then"], say: "Say what happened, in order." }],
    }),
  },
  {
    type: "diagram",
    label: "Mind map",
    group: "diagram",
    look: "mindmap",
    hint: "An idea and its branches",
    blank: () => ({
      type: "diagram",
      diagram: {
        kind: "mindmap",
        root: "Idea",
        branches: [
          { id: "one", text: "First", leaves: [{ id: "one-a", text: "a detail" }] },
          { id: "two", text: "Second" },
        ],
      },
      steps: [{ show: ["one", "one-a", "two"], say: "Say how the idea branches." }],
    }),
  },
  {
    type: "camera",
    label: "On camera",
    group: "real",
    look: "camera",
    hint: "Just you, filling the whole picture",
    blank: () => ({ type: "camera", say: "Say it to the viewer." }),
  },
];

// A blocks scene and a diagram come in several kinds, so they are named by their type.
export const labelOf = (type: string) =>
  type === "blocks"
    ? "Blocks"
    : type === "canvas"
      ? "Canvas"
      : type === "diagram"
        ? "Diagram"
        : (KINDS.find((kind) => kind.type === type)?.label ?? type);
export const wordsIn = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
/** The sentences a scene speaks: one, or one per step of a diagram. */
export const sentencesOf = (scene: SceneData): string[] =>
  scene.steps ? scene.steps.map((step) => step.say) : [scene.say ?? ""];
