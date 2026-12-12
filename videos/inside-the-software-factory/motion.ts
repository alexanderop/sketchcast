import { addTeam } from "./team.ts";
import { addWarp } from "./warp.ts";
import { addBlueprint } from "./blueprint.ts";
import { addRecap } from "./recap.ts";
import { addHandoff } from "./handoff.ts";
// Run with Node 26. Writes a review copy unless --apply is explicit.
import { readFileSync } from "node:fs";
import { writeMotion } from "../../packages/core/src/motion.node.ts";
import {
  canvas,
  card,
  delay,
  enter,
  flow,
  label,
  onWord,
  panel,
  parallel,
  picture,
  say,
  sequence,
  stagger,
  tween,
} from "../../packages/core/src/motion.ts";
import type { CanvasItem, CanvasScene, Video } from "../../packages/core/src/types.ts";
import {
  editors,
  branches,
  contrast,
  scene,
  verdict,
  reveal,
  pink,
  blue,
  green,
  red,
  muted,
  type Parts,
} from "./factory-scenes.ts";

function art(name: string): Parts {
  if (["remember", "protect", "contract", "assert", "blind", "fresh"].includes(name))
    return editors(name);
  if (["owner", "intake", "builder", "gate", "fork0", "fork1", "merge0"].includes(name))
    return branches(name);
  if (["pale", "measure", "threshold", "again"].includes(name)) return contrast(name);
  if (name === "who")
    return {
      items: [
        label("who", "Who writes", [0.05, 0.29, 0.9, 0.154]),
        label("checks", "the checks?", [0.04, 0.451, 0.92, 0.17], pink),
        { id: "stroke", is: "line", x: 0.31, y: 0.688, w: 0.38, h: 0, color: blue, rough: "clean" },
      ],
      moves: parallel(
        onWord("who", enter("who")),
        onWord("writes", sequence(enter("checks", "zoom", 0.36), enter("stroke", "draw", 0.35))),
      ),
    };
  if (name === "compare0")
    return scene(
      "Preview  /  same session",
      "Did the video itself change?",
      ["light", "dark"]
        .flatMap((t, i): CanvasItem[] => [
          label(
            "mode" + i,
            i ? "Dark editor" : "Light editor",
            [0.055 + i * 0.465, 0.291, 0.425, 0.05],
            muted,
            "mono",
          ),
          picture("preview" + i, "shots/monitor-" + t + ".png", [
            0.055 + i * 0.465,
            0.37,
            0.425,
            0.425,
          ]),
          {
            id: "scan" + i,
            is: "line",
            color: green,
            x: 0.055 + i * 0.465,
            y: 0.37,
            w: 0,
            h: 0.425,
            rough: "clean",
          },
        ])
        .concat(verdict("Identical  /  byte for byte")),
      onWord("compared", stagger(0.24, enter("preview0"), enter("preview1"))),
      onWord(
        "images",
        ...[0, 1].map((i) =>
          parallel(
            enter("scan" + i, "fade", 0.12),
            tween("scan" + i, { x: 0.48 + i * 0.465 }, 1.25),
            delay(1.3, { on: "scan" + i, do: "leave", how: "fade" }),
          ),
        ),
      ),
      reveal("matched"),
    );
  if (name === "stop")
    return scene(
      "Future change  /  simulation",
      "The test blocks the change",
      [
        card("test", "Checks", [0.065, 0.391, 0.26, 0.22], red),
        { ...card("verify", "Verifier", [0.675, 0.391, 0.26, 0.22], muted), opacity: 0.35 },
        {
          id: "path",
          is: "line",
          x: 0.34,
          y: 0.5,
          w: 0.32,
          h: 0,
          color: muted,
          dash: true,
          rough: "clean",
        },
        { ...panel("stop", [0.413, 0.43, 0.174, 0.14], red), text: "STOP", font: "mono" },
        verdict("1.13 < 4.5   /   back to builder", red),
      ],
      onWord("check", enter("path", "draw")),
      onWord("catches", enter("stop", "zoom")),
      reveal("mistake"),
    );
  const [section, title, a, b, from, to, foot, end] = (
    {
      split: [
        "Two different questions",
        "Saved or restored?",
        "Test\nSaved light",
        "Verifier\nOpened light",
        "check",
        "other",
        "Both matter",
        "back",
      ],
      roles0: [
        "Blueprint",
        "Who does the job?",
        "Stage\nWhat happens",
        "Worker\nWho does it",
        "stage",
        "worker",
        "feature-verify  →  verifier",
        "responsible",
      ],
      roles1: [
        "Blueprint",
        "Two workers, two jobs",
        "Builder\nEdit code",
        "Verifier\nRecord proof",
        "builder",
        "verifier",
        "Code change  →  screen recording",
        "editor",
      ],
      map0: [
        "Definition and execution",
        "A blueprint needs a runner",
        "factory.yaml\nDescribes",
        "run.mjs\nExecutes",
        "file",
        "program",
        "Read the route. Run the next job.",
        "make",
      ],
      route: [
        "JavaScript  /  result.outcome",
        "Follow the matching route",
        "rework",
        "feature-build",
        "runner",
        "matching",
        '{ when: "rework", stage: "feature-build" }',
        "destination",
      ],
      learn: [
        "Regression test",
        "The project keeps the check",
        "First time\nVerifier spots it",
        "Next time\nTest catches it",
        "first",
        "now",
        "style.test.ts  /  contrast",
        "test",
      ],
    } as const
  )[name]!;
  const route = flow(
    [
      { id: "first", text: a, cue: from, color: blue },
      { id: "second", text: b, cue: to, color: green },
    ],
    0.51,
  );
  return scene(
    section,
    title,
    [
      ...route.items.map((item) =>
        item.id === "second" ? { ...item, fill: "solid" as const } : item,
      ),
      verdict(foot),
    ],
    route.moves,
    reveal(end),
  );
}

