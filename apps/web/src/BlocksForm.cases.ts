import { Case } from "@effect/ui/testing";

import { BlocksForm } from "./BlocksForm.ts";
import type { SceneData } from "./domain/Draft.ts";

// One blocks scene per kind of block, from `videos/showcase/script.json` (the image block, which
// the showcase lacks, uses its screenshot).
export const blockScenes = {
  code: {
    type: "blocks",
    layout: "split",
    blocks: [
      {
        id: "old",
        block: "code",
        lang: "ts",
        code: "registerTool({\n  name: 'add_to_cart',\n  inputSchema: {},\n  execute: run,\n})",
      },
      {
        id: "new",
        block: "code",
        lang: "ts",
        side: "right",
        code: "/** @tool */\nfunction addToCart () {}",
      },
    ],
    steps: [
      { say: "The old way is five lines of setup." },
      {
        say: "The new way is one tag.",
        moves: [
          { on: "new", do: "enter" },
          { on: "old", do: "dim" },
        ],
      },
    ],
  },
  text: {
    type: "blocks",
    blocks: [{ id: "t", block: "text", text: "What you get", style: "hand" }],
    steps: [{ say: "The page registers three tools.", moves: [{ on: "t", do: "pop" }] }],
  },
  verdict: {
    type: "blocks",
    blocks: [
      { id: "bad", block: "verdict", ok: false, text: "by hand" },
      { id: "good", block: "verdict", ok: true, text: "one tag" },
    ],
    steps: [{ say: "The old way is five lines of setup.", moves: [{ on: "bad", do: "pop" }] }],
  },
  list: {
    type: "blocks",
    blocks: [{ id: "l", block: "list", items: ["add_to_cart", "clear_cart", "list_targets"] }],
    steps: [
      {
        say: "The page registers three tools.",
        moves: [
          { on: "l", do: "reveal" },
          { on: "l", do: "reveal" },
        ],
      },
    ],
  },
  terminal: {
    type: "blocks",
    blocks: [
      {
        id: "term",
        block: "terminal",
        lines: ["$ pnpm add vue@latest", "+ vue 3.6.0", "$ pnpm dev", "ready in 212 ms"],
      },
    ],
    steps: [{ say: "Install the new version.", moves: [{ on: "term", do: "reveal" }] }],
  },
  tree: {
    type: "blocks",
    blocks: [
      {
        id: "files",
        block: "tree",
        lines: ["src/", "  components/", "    TeaShop.vue", "  mini-webmcp/", "    transform.ts"],
      },
    ],
    steps: [
      {
        say: "The transform lives in this file.",
        moves: [{ on: "files", do: "highlight", lines: [5] }],
      },
    ],
  },
  chart: {
    type: "blocks",
    blocks: [
      {
        id: "size",
        block: "chart",
        unit: " kB",
        best: "low",
        bars: [
          { label: "before", value: 48 },
          { label: "after", value: 12 },
        ],
      },
    ],
    steps: [{ say: "Before, the bundle was 48 kilobytes.", moves: [{ on: "size", do: "reveal" }] }],
  },
  image: {
    type: "blocks",
    blocks: [{ id: "logo", block: "image", image: "shots/release.png", logo: true }],
    steps: [{ say: "It shipped in the release.", moves: [{ on: "logo", do: "pop" }] }],
  },
  morph: {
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
  canvas: {
    type: "canvas",
    items: [
      { id: "page", is: "rect", x: 0.1, y: 0.34, w: 0.24, h: 0.26, text: "Page", fill: true },
      { id: "call", is: "arrow", x: 0.36, y: 0.47, w: 0.28, h: 0 },
      { id: "note", is: "text", x: 0.44, y: 0.37, w: 0.14, h: 0.07, text: "tools" },
    ],
    steps: [
      { say: "The page knows what it can do." },
      {
        say: "It hands that to the agent.",
        moves: [
          { on: "call", do: "enter", how: "draw" },
          { on: "note", do: "enter", how: "type", after: 0.6 },
          { on: "page", do: "move", place: { y: 0.3, scale: 1.1 } },
        ],
      },
    ],
  },
} satisfies Record<string, SceneData>;

const shots = ["release.png"];

// Each case is at /__workbench/BlocksForm/<key> while `pnpm exec vp dev` runs.
export const BlocksFormCases = Case.make(BlocksForm, {
  code: { props: { scene: blockScenes.code, shots } },
  text: { props: { scene: blockScenes.text, shots } },
  verdict: { props: { scene: blockScenes.verdict, shots } },
  list: { props: { scene: blockScenes.list, shots } },
  terminal: { props: { scene: blockScenes.terminal, shots } },
  tree: { props: { scene: blockScenes.tree, shots } },
  chart: { props: { scene: blockScenes.chart, shots } },
  image: { props: { scene: blockScenes.image, shots } },
  "morph and highlight": { props: { scene: blockScenes.morph, shots } },
  canvas: { props: { scene: blockScenes.canvas, shots, picked: "item:call" } },
});
