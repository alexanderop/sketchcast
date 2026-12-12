import {
  canvas,
  card,
  delay,
  enter,
  label,
  onWord,
  panel,
  say,
  send,
  stagger,
} from "../../packages/core/src/motion.ts";
import type { CanvasItem, Move, Part, Video } from "../../packages/core/src/types.ts";
import { blue, green, muted, pink, red, scene, verdict, reveal } from "./factory-scenes.ts";
const lines = [
  "Imagine Claude tells me the switch works, but the editor forgets my choice when I reload.",
  "I know what to do. But how does my JavaScript know which job to run next?",
  "I ask Claude to fill out a little form. One box says what to do, and another says why.",
  "JSON is a way to write down those boxes as names and values that a program can read.",
  "Here, the name is outcome. Its value is rework, which means the builder needs another try.",
  "Here's how I ask for that in Claude Code. The dash P option runs a single prompt.",
  "With output format set to JSON, Claude sends back a package my script can open.",
  "That package can still contain an ordinary sentence. I also need to tell Claude which boxes to fill in.",
  "That's what the JSON schema does. Think of it as the blank form.",
  "For the verifier, I allow three outcomes. Pass, rework, or blocked.",
  "JavaScript parses the reply and looks inside a field called structured output. That's where Claude puts the completed form.",
  "My runner checks that the form is filled out correctly. If it's missing or invalid, the run stops.",
  "Now watch the same answer travel through two different workflows.",
  "When I'm adding the theme switch, rework sends the job back to the feature builder.",
  "If I'm fixing a reported bug, that same word sends it to the bug fix builder instead.",
  "The workflow decides who gets the job. The problems list tells that person or agent what to fix.",
  "My script writes those details to a file. The next builder reads it and knows exactly what to try again.",
];
const code = (text: string, y = 0.368, h = 0.21, x = 0.158, lang = "ts"): CanvasItem => ({
  is: "code",
  id: "code",
  x,
  y,
  w: 0.81,
  h,
  lang,
  text,
});
const fill = (
  id: string,
  text: string,
  x: number,
  y: number,
  w: number,
  color: CanvasItem["color"] = "good",
): CanvasItem => ({ ...card(id, text, [x, y, w, 0.148], color), fill: "solid" });
function frame(
  index: number,
  section: string,
  title: string,
  items: CanvasItem[],
  ...actions: (Move | Move[])[]
) {
  const art = scene(section, title, items, ...actions);
  return canvas(art.items, say(lines[index]!, art.moves));
}
const quote = () =>
  label("answer", "“It switches, but forgets after reload.”", [0.035, 0.436, 0.93, 0.079]);
