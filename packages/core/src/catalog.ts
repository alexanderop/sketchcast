// Everything a script can contain, with one working example of each. An agent
// reads this through `pnpm video schema` before it writes a script, and the
// editor offers the same examples as starting points. A test builds every
// example, so the catalogue cannot drift away from what the renderer accepts.
import { LIMITS } from "./limits.ts";
import type { Block, Move, Scene } from "./types.ts";

export interface Entry<T> {
  name: string;
  /** When to reach for it, in one line. */
  use: string;
  example: T;
}

export const SCENES: Entry<Scene>[] = [
  {
    name: "code",
    use: "A few lines of real code, with lines kept bright and a verdict under it.",
    example: {
      type: "code",
      lang: "ts",
      code: "/** @tool */\nfunction addToCart (sku: string) {\n  cart.value.push(sku)\n}",
      focus: [1],
      verdict: { ok: true, text: "an agent can call this" },
      say: "One comment turns this function into a tool.",
    },
  },
  {
    name: "shot",
    use: "A screenshot of a real page (release notes, docs, a pull request), with a zoom on the part that matters.",
    example: {
      type: "shot",
      image: "shots/release.png",
      focus: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 },
      label: "shipped in 4.4",
      say: "This shipped in the last release.",
    },
  },
  {
    name: "clip",
    use: 'A screen recording of the thing working. The strongest proof a video has. With "sound": true it is filmed footage of a person talking: it keeps its own sound, lasts as long as the footage, and "say" is the caption.',
    example: {
      type: "clip",
      video: "clips/demo.webm",
      from: 0,
      label: "it works",
      say: "Here it is running in the browser.",
    },
  },
  {
    name: "cuts",
    use: 'Several pictures under one sentence, cut hard from one to the next, each filling the frame. The scene of a "report". A picture is an "image" or a "video", comes in on the word named in "on", and may carry "zoom" (a region it pushes in on), "marks" (regions a marker pen runs over), a "caption" (a few loud words), a "tag" (a name tag) and a "cutout" (a picture with a transparent background that pops up in the corner). "tilt": true floats a page at an angle on the dark ground. In place of a file a picture can be a "graphic" that is drawn: { "kind": "grid", "count", "lit": [...], "label"? } for some out of many, { "kind": "line", "from", "to", "points": [{ "at", "label" }], "band"?: { "from", "to", "label" } } for points on a line of numbers or years, { "kind": "compare", "bars": [{ "label", "value", "text" }] } for two to four sizes, { "kind": "count", "to", "unit", "prefix"? } for one number that counts up, { "kind": "logos", "logos": [files], "joiner"?: "+" | "vs" | "to", "label"? } for one logo, two against each other or a wall of them, and { "kind": "quote", "text", "mark"?, "by" } for what someone said, set as a card with the marker over "mark". Any picture also takes "notes", drawn on by hand one after the other: { "note": "arrow", "from": { "x", "y" }, "to": { "x", "y" }, "text"? }, { "note": "box", "x", "y", "w", "h" }, { "note": "sticker", "text", "x", "y", "color"?: "red" | "yellow" | "green", "turn"? } and { "note": "point", "x", "y" }; "header" (a label across the top), "dim": true (darkens it under the words), "in": "push" | "rise" | "zoom" | "wipe" | "glitch" | "cut" (how the picture comes in; a report picks one for about every third picture when you name none), "punch": true (snaps in, for a punchline) and "cutoutSide": "left" | "center" | "right".',
    example: {
      type: "cuts",
      cuts: [
        {
          image: "shots/release.png",
          marks: [{ x: 0.1, y: 0.2, w: 0.5, h: 0.06 }],
          tag: "the release notes",
        },
        {
          graphic: {
            kind: "compare",
            bars: [
              { label: "promised", value: 1, text: "1 year" },
              { label: "took", value: 3, text: "3 years" },
            ],
          },
          on: "three",
        },
      ],
      say: "The release notes promised this, and it took three years to arrive.",
    },
  },
  {
    name: "diagram",
    use: 'A hand-drawn diagram of a kind a sketch cannot draw, built up step by step. "diagram" has a "kind": "sequence" (who sends what to whom: "actors", "messages" with "from", "to" and "reply"), "timeline" ("events" with "when"), "gantt" ("bars" with "from" and "to" on one scale, and a "unit"), "pie" ("slices" with "value"), "mindmap" ("root", "branches" with "leaves"), "quadrant" ("x" and "y" as [low, high], "points" with "x" and "y" from 0 to 1) and "entities" (records with "title" and "fields", and "links" shown as "from-to") and "c4" (the C4 model: "rows" of elements that each have "is": "person", "system", "container", "component", "database" (drawn as a cylinder) or "queue" (a pipe), an optional "tech", "about", "external" and "icon" ("browser", "mobile", "server", "cloud", "clock", "mail", "lock" or "gear"), an optional "boundary" with "text" and the ids it "holds", and "links" with "text", "tech" and "both", shown as "from-to"). Every item has an "id" and "text", and every step shows items by id, each exactly once.',
    example: {
      type: "diagram",
      title: "A tool call",
      diagram: {
        kind: "sequence",
        actors: [
          { id: "agent", text: "Agent" },
          { id: "page", text: "Your page" },
        ],
        messages: [
          { id: "ask", from: "agent", to: "page", text: "list tools" },
          { id: "answer", from: "page", to: "agent", text: "add_to_cart", reply: true },
        ],
      },
      steps: [
        { show: ["agent", "page", "ask"], say: "The agent asks the page what it can do." },
        { show: ["answer"], say: "The page answers with its tools." },
      ],
    },
  },
  {
    name: "blocks",
    use: "Anything the other types do not cover: before and after, code that changes, a terminal, a file tree, a chart, a list that fills up.",
    example: {
      type: "blocks",
      layout: "split",
      blocks: [
        { id: "old", block: "code", lang: "ts", code: "register({\n  name: 'add',\n})" },
        { id: "new", block: "code", lang: "ts", code: "/** @tool */", side: "right" },
      ],
      steps: [
        { say: "This is the old way." },
        {
          say: "And this is the new way.",
          moves: [
            { on: "new", do: "enter" },
            { on: "old", do: "dim" },
          ],
        },
      ],
    },
  },
  {
    name: "sketch",
    use: "A hand-drawn diagram of how parts connect, drawn one step per sentence.",
    example: {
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
  },
  {
    name: "statement",
    use: "One claim in capitals. Use it rarely: for the take at the end, or a tip's headline.",
    example: {
      type: "statement",
      kicker: "Tip 3",
      text: "Name the tool. Not the button.",
      say: "Name the tool, not the button.",
    },
  },
  {
    name: "keyword",
    use: "One identifier alone on screen, when the video names its topic.",
    example: { type: "keyword", text: "v-agent-tool", say: "It is called v agent tool." },
  },
];