const names = [
  "remember",
  "protect",
  "who",
  "owner",
  "intake",
  "contract",
  "builder",
  "assert",
  "blind",
  "fresh",
  "split",
  "gate",
  "roles0",
  "roles1",
  "fork0",
  "fork1",
  "map0",
  "merge0",
  "route",
  "pale",
  "measure",
  "threshold",
  "again",
  "stop",
  "learn",
  "compare0",
];
const file = import.meta.dirname + "/script.json";
const video: Video = JSON.parse(readFileSync(file, "utf8"));
let count = 0;
const parts = video.parts.map((part) => ({
  ...part,
  scenes: part.scenes.map((s) => {
    const name =
      s.type === "clip"
        ? s.video.slice(6, -4)
        : s.type === "canvas"
          ? s.items.find((item) => item.id.startsWith("demo-"))?.id.slice(5)
          : undefined;
    if (!name || !names.includes(name)) return s;
    const line = s.type === "canvas" ? s.steps[0] : s.type === "clip" ? s : undefined;
    if (!line) throw Error(name);
    const { items, moves } = art(name);
    const id = items[0]!.id,
      tagged = "demo-" + name;
    const result: CanvasScene = canvas(
      items.map((item) => (item.id === id ? { ...item, id: tagged } : item)),
      {
        ...say(
          line.say,
          moves.map((m) => (m.on === id ? { ...m, on: tagged } : m)),
        ),
        ...(line.speak ? { speak: line.speak } : {}),
      },
    );
    count++;
    return result;
  }),
}));
if (count !== names.length) throw Error("Expected 26 motion scenes, got " + count);
console.log(
  writeMotion(
    import.meta.dirname,
    addTeam(addWarp(addBlueprint(addRecap(addHandoff({ ...video, parts }))))),
    process.argv.includes("--apply"),
  ),
);
