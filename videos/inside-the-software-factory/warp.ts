import {
  card,
  enter,
  label,
  onWord,
  panel,
  picture,
  send,
  delay,
} from "../../packages/core/src/motion.ts";
import type { Part, Video, Move } from "../../packages/core/src/types.ts";
import { blue, pink, green, red, verdict, reveal } from "./factory-scenes.ts";
import { lesson } from "./lesson.ts";
const lines = [
  "I've used the word spec twice here, and it answers two different questions.",
  "The feature spec says what the editor should do. Pick light mode, reload, and it should stay light.",
  "Warp's spec answers a different question. How do I describe the factory that builds and tests that feature?",
  "Imagine you open my repository tomorrow. Where would you look to find out who tests the switch?",
  "Start with factory dot YAML. The first line tells tools which version of the format I'm using.",
  "Look inside the blueprint for the verification stage. Two lines tell us who does the job and where to find the instructions.",
  "Follow the worker name to its Markdown file. The verifier's standing job is to try the real app and record proof.",
  "Follow the prompt to a second file. These instructions tell the verifier how to check this particular change.",
  "There's one more question. What wakes the factory up?",
  "An automation describes the event. Here it's a GitHub issue getting the factory go label.",
  "In my setup, GitHub Actions listens for that label, checks who added it, and starts the JavaScript runner.",
  "Here's why a shared format helps. Watch what happens if I misspell the worker field.",
  "The schema is a set of rules a program can check. It catches the typo before I spend anything on an agent.",
  "Fix the spelling and the file passes. Does light mode survive a reload? Only testing the editor can tell us.",
];
const { frame, pair, track, listing } = lesson(lines);
const spec = "Warp  /  Open Factory Spec 0.1";
const swap = (on: string, withId: string): Move => ({
  on,
  do: "swap",
  how: "dissolve",
  with: withId,
  for: 0.34,
});
function follow(i: 5 | 6 | 7) {
  const role = send("role", [0.493, 0.41], [0.603, 0.41], blue, 0.42);
  const task = send("task", [0.493, 0.646], [0.603, 0.646], pink, 0.42);
  const base = [
    panel("paper", [0.042, 0.28, 0.435, 0.47], "#202d3f"),
    label("worker", "worker: verifier", [0.054, 0.369, 0.41, 0.082], blue, "mono"),
    {
      id: "prompt",
      is: "code" as const,
      text: "prompt:\n  file: stages/verify.md",
      lang: "yaml",
      x: 0.073,
      y: 0.573,
      w: 0.39,
      h: 0.138,
    },
    ...role.items,
    card("who", i === 5 ? "Who?" : "worker.md", [0.624, 0.32, 0.334, 0.18], blue),
    ...task.items,
    card("what", i === 5 ? "Instructions?" : "stages/verify.md", [0.624, 0.556, 0.334, 0.18], pink),
  ];
  if (i === 5)
    return frame(
      i,
      "factory.yaml  /  blueprint.stages.feature-verify",
      "Follow two references",
      base,
      onWord("who", role.moves, delay(0.2, enter("who"))),
      onWord("where", task.moves, delay(0.2, enter("what"))),
    );
  const worker = i === 6;
  return frame(
    i,
    worker ? "workers/verifier/worker.md" : "stages/verify.md",
    worker ? "The worker keeps its role" : "The stage gives it a task",
    [
      ...base.filter((item) =>
        worker
          ? !["task", "what"].includes(item.id) && !item.id.startsWith("task")
          : !item.id.startsWith("role") && item.id !== "who",
      ),
      verdict(
        worker ? "Try the app · Record proof" : "Read .factory/spec.md · Check each criterion",
        worker ? blue : pink,
      ),
    ],
    onWord(
      worker ? "worker" : "prompt",
      worker ? role.moves : task.moves,
      delay(0.2, enter(worker ? "who" : "what", "zoom")),
    ),
    reveal(worker ? "try" : "check"),
  );
}
function correction(i: 11 | 12 | 13) {
  const fixed = i === 13;
  return frame(
    i,
    "factory.yaml  /  feature-verify",
    ["A one-letter mix-up", "Check the file before running", "Two different checks"][i - 11]!,
    [
      panel("paper", [0.072, 0.317, 0.856, 0.24], "#202d3f"),
      label(
        "before",
        i === 11 ? "worker: verifier" : "wroker: verifier",
        [0.1, 0.38, 0.8, 0.108],
        i === 11 ? blue : red,
        "mono",
      ),
      ...(i === 12
        ? []
        : [
            label(
              "after",
              fixed ? "worker: verifier" : "wroker: verifier",
              [0.1, 0.38, 0.8, 0.108],
              fixed ? green : red,
              "mono",
            ),
          ]),
      card(
        "status",
        fixed ? "Schema passes" : i === 12 ? 'needs "worker"' : "Unknown field",
        [0.24, 0.62, 0.52, 0.135],
        fixed ? green : red,
      ),
      verdict(
        fixed
          ? "Now reload the editor"
          : i === 12
            ? "Caught before the agent starts"
            : "Can a tool catch this?",
        fixed ? blue : pink,
      ),
    ],
    i === 12 ? [] : onWord(fixed ? "spelling" : "misspell", swap("before", "after")),
    onWord(fixed ? "passes" : i === 12 ? "catches" : "field", enter("status", "zoom")),
    reveal(fixed ? "reload" : i === 12 ? "spend" : "field"),
  );
}
function parts(): Part[] {
  return [
    {
      name: "Two meanings of spec",
      scenes: [
        frame(
          0,
          spec,
          "What does “spec” mean?",
          [
            card("product", "Feature spec", [0.065, 0.36, 0.404, 0.2], blue),
            card("format", "Factory spec", [0.531, 0.36, 0.404, 0.2], pink),
            label("first", "What should happen?", [0.045, 0.64, 0.44, 0.061], blue),
            label("second", "How is work defined?", [0.515, 0.64, 0.44, 0.061], pink),
          ],
          onWord("spec", enter("product")),
          onWord("twice", enter("format")),
          onWord("different", enter("first"), enter("second")),
        ),
        frame(
          1,
          ".factory/spec.md",
          "What should the editor do?",
          [
            picture("light", "shots/light.png", [0.049, 0.29, 0.538, 0.598]),
            card("choice", "Choose light", [0.615, 0.324, 0.34, 0.14], blue),
            card("reload", "Reload", [0.615, 0.506, 0.34, 0.14], pink),
            card("expected", "Still light", [0.615, 0.688, 0.34, 0.14], green),
          ],
          onWord("pick", enter("choice")),
          onWord("reload", enter("reload")),
          onWord("stay", enter("expected", "zoom")),
        ),
        pair(
          2,
          spec,
          "How do we describe the work?",
          "Shared format",
          "factory.yaml",
          "spec",
          "factory",
          "One format for many factories",
          "builds",
        ),
      ],
    },
    {
      name: "Find the verifier",
      scenes: [
        frame(
          3,
          "Sketchcast  /  .github/factory",
          "Who tests the theme switch?",
          [
            picture("files", "shots/folder.png", [0.044, 0.292, 0.47, 0.47]),
            card("root", ".github/factory/", [0.55, 0.323, 0.401, 0.15], blue),
            card("entry", "factory.yaml", [0.55, 0.554, 0.401, 0.15], green),
            verdict("Open the blueprint"),
          ],
          onWord("repository", enter("files"), delay(0.24, enter("root"))),
          onWord("look", enter("entry", "zoom")),
          reveal("tests"),
        ),
        listing(
          4,
          "factory.yaml  /  first settings",
          "Which rules apply?",
          "yaml",
          'schemaVersion: "0.1"\nname: sketchcast',
          "yaml",
          "Use the 0.1 schema",
          "version",
        ),
        follow(5),
        follow(6),
        follow(7),
      ],
    },
    {
      name: "What starts a run?",
      scenes: [
        frame(
          8,
          spec,
          "What wakes the factory up?",
          [card("trigger", "Automation", [0.295, 0.388, 0.41, 0.215], pink)],
          onWord("wakes", enter("trigger", "zoom")),
        ),
        listing(
          9,
          "automations/go/automation.md  /  excerpt",
          "Describe the event",
          "yaml",
          "triggers:\n  - provider: github\n    event: issue_labeled",
          "automation",
          "Label filter → factory:go",
          "label",
        ),
        track(
          10,
          ".github/workflows/factory.yml",
          "GitHub Actions handles the event",
          [
            ["Label", "label"],
            ["Owner?", "checks"],
            ["JavaScript", "starts"],
          ],
          "Run only after the owner check",
          "runner",
        ),
      ],
    },
    {
      name: "Catch a typo before running",
      scenes: [correction(11), correction(12), correction(13)],
    },
  ];
}
export function addWarp(video: Video): Video {
  const index = video.parts.findIndex((p) => p.name === "How to read a blueprint");
  if (index < 0) throw Error("Missing blueprint lesson");
  return {
    ...video,
    parts: [...video.parts.slice(0, index), ...parts(), ...video.parts.slice(index)],
  };
}