export const BLOCKS: Entry<Block>[] = [
  {
    name: "code",
    use: "Code. Moves: highlight (lines), morph (to).",
    example: { id: "code", block: "code", lang: "ts", code: "const count = ref(0)" },
  },
  {
    name: "text",
    use: "A few words. style: loud (capitals), hand (handwriting), mono.",
    example: { id: "title", block: "text", text: "Before", style: "hand" },
  },
  {
    name: "verdict",
    use: "A green tick or a red cross with a few words.",
    example: { id: "good", block: "verdict", ok: true, text: "one line" },
  },
  {
    name: "list",
    use: "Up to five short items. Move: reveal, one item per move.",
    example: { id: "tools", block: "list", items: ["add_to_cart", "clear_cart"] },
  },
  {
    name: "terminal",
    use: "A terminal window. Lines that start with `$ ` are typed. Move: reveal, one line per move.",
    example: { id: "term", block: "terminal", lines: ["$ pnpm add vue@latest", "+ vue 3.6.0"] },
  },
  {
    name: "tree",
    use: "A file tree: two spaces per level, folders end in `/`. Move: highlight (lines).",
    example: {
      id: "files",
      block: "tree",
      lines: ["src/", "  components/", "    TeaShop.vue", "  main.ts"],
    },
  },
  {
    name: "chart",
    use: "Two to five bars for a benchmark or a size. best: low or high marks the winner. Move: reveal, one bar per move.",
    example: {
      id: "size",
      block: "chart",
      unit: " kB",
      best: "low",
      bars: [
        { label: "before", value: 48 },
        { label: "after", value: 12 },
      ],
    },
  },
  {
    name: "image",
    use: "A picture from the video's folder. logo: true shows it small and whole.",
    example: { id: "logo", block: "image", image: "shots/logo.png", logo: true },
  },
];

export const MOVES: Entry<Move>[] = [
  {
    name: "enter",
    use: "The block slides in. A block with no enter or pop is there from the start.",
    example: { on: "new", do: "enter" },
  },
  {
    name: "pop",
    use: "The block pops in with a sound. Good for a verdict or a logo.",
    example: { on: "good", do: "pop" },
  },
  {
    name: "dim",
    use: "The block fades back, so the eye goes to the other one.",
    example: { on: "old", do: "dim" },
  },
  { name: "bright", use: "Undoes a dim.", example: { on: "old", do: "bright" } },
  { name: "leave", use: "The block goes away.", example: { on: "old", do: "leave" } },
  {
    name: "highlight",
    use: "Code or tree: these lines stay bright, the rest dim.",
    example: { on: "code", do: "highlight", lines: [2] },
  },
  {
    name: "morph",
    use: "Code: changes into new code. Lines that stay slide to their new place.",
    example: { on: "code", do: "morph", to: "const count = ref(1)" },
  },
  {
    name: "reveal",
    use: "List, terminal or chart: shows the next row.",
    example: { on: "tools", do: "reveal" },
  },
];

/** The catalogue as text for an agent: short, complete, and every example can be pasted into a script. */
export function describeCatalog(): string {
  const list = <T>(entries: Entry<T>[]) =>
    entries
      .map((entry) => `- ${entry.name}: ${entry.use}\n  ${JSON.stringify(entry.example)}`)
      .join("\n");
  return `A script is { "title", "parts": [{ "name", "scenes": [...] }] }. Optional: "style": "tutorial" (a step by step tutorial) or "report" (a news story with a new picture every few seconds; left out, a fast explainer), "pronounce", "speed" (how fast the AI voice speaks, 0.8 to 1.5; a report uses 1.2), "sound": false, "music": { "file", "volume" }.
Every scene has "say": one sentence the voice speaks. "sketch" and "blocks" scenes have "steps" instead, each with its own "say".

SCENE TYPES
${list(SCENES)}

BLOCKS (inside a "blocks" scene; each has an "id", and "side": "right" in the "split" layout)
${list(BLOCKS)}

MOVES (inside a step of a "blocks" scene: "moves": [...])
${list(MOVES)}

LIMITS (the check fails above these)
${Object.entries(LIMITS)
  .map(([name, value]) => `- ${name}: ${value}`)
  .join("\n")}
`;
}
