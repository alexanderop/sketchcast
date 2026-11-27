import { Case } from "@effect/ui/testing";

import type { SceneData } from "./domain/Draft.ts";
import { SceneFormHost } from "../test/SceneFormHost.ts";
import type { SceneFormProps } from "./SceneForm.ts";

// The two pictures of the `cuts` scene: a page with a marker and a name tag, then a recording.
export const sourceCut = {
  image: "shots/release.png",
  marks: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.06 }],
  tag: "the release notes",
};
export const demoCut = { video: "clips/demo.webm", on: "runs", caption: "it works" };

// One scene of each type, as `videos/showcase/script.json` has them.
export const showcase = {
  code: {
    type: "code",
    lang: "ts",
    code: "/** @tool */\nfunction addToCart (sku: string) {\n  cart.value.push(sku)\n}",
    focus: [1],
    verdict: { ok: true, text: "an agent can call this" },
    say: "One comment turns this function into a tool.",
  },
  shot: {
    type: "shot",
    image: "shots/release.png",
    focus: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
    label: "shipped in 4.4",
    say: "This shipped in the last release.",
  },
  clip: {
    type: "clip",
    video: "clips/demo.webm",
    label: "sold out = refused",
    say: "Here the agent adds oolong, and the sold out matcha is refused.",
  },
  cuts: {
    type: "cuts",
    cuts: [sourceCut, demoCut],
    say: "A report shows the source, then how it runs.",
  },
  diagram: {
    type: "diagram",
    diagram: {
      kind: "sequence",
      actors: [
        { id: "agent", text: "Agent" },
        { id: "page", text: "Your page" },
      ],
      messages: [{ id: "ask", from: "agent", to: "page", text: "list tools" }],
    },
    steps: [{ show: ["agent", "page", "ask"], say: "The agent asks the page." }],
  },
  blocks: {
    type: "blocks",
    blocks: [
      {
        id: "c",
        block: "code",
        lang: "ts",
        code: "function addToCart (sku: string) {\n  cart.value.push(sku)\n}",
      },
    ],
    steps: [
      { say: "Take a normal function." },
      {
        say: "Add one line above it.",
        moves: [
          {
            on: "c",
            do: "morph",
            to: "/** @tool */\nfunction addToCart (sku: string) {\n  cart.value.push(sku)\n}",
          },
        ],
      },
      { say: "Only that line is new.", moves: [{ on: "c", do: "highlight", lines: [1] }] },
    ],
  },
  statement: {
    type: "statement",
    kicker: "Tip 3",
    text: "Show it. Do not describe it.",
    say: "Tip three. Show it, do not describe it.",
  },
  keyword: { type: "keyword", text: "v-agent-tool", say: "It is called v agent tool." },
  sketch: {
    type: "sketch",
    rows: [
      [
        { id: "page", text: "Page" },
        { id: "agent", text: "Agent", box: true, accent: true },
      ],
    ],
    lines: [{ from: "page", to: "agent", arrow: true, label: "tools" }],
    steps: [
      { show: ["page"], say: "The page knows what it can do." },
      { show: ["page-agent", "agent"], say: "It hands that to the agent as tools." },
    ],
  },
} satisfies Record<string, SceneData>;

export const propsFor = (
  scene: SceneData,
  fields: Partial<SceneFormProps> = {},
): SceneFormProps => ({
  name: "showcase",
  scene,
  index: 4,
  shots: ["release.png"],
  clips: ["demo.webm"],
  notes: [],
  ...fields,
});

// Each case is at /__workbench/SceneFormHost/<key> while `pnpm exec vp dev` runs. A component
// that places a slot cannot be a root, so the cases mount SceneForm in a host that owns the scene:
// edits made in the workbench stick.
export const SceneFormCases = Case.make(SceneFormHost, {
  code: { props: propsFor(showcase.code) },
  shot: { props: propsFor(showcase.shot) },
  clip: { props: propsFor(showcase.clip) },
  cuts: { props: propsFor(showcase.cuts) },
  diagram: { props: propsFor(showcase.diagram) },
  blocks: { props: propsFor(showcase.blocks) },
  statement: { props: propsFor(showcase.statement) },
  keyword: { props: propsFor(showcase.keyword) },
  sketch: { props: propsFor(showcase.sketch) },
  notes: {
    props: propsFor(showcase.statement, {
      notes: [
        { kind: "problem", text: "The claim has 9 words; the limit is 8." },
        { kind: "tip", text: "A statement works best as the take at the end." },
      ],
    }),
  },
  uploading: { props: propsFor(showcase.shot, { uploading: true }) },
  "picked code line": {
    props: propsFor(showcase.code, { picked: { scene: 4, edit: "code", line: 2 } }),
  },
  "empty shot": { props: propsFor({ type: "shot", image: "", say: "Say what this page shows." }) },
});