const terminal = (i: number, flag: string, title: string, explain: string, cue: string) => {
  const rows = ['claude -p "$prompt"', "  --output-format json", '  --json-schema "$schema"'].slice(
    0,
    i - 4,
  );
  return frame(
    i,
    "Claude Code  /  terminal",
    title,
    [
      panel("terminal", [0.11, 0.302, 0.78, 0.405], "#202d3f"),
      ...rows.map((row, j) =>
        label(
          "arg" + j,
          row + (j < rows.length - 1 ? " \\" : ""),
          [0.12, 0.35 + j * 0.107, 0.76, 0.063],
          j === rows.length - 1 ? green : muted,
          "mono",
        ),
      ),
      verdict(explain, blue),
    ],
    onWord(flag, enter("arg" + (rows.length - 1), "type", 0.52)),
    reveal(cue),
  );
};
function route(i: number) {
  const feature = i === 13;
  const parts = [
    ["feature-verify", "feature-build"],
    ["bug-fix-verify", "bug-fix-build"],
  ];
  const items: CanvasItem[] = [verdict('outcome = "rework"', pink)];
  const moves: Move[] = [];
  parts.forEach(([a, b], j) => {
    const y = 0.404 + 0.24 * j,
      active = (j === 0) === feature,
      color = j ? blue : green;
    const wire = send("path" + j, [0.391, y], [0.61, y], color, 0.61);
    const row = [
      card("from" + j, a!, [0.054, y - 0.08, 0.325, 0.16], color),
      fill("to" + j, b!, 0.625, y - 0.074, 0.32, color),
    ];
    if (active) {
      items.push(...row, ...wire.items);
      moves.push(
        ...onWord(feature ? "rework" : "same", wire.moves, delay(0.34, enter("to" + j, "zoom"))),
      );
    } else items.push(...[...row, wire.items[0]!].map((item) => ({ ...item, opacity: 0.27 })));
  });
  return frame(
    i,
    "factory.yaml  /  verifier routes",
    feature ? "Adding a feature" : "Fixing a reported bug",
    items,
    moves,
  );
}
export function handoffParts(): Part[] {
  const reply = send("reply", [0.36, 0.5], [0.646, 0.5], green);
  const report = send("report", [0.405, 0.5], [0.598, 0.5], blue);
  const chapter = "Claude Code  /  JSON";
  return [
    {
      name: "Why Claude returns JSON",
      scenes: [
        frame(
          0,
          "Theme switch  /  hypothetical",
          "What should happen next?",
          [quote(), verdict("Pass or send it back?", pink)],
          onWord("claude", enter("answer", "type", 1.3)),
          reveal("forgets"),
        ),
        frame(
          1,
          "Human decision  /  automation",
          "Can the script decide?",
          [
            card("human", "I would send it back", [0.07, 0.39, 0.395, 0.215], green),
            card("script", "JavaScript   ?", [0.535, 0.39, 0.395, 0.215], blue),
            verdict("Which job runs next?", blue),
          ],
          onWord("know", enter("human")),
          onWord("javascript", enter("script", "zoom")),
          reveal("job"),
        ),
        frame(
          2,
          "A form for the verifier",
          "Two questions",
          [
            card("what", "What happens next?", [0.085, 0.355, 0.39, 0.25], green),
            card("why", "What went wrong?", [0.525, 0.355, 0.39, 0.25], blue),
            label("outcome", "outcome", [0.085, 0.658, 0.39, 0.063], green, "mono"),
            label("problems", "problems", [0.525, 0.658, 0.39, 0.063], blue, "mono"),
          ],
          onWord("form", stagger(0.2, enter("what"), enter("why"))),
          onWord("box", enter("outcome", "type")),
          onWord("another", enter("problems", "type")),
        ),
        frame(
          3,
          chapter,
          "JSON gives each value a name",
          [
            panel("box", [0.115, 0.325, 0.77, 0.267], "#202d3f"),
            code('{ "outcome": "rework" }', 0.405, 0.115, 0.194, "json"),
            label("name", "name", [0.228, 0.65, 0.3, 0.06], blue, "mono"),
            label("value", "value", [0.51, 0.65, 0.3, 0.06], green, "mono"),
          ],
          onWord("write", enter("code", "type", 0.88)),
          onWord("names", enter("name")),
          onWord("values", enter("value")),
        ),
        frame(
          4,
          "Verifier  /  one field",
          "What happens next?",
          [
            card("key", "outcome", [0.086, 0.416, 0.26, 0.17], blue),
            ...reply.items,
            fill("value", "rework", 0.66, 0.427, 0.25, green),
            verdict("Send it back to the builder"),
          ],
          onWord("outcome", enter("key", "zoom")),
          onWord("value", reply.moves),
          onWord("rework", enter("value", "zoom")),
          reveal("builder"),
        ),
      ],
    },
    {
      name: "Ask Claude for structured output",
      scenes: [
        terminal(5, "claude", "Run one prompt", "-p   /   print the reply", "option"),
        terminal(6, "format", "Ask for JSON", "The whole response is JSON", "package"),
        frame(
          7,
          "--output-format json",
          "The answer can still be text",
          [
            panel("box", [0.079, 0.32, 0.842, 0.37], "#202d3f"),
            code('{\n  "result": "It resets on reload."\n}', 0.365, 0.274, 0.128, "json"),
            verdict("Which field should the runner read?", pink),
          ],
          onWord("contain", enter("code", "type", 1)),
          reveal("tell"),
        ),
        terminal(
          8,
          "schema",
          "Give Claude a blank form",
          "$schema   /   required fields and values",
          "blank",
        ),
        frame(
          9,
          "Verifier schema  /  outcome field",
          "Which answers are allowed?",
          [
            code('"enum": ["pass", "rework", "blocked"]', 0.319, 0.093, 0.114, "json"),
            fill("pass", "pass", 0.071, 0.547, 0.244, green),
            fill("rework", "rework", 0.378, 0.547, 0.244, blue),
            fill("blocked", "blocked", 0.685, 0.547, 0.244, red),
            verdict("Ship   /   try again   /   ask for help", muted),
          ],
          onWord("allow", enter("code", "type", 0.63)),
          ...["pass", "rework", "blocked"].map((w) => onWord(w, enter(w, "zoom"))),
          reveal("blocked"),
        ),
      ],
    },
    {
      name: "Read the completed form",
      scenes: [
        {
          type: "code",
          lang: "ts",
          code: 'outcome: {\n  type: "string",\n  enum: stage.to.map(route => route.when)\n}',
          focus: [3],
          say: "We take the allowed answers straight from the routes in the blueprint.",
        },
        frame(
          10,
          "JavaScript  /  simplified reply",
          "Open the completed form",
          [
            code(
              "const reply = JSON.parse(stdout)\nconst form = reply.structured_output",
              0.307,
              0.188,
              0.123,
            ),
            panel("form", [0.125, 0.578, 0.75, 0.154], "#203744"),
            label("json", '{ "outcome": "rework" }', [0.13, 0.62, 0.74, 0.065], green, "mono"),
            verdict("form.outcome   →   rework", blue),
          ],
          onWord("parses", enter("code", "type", 1.5)),
          onWord("structured", stagger(0.13, enter("form", "fade"), enter("json", "rise"))),
          reveal("completed"),
        ),
        frame(
          11,
          "Runner  /  validation",
          "Is this a usable result?",
          [
            card("valid", "Valid form", [0.085, 0.35, 0.37, 0.16], green),
            card("invalid", "Missing or invalid", [0.545, 0.35, 0.37, 0.16], red),
            fill("route", "Look up route", 0.085, 0.598, 0.37, green),
            fill("stop", "Stop", 0.545, 0.598, 0.37, red),
          ],
          onWord("checks", enter("valid")),
          onWord("correctly", enter("route", "zoom")),
          onWord("missing", enter("invalid")),
          onWord("stops", enter("stop", "zoom")),
        ),
      ],
    },
    {
      name: "One answer, two workflows",
      scenes: [
        frame(
          12,
          "Workflow comparison  /  example",
          "Where does rework go?",
          [
            fill("reply", "rework", 0.35, 0.312, 0.3, pink),
            card("feature", "Feature", [0.103, 0.594, 0.353, 0.174], green),
            card("bug", "Bug fix", [0.544, 0.594, 0.353, 0.174], blue),
          ],
          onWord("same", enter("reply", "zoom")),
          onWord("two", stagger(0.21, enter("feature"), enter("bug"))),
        ),
        route(13),
        route(14),
        frame(
          15,
          "Verifier  /  simplified reply",
          "Who gets it? What do they fix?",
          [
            card("key", "outcome", [0.082, 0.337, 0.33, 0.16], green),
            card("detail", "problems", [0.082, 0.583, 0.33, 0.16], blue),
            label("what", "rework", [0.432, 0.382, 0.51, 0.069], green, "mono"),
            label("why", "Light mode resets on reload", [0.409, 0.635, 0.55, 0.052], blue),
          ],
          onWord("decides", stagger(0.24, enter("key"), enter("what", "type"))),
          onWord("problems", stagger(0.25, enter("detail"), enter("why", "type", 0.8))),
        ),
        frame(
          16,
          ".factory/rework.md",
          "The next worker gets the details",
          [
            card("file", "rework.md", [0.067, 0.403, 0.322, 0.194], blue),
            ...report.items,
            fill("builder", "Builder", 0.617, 0.426, 0.31, green),
            verdict("Reproduce  →  fix  →  check again"),
          ],
          onWord("writes", enter("file")),
          onWord("next", report.moves, delay(0.34, enter("builder", "zoom"))),
          reveal("knows"),
        ),
      ],
    },
  ];
}
export function addHandoff(video: Video): Video {
  const start = video.parts.findIndex((p) => p.name === "What the agent receives");
  const end = video.parts.findIndex((p) => p.name === "The first attempt");
  const routePart = video.parts.find((p) => p.name === "Route the result");
  if (start < 0 || end <= start || !routePart) throw Error("Missing factory chapters");
  const parts = handoffParts();
  const wrap = video.parts.find((p) => p.name === "Back to the editor") ?? {
    name: "Back to the editor",
    scenes: routePart.scenes.slice(2),
  };
  return {
    ...video,
    parts: [
      ...video.parts.slice(0, start),
      { name: "What the agent receives", scenes: video.parts[start]!.scenes.slice(0, 2) },
      ...parts.slice(0, 3),
      { ...routePart, scenes: routePart.scenes.slice(0, 2) },
      parts[3]!,
      wrap,
      ...video.parts.slice(end),
    ],
  };
}
