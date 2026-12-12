import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  canvas,
  card,
  enter,
  label,
  onWord,
  panel,
  picture,
  say,
  stagger,
  tween,
} from "../../packages/core/src/motion.ts";
import { camera, connect, extract, frame, row } from "../../packages/core/src/director.ts";
import { writeMotion } from "../../packages/core/src/motion.node.ts";
import type { Scene, CanvasItem } from "../../packages/core/src/types.ts";
const dir = import.meta.dirname;
const lines: string[][] = JSON.parse(readFileSync(join(dir, "narration.json"), "utf8"));
const line = (i: number, j = 0) => lines[i]![j]!;
const exists = (path: string) => existsSync(join(dir, path));
const tag = (text: string) => label("tag", text, [0.12, 0.105, 0.76, 0.045], "accent", "mono");
const title = (text: string) => label("title", text, [0.06, 0.185, 0.88, 0.102]);
const nodes = row(
  [
    card("issue", "Issue   #42", [0, 0, 0.24, 0.18], "blue"),
    card("builder", "Builder", [0, 0, 0.24, 0.18], "ink"),
    card("reviewer", "Reviewer", [0, 0, 0.24, 0.18], "accent"),
  ],
  [0.06, 0.39, 0.88, 0.24],
  0.105,
);
const left = connect("submit", nodes[0]!, nodes[1]!, "blue");
const right = connect("handoff", nodes[1]!, nodes[2]!);
const route = [...nodes, ...left.items, ...right.items];
const pipeline = canvas(
  [
    tag("Sketchcast   /   Motion"),
    title("Why is this review stuck?"),
    ...route,
    {
      id: "retry",
      is: "ellipse",
      x: 0.805,
      y: 0.606,
      w: 0.02,
      h: 0.035,
      rough: "clean",
      color: "accent",
      fill: "solid",
    },
    card("failure", "Reload failed", [0.69, 0.67, 0.26, 0.1], "bad"),
    label("return", "Back to the builder", [0.24, 0.81, 0.52, 0.064], "accent"),
  ],
  say(
    line(2),
    enter("tag", "fade"),
    enter("title", "fade"),
    stagger(0.14, ...nodes.map((n) => enter(n.id))),
    onWord("automatically", left.moves),
    onWord("builder", right.moves),
  ),
  frame(
    say(
      line(2, 1),
      ["tag", "title", "issue", "builder", "submit", "handoff"].map((on) => ({
        on,
        do: "leave" as const,
        how: "fade" as const,
        for: 0.3,
      })),
      onWord("show", enter("failure", "zoom")),
    ),
    camera.focus("reviewer", 1.65, "reviewer"),
  ),
  frame(
    say(
      line(2, 2),
      ["tag", "title", "issue", "builder", "submit", "handoff"].map((on) => ({
        on,
        do: "bright" as const,
        after: 0.55,
      })),
      onWord("follow", enter("return"), enter("retry", "zoom"), tween("retry", { x: 0.49 }, 1.15)),
      onWord("request", tween("builder", { color: "accent" })),
    ),
    camera.reset(),
  ),
);
const intro = canvas(
  [
    tag("Sketchcast   /   Studio tour"),
    title("From issue to approval"),
    ...route,
    card("stuck", "Changes requested", [0.32, 0.73, 0.36, 0.115], "bad"),
  ],
  say(
    line(0),
    stagger(0.09, ...nodes.map((n) => enter(n.id, "zoom"))),
    left.moves,
    onWord("stuck", right.moves),
    onWord("see", enter("stuck", "rise")),
  ),
);
const fix = "function save(theme) {\n  current = theme\n  localStorage.theme = theme\n}";
const before: CanvasItem = {
  id: "before",
  is: "code",
  lang: "ts",
  x: 0.105,
  y: 0.43,
  w: 0.35,
  h: 0.155,
  text: "function save(theme) {\n  current = theme\n}",
};
const code = canvas(
  [
    tag("Code   /   Extract by content"),
    title("What survives a reload?"),
    panel("memory", [0.065, 0.34, 0.41, 0.32], "#232b36"),
    panel("storage", [0.525, 0.34, 0.41, 0.32], "#232b36"),
    before,
    extract("patch", fix, "localStorage", [0.545, 0.476, 0.36, 0.052]),
    label("a", "Memory only", [0.075, 0.71, 0.39, 0.06], "bad"),
    label("b", "Persistent storage", [0.525, 0.71, 0.41, 0.06], "good"),
  ],
  say(line(3), enter("before", "type", 1.25), onWord("memory", enter("a"))),
  say(
    line(3, 1),
    enter("storage"),
    onWord("contents", enter("patch", "type", 1)),
    onWord("fix", enter("b")),
  ),
);
const final = canvas(
  [
    tag("Sketchcast   /   Motion"),
    title("The preference survives"),
    ...route,
    card("passed", "Review passed", [0.32, 0.73, 0.36, 0.115], "good"),
  ],
  say(
    line(7),
    left.moves,
    onWord("passes", right.moves, enter("passed", "zoom")),
    onWord("label", tween("reviewer", { color: "good" })),
  ),
);
const shot = (i: number, id: string, heading: string): Scene =>
  canvas(
    [
      tag("Sketchcast   /   " + id),
      title(heading),
      ...(exists("shots/" + id + ".png")
        ? [picture("preview", "shots/" + id + ".png", [0.095, 0.32, 0.81, 0.625])]
        : [card("preview", heading, [0.2, 0.43, 0.6, 0.22], "blue")]),
    ],
    say(line(i), enter("preview", "rise", 0.6)),
  );
const film = (i: number, id: string): Scene =>
  exists("clips/" + id + ".mp4")
    ? { type: "clip", video: "clips/" + id + ".mp4", say: line(i) }
    : shot(i, id, id === "storyboard" ? "Plan the sequence" : "Direct the camera");
const scenes: Scene[] = [
  intro,
  film(1, "storyboard"),
  pipeline,
  code,
  { type: "clip", video: "clips/theme.mp4", say: line(4) },
  { type: "clip", video: "clips/theme.mp4", from: 5.45, say: line(4, 1) },
  film(5, "inspector"),
  shot(6, "motion", "Check the in-between frames"),
  final,
];
const names = [
  "The review",
  "Storyboard",
  "Follow the request",
  "The fix",
  "Run the example",
  "Reload",
  "Camera controls",
  "Motion inspection",
  "Approval",
];
console.log(
  writeMotion(
    dir,
    {
      title: "Sketchcast in motion",
      format: "full",
      parts: names.map((name, i) => ({ name, scenes: [{ ...scenes[i]!, sceneId: "shot-" + i }] })),
    },
    process.argv.includes("--merge") ? "merge" : process.argv.includes("--apply"),
  ),
);
