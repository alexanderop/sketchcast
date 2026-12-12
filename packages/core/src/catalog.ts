// Everything a script can contain, with one working example of each. An agent
// reads this through `pnpm video schema` before it writes a script, and the
// editor offers the same examples as starting points. A test builds every
// example, so the catalogue cannot drift away from what the renderer accepts.
import { illustrations } from "@sketchcast/contracts/director";
import { EASES } from "./ease.ts";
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
    use: 'A screen recording. Optional "focus": { "x", "y", "w", "h" } zooms into a region of the footage. With "sound": true it is filmed footage of a person talking: it keeps its own sound, lasts as long as the footage, and "say" is the caption.',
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
    use: 'Several pictures under one sentence, cut hard from one to the next, each filling the frame. A picture is an "image" or a "video", comes in on the word named in "on", and may carry "zoom" (a region it pushes in on), "marks" (regions a marker pen runs over), a "caption" (a few loud words), a "tag" (a name tag) and a "cutout" (a picture with a transparent background that pops up in the corner). "tilt": true floats a page at an angle on the dark ground. In place of a file a picture can be a "graphic" that is drawn: { "kind": "grid", "count", "lit": [...], "label"? } for some out of many, { "kind": "line", "from", "to", "points": [{ "at", "label" }], "band"?: { "from", "to", "label" } } for points on a line of numbers or years, { "kind": "compare", "bars": [{ "label", "value", "text" }] } for two to four sizes, { "kind": "count", "to", "unit", "prefix"? } for one number that counts up, { "kind": "logos", "logos": [files], "joiner"?: "+" | "vs" | "to", "label"? } for one logo, two against each other or a wall of them, and { "kind": "quote", "text", "mark"?, "by" } for what someone said, set as a card with the marker over "mark". Any picture also takes "notes", drawn on by hand one after the other: { "note": "arrow", "from": { "x", "y" }, "to": { "x", "y" }, "text"? }, { "note": "box", "x", "y", "w", "h" }, { "note": "sticker", "text", "x", "y", "color"?: "red" | "yellow" | "green", "turn"? } and { "note": "point", "x", "y" }; "header" (a label across the top), "dim": true (darkens it under the words), "in": "push" | "rise" | "zoom" | "wipe" | "glitch" | "cut" (how the picture comes in; a report picks one for about every third picture when you name none), "punch": true (snaps in, for a punchline) and "cutoutSide": "left" | "center" | "right".',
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
    name: "canvas",
    use: 'A whiteboard where you place everything yourself, for a picture no other type lays out. "items" each have an "id", "is" ("rect", "ellipse", "line", "arrow", "pen", "text", "code" or "image") and "x", "y", "w", "h" as shares of the picture from 0 to 1 (a line or an arrow runs from x, y to x + w, y + h; a text is as tall as "h"). Optional: "text" (the words, the words inside a rect or an ellipse, or the code), "lang", "image", "points" (a pen stroke: x and y in turn, as shares of its box), "color" ("ink", "accent", "quiet", "good", "bad", "blue" or "yellow"; keep to these, and only where the palette has nothing write six hex digits such as "#7dd3fc"), "fill": true (a rect or an ellipse), "turn" in degrees and "opacity" from 0.1 to 1 (it multiplies with a dim and with the opacity of a move). A shape (rect, ellipse, line, arrow, pen) also takes "stroke" ("thin" or "bold"; left out, the usual line) and "dash": true for a dashed line, which still draws itself in; the head of a dashed arrow stays solid. "rough": "clean" draws a shape with straight, precise lines and "wild" with a shakier pen (left out, the usual hand). A rect takes "corner": "round" or "pill" (left out, square). The words inside a rect or an ellipse take "textSize": "small" or "large" (left out, fitted to the shape; larger never leaves it). A text and the words inside a rect or an ellipse take "font": "hand" (the usual), "sans", "mono" or "serif"; a text also takes "weight": "bold" and "align": "left", "center" or "right" for how its lines line up. A text or code has no font size of its own: make "h" larger. Effects on any item: "shadow": true lays a soft shadow under it and "float": true lets it bob gently all the time it is on screen; an image takes "mask": "circle" or "round" to cut the picture to a circle or a rounded rectangle, which it then fills. Use effects on one or two items, not all. "steps" are those of a blocks scene: an item with no enter or pop is there from the start. Reach for a sketch or a diagram first: they lay themselves out. The owner drags, resizes and draws these items on the picture in the editor.',
    example: {
      type: "canvas",
      items: [
        {
          id: "page",
          is: "rect",
          x: 0.12,
          y: 0.36,
          w: 0.24,
          h: 0.24,
          text: "Page",
          fill: true,
          corner: "round",
          textSize: "large",
          shadow: true,
        },
        {
          id: "agent",
          is: "ellipse",
          x: 0.64,
          y: 0.36,
          w: 0.24,
          h: 0.24,
          text: "Agent",
          color: "accent",
          font: "sans",
          float: true,
        },
        {
          id: "call",
          is: "arrow",
          x: 0.38,
          y: 0.48,
          w: 0.24,
          h: 0,
          stroke: "bold",
          dash: true,
          rough: "clean",
        },
        {
          id: "note",
          is: "text",
          x: 0.41,
          y: 0.36,
          w: 0.2,
          h: 0.06,
          text: "tools",
          color: "#7dd3fc",
          font: "mono",
          align: "center",
          opacity: 0.7,
        },
      ],
      steps: [
        { say: "The page knows what it can do." },
        {
          say: "It hands that to the agent as tools.",
          moves: [
            { on: "call", do: "enter", how: "draw" },
            { on: "note", do: "enter", how: "type", after: 0.6 },
            { on: "agent", do: "enter", after: 0.3 },
            {
              on: "page",
              do: "move",
              place: { w: 0.2, h: 0.2, color: "good" },
              after: 1,
              ease: "back",
            },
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
  {
    name: "camera",
    use: "The owner on camera, filling the picture: an opinion or a question said to the viewer. He films it in the editor; until then it shows that it waits for footage.",
    example: { type: "camera", say: "Tell me in the comments which one you would pick." },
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

// Every feel a transition takes, as the agent reads them.
const FEELS = EASES.map((ease) => `"${ease}"`).join(", ");

export const MOVES: Entry<Move>[] = [
  {
    name: "enter",
    use: `It comes in. A block or an item with no enter or pop is there from the start. "how" picks the entrance: "rise" (the usual), "fade", "slide", "zoom", "wipe", "type" (a text or code written out), "dissolve" (out of a blur) or "draw" (a shape of a canvas, drawn by the pen). "for" is how long it takes in seconds and "ease" its feel, one of ${FEELS}: "even" keeps one speed, "in" starts slow, "out" ends slow, "inOut" does both, "back" overshoots and settles, "bounce" lands and bounces, "elastic" springs and "snap" arrives at once.`,
    example: { on: "new", do: "enter", how: "fade" },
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
  {
    name: "leave",
    use: 'It goes away. "how" picks the way out, the entrance of the same name backwards: "rise" (the usual), "fade", "slide", "zoom", "wipe", "type", "dissolve" or "draw". It takes "for" and "ease" like an enter.',
    example: { on: "old", do: "leave", how: "fade" },
  },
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
  {
    name: "move",
    use: `It goes somewhere else while the sentence is spoken: "place" names what changes, out of "x", "y" (for an item of a canvas its new place, for a block its new nudge, as shares of the picture), "scale", "turn" in degrees and "opacity". An item of a canvas also takes "w" and "h", its new size as shares of the picture (it is resized, not scaled: the pen keeps its weight, the words inside keep their size, a text or code follows its "h"), and "color", a new colour (of the palette, or "#rrggbb") that its fill follows; it has to stay inside the picture. One sentence may move one thing up to ${LIMITS.movesPerSentence} times, each with its own "after", so it goes A to B to C while the sentence is spoken; a move still on its way when the next one starts arrives just then.`,
    example: { on: "new", do: "move", place: { x: 0.1, scale: 1.2 }, after: 0.5 },
  },
  {
    name: "swap",
    use: 'Canvas: one item gives way to another in a single transition. "with" names the item that takes its place, which needs no enter of its own. "how" is "dissolve" (the usual), "push" (one out to the left, the other in from the right), "morph" or "shift". A "morph" between two drawn shapes (rect, ellipse, line, arrow, pen) bends the outline of one into the other, with its colour, line and words; with a text, code or picture on either side the new one grows out of the place and the size of the old one. A "shift" turns a text into a text, or code into code: the words or lines both share slide to their new place and size, the others fade out and in. It takes "for" and "ease".',
    example: { on: "old", do: "swap", with: "new", how: "morph" },
  },
];

/** The catalogue as text for an agent: short, complete, and every example can be pasted into a script. */
export function describeCatalog(): string {
  const list = <T>(entries: Entry<T>[]) =>
    entries
      .map((entry) => `- ${entry.name}: ${entry.use}\n  ${JSON.stringify(entry.example)}`)
      .join("\n");
  return `A script is { "title", "parts": [{ "name", "scenes": [...] }] }. Optional: "style": "explainer" (default), "tutorial" or "report", "format": "full" (only the wide video, no Shorts) or "short" (only a vertical Short of the whole video, under a minute, which "render" makes in place of the wide video; left out, both), "pronounce", "speed" (how fast the AI voice speaks, 0.8 to 1.5), "sound": false, "captions": false (no captions in a Short), "camera": { "size": "small" | "large" | "full" } (in a Short, "full" fills the tall picture with the owner on camera), "music": { "file", "volume" }.
Any scene takes "into": "fade", "push", "rise", "wipe", "dissolve" or "zoom": the transition from the scene before it. Left out, it is a hard cut, which is the usual.
Every scene has "say": one sentence the voice speaks. "sketch", "diagram", "blocks" and "canvas" scenes have "steps" instead, each with its own "say".

SCENE TYPES
${list(SCENES)}

BLOCKS (inside a "blocks" scene; each has an "id", "side": "right" in the "split" layout, and an optional "nudge": { "x", "y" } that pushes it from its place by shares of the picture)
${list(BLOCKS)}

CANVAS ILLUSTRATIONS: A rect without text can carry "art": {"kind":"astronaut","state":"success"}. Kinds: ${illustrations.join(", ")}. Orbit is a 16:9 backdrop. Optional states: idle, working, success, error. Use color for the accent, turn for angle and float for gentle drift. Animate like any layer. Use a separate text item for labels.
CANVAS CAMERA: Each canvas step may have "lens": { "target": "item-id", "zoom": 1.8, "cue": "word", "for": 0.8, "after": 0 }. Use target "*" and zoom 1 to return to the whole frame. Each scene can store "sceneId", "intent" and "approved" for storyboard review and motion regeneration.

MOVES (inside a step of a "blocks" or a "canvas" scene: "moves": [...]. Any move takes "cue" for a spoken word (use "go#2" for the second go), plus "after" in seconds from that word or the sentence start. A canvas text with "framed": true aligns inside its full width)
${list(MOVES)}

LIMITS (the check fails above these)
${Object.entries(LIMITS)
  .map(([name, value]) => `- ${name}: ${value}`)
  .join("\n")}
`;
}
