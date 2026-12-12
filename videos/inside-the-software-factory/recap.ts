import { lesson } from "./lesson.ts";
import {
  card,
  delay,
  enter,
  label,
  onWord,
  panel,
  stagger,
} from "../../packages/core/src/motion.ts";
import type { CanvasItem, Move, Part, Video } from "../../packages/core/src/types.ts";
import { blue, green, pink, red, verdict, reveal } from "./factory-scenes.ts";
const lines = [
  "Open the starter project. You'll find two YAML files, and they do different jobs.",
  "The first one lives under GitHub workflows. When I add the label, GitHub Actions starts my JavaScript program.",
  "The second file is the factory blueprint. It lists the jobs, who does each one, and where the result goes.",
  "JavaScript manages the workflow. It reads the blueprint and picks the first job.",
  "Try it locally first. Install the dependencies, then run the script. The example uses pretend workers, so it costs nothing.",
  "Watch the letter B. The first color fails, the builder tries again, and the second color passes.",
  "Once that works, you can replace one pretend worker with a call to Claude.",
  "Use Claude with dash P to give it one job. Ask for the result as JSON and check the fields.",
  "Claude answers one question. Your JavaScript decides what happens next.",
  "Before connecting a real agent, decide who can start a run and what that run can touch.",
  "In this example, only the owner of my personal repository can start the job by adding the label.",
  "Anyone who can file an issue can put instructions in the text. Treat that text as data.",
  "Give the worker an isolated workspace. Keep deployment keys out of it, and give the demo read access only.",
  "Keep publishing separate. Review the changes and the recording before you approve a merge.",
  "Then improve the factory by watching where it spends time, where it spends money, and where it gets stuck.",
  "If the same bug keeps coming back, turn it into a test, like we did with the letter B.",
  "Try forcing a failure in the starter project. Watch it stop after two retries and ask for help.",
  "Set a time limit and a spending limit, then measure again before adding more agents.",
  "Put it all together. GitHub Actions starts the run, the blueprint defines the jobs, JavaScript coordinates them, and Claude handles one job at a time.",
];

const { frame, track, pair, listing } = lesson(lines);
function attempt(i: number, fail: boolean) {
  const values = fail ? ["First run", "Retry 1", "Retry 2"] : ["1.13 : 1", "16.47 : 1"];
  const items: CanvasItem[] = [],
    moves: Move[] = [];
  values.forEach((v, j) => {
    const x = fail ? 0.082 + j * 0.292 : 0.14 + j * 0.41;
    const ink = fail || !j ? "#ffffff" : "#10131a";
    const cue = fail ? ["forcing", "two", "retries"][j]! : j ? "second" : "first";
    items.push(
      panel("paper" + j, [x, 0.336, 0.245, 0.277], "#f4f1ea"),
      label("letter" + j, "B", [x, 0.365, 0.245, 0.215], ink),
      label("ratio" + j, v, [x, 0.65, 0.245, 0.064], ink === "#ffffff" ? red : green, "mono"),
    );
    moves.push(
      ...onWord(
        cue,
        stagger(0.07, enter("paper" + j, "zoom"), enter("letter" + j, "fade"), enter("ratio" + j)),
      ),
    );
  });
  return frame(
    i,
    fail ? "node run.mjs --always-fail" : "node run.mjs  /  recorded colors",
    fail ? "Stop after two retries" : "Same test, different result",
    [
      ...items,
      verdict(
        fail ? "STOP   /   ask for help" : "rework   →   build   →   pass",
        fail ? red : green,
      ),
    ],
    moves,
    reveal(fail ? "help" : "passes"),
  );
}
export function addRecap(video: Video): Video {
  const start = video.parts.findIndex((p) => p.name === "Build your first factory");
  const first = video.parts[start]?.scenes[0];
  const last = video.parts.at(-1)?.scenes.at(-1);
  if (!first || !last) throw Error("Missing factory introduction or closing lines");
  const recap: Part[] = [
    {
      name: "Build your first factory",
      scenes: [
        first,
        frame(
          0,
          "Starter project",
          "Two YAML files, two jobs",
          [
            card("actions", "factory.yml", [0.068, 0.357, 0.401, 0.187], blue),
            card("factory", "factory.yaml", [0.531, 0.357, 0.401, 0.187], green),
            label("folder", ".github/workflows/", [0.059, 0.598, 0.418, 0.047], blue, "mono"),
            label("root", "project root", [0.531, 0.598, 0.401, 0.047], green, "mono"),
            label("start", "Start the run", [0.068, 0.737, 0.401, 0.06]),
            label("jobs", "Define the jobs", [0.531, 0.737, 0.401, 0.06]),
          ],
          onWord(
            "two",
            stagger(0.18, enter("actions"), enter("folder"), enter("factory"), enter("root")),
          ),
          onWord("different", stagger(0.22, enter("start"), enter("jobs"))),
        ),
        track(
          1,
          ".github/workflows/factory.yml",
          "GitHub Actions starts the run",
          [
            ["factory:go", "label"],
            ["Actions", "github#2"],
            ["node run.mjs", "starts"],
          ],
          "Personal repo  /  owner adds the label",
          "javascript",
        ),
        listing(
          2,
          "factory.yaml  /  excerpt",
          "The blueprint describes the work",
          "yaml",
          "verify:\n  worker: verifier\n  to:\n    - { stage: ship, when: pass }\n    - { stage: build, when: rework }",
          "file",
          "Choose a worker and define each route",
          "who",
        ),
        listing(
          3,
          "run.mjs  /  simplified",
          "JavaScript runs the workflow",
          "js",
          "const { start, stages } = config.blueprint\nlet key = start.to\nconst stage = stages[key]",
          "manages",
          "start.to  →  build",
          "first",
        ),
      ],
    },
    {
      name: "Run locally, then connect Claude",
      scenes: [
        listing(
          4,
          "Starter project  /  Node.js 22+",
          "Try the loop locally",
          "bash",
          "npm ci --ignore-scripts\nnode run.mjs",
          "install",
          "Offline workers   /   no API key",
          "pretend",
        ),
        attempt(5, false),
        pair(
          6,
          "Optional  /  live worker",
          "Replace one worker",
          "Local stub",
          "Claude Code",
          "works",
          "replace",
          "Keep the same result format",
          "claude",
        ),
        listing(
          7,
          "Claude Code  /  verifier example",
          "Give the worker one job",
          "bash",
          'claude -p "$prompt" \\\n  --output-format json \\\n  --json-schema "$schema"',
          "claude",
          "Validate reply.structured_output",
          "json",
        ),
        track(
          8,
          "One handoff",
          "Who decides what happens next?",
          [
            ["Claude", "claude"],
            ["JSON", "answers"],
            ["JavaScript", "javascript"],
          ],
          "rework   →   build",
          "decides",
        ),
      ],
    },
    {
      name: "Set limits before going live",
      scenes: [
        frame(
          9,
          "Security  /  before the first live run",
          "Two questions",
          [
            card("who", "Who can start it?", [0.065, 0.348, 0.398, 0.246], blue),
            card("what", "What can it touch?", [0.537, 0.348, 0.398, 0.246], green),
            label("sender", "Trigger rules", [0.065, 0.663, 0.398, 0.059], blue),
            label("access", "Permissions", [0.537, 0.663, 0.398, 0.059], green),
          ],
          onWord("who", stagger(0.2, enter("who"), enter("sender"))),
          onWord("what", stagger(0.2, enter("what"), enter("access"))),
        ),
        listing(
          10,
          "factory.yml  /  personal repository",
          "Check the sender and the label",
          "yaml",
          "if: >-\n  github.event.label.name == 'factory:go' &&\n  github.event.sender.login ==\n  github.repository_owner",
          "example",
          "Both conditions must match",
          "start",
        ),
        frame(
          11,
          "Issue text  /  untrusted input",
          "Read the issue as data",
          [
            panel("issue", [0.112, 0.32, 0.776, 0.197], "#202d3f"),
            label("text", "“Publish the change immediately.”", [0.117, 0.381, 0.766, 0.071]),
            card("read", "Read as a request", [0.073, 0.624, 0.39, 0.148], green),
            card("execute", "Run as a command", [0.537, 0.624, 0.39, 0.148], red),
            {
              id: "strike",
              is: "line",
              x: 0.559,
              y: 0.69,
              w: 0.35,
              h: 0.012,
              color: red,
              stroke: "bold",
              rough: "clean",
            },
            verdict("Keep control in the runner", blue),
          ],
          onWord("issue", enter("text", "type", 0.83)),
          onWord("instructions", stagger(0.22, enter("execute"), enter("strike", "draw"))),
          onWord("treat", enter("read", "zoom")),
          reveal("data"),
        ),
        frame(
          12,
          "Example  /  minimum access",
          "Limit what the worker can reach",
          [
            {
              id: "box",
              is: "rect",
              x: 0.065,
              y: 0.297,
              w: 0.493,
              h: 0.44,
              corner: "round",
              rough: "clean",
              color: blue,
              dash: true,
            },
            label("sandbox", "Isolated workspace", [0.068, 0.36, 0.489, 0.061], blue),
            card("worker", "Worker", [0.161, 0.49, 0.3, 0.15], green),
            card("key", "Deployment keys", [0.624, 0.411, 0.32, 0.19], red),
            {
              id: "cross",
              is: "line",
              x: 0.645,
              y: 0.516,
              w: 0.27,
              h: 0,
              color: red,
              stroke: "bold",
              rough: "clean",
            },
            verdict("permissions: { contents: read }", green),
          ],
          onWord("worker", enter("worker")),
          onWord("isolated", enter("box", "draw"), enter("sandbox")),
          onWord("deployment", enter("key"), delay(0.44, enter("cross", "draw"))),
          reveal("demo"),
        ),
        track(
          13,
          "Separate responsibilities",
          "Keep a human review step",
          [
            ["Changes", "publishing"],
            ["Review", "review"],
            ["Merge", "approve"],
          ],
          "The starter stops at review",
          "merge",
        ),
      ],
    },
    {
      name: "Improve one thing at a time",
      scenes: [
        track(
          14,
          "After each run",
          "What slows the factory down?",
          [
            ["Duration", "time"],
            ["Cost", "money"],
            ["Retries", "stuck"],
          ],
          "Compare similar jobs",
          "stuck",
        ),
        pair(
          15,
          "Repeated failure  /  regression test",
          "Teach the checks what to catch",
          "Unreadable B",
          "Contrast test",
          "bug",
          "test",
          "Minimum contrast   4.5 : 1",
          "letter",
        ),
        attempt(16, true),
        frame(
          17,
          "Example limits  /  choose your own",
          "Bound each run",
          [
            card("time", "Job timeout", [0.067, 0.335, 0.399, 0.18], blue),
            card("budget", "Per-call budget", [0.534, 0.335, 0.399, 0.18], green),
            label("minutes", "timeout-minutes: 5", [0.047, 0.582, 0.435, 0.048], blue, "mono"),
            label("usd", "--max-budget-usd 2", [0.513, 0.582, 0.435, 0.048], green, "mono"),
            verdict("Measure again before adding agents"),
          ],
          onWord("time", stagger(0.15, enter("time"), enter("minutes", "type"))),
          onWord("spending", stagger(0.15, enter("budget"), enter("usd", "type"))),
          reveal("measure"),
        ),
      ],
    },
    {
      name: "Your first handoff",
      scenes: [
        frame(
          18,
          "The whole factory",
          "One job at a time",
          [
            card("actions", "GitHub Actions", [0.036, 0.321, 0.254, 0.149], blue),
            card("plan", "factory.yaml", [0.036, 0.602, 0.254, 0.149], green),
            {
              ...card("runner", "JavaScript\nrun.mjs", [0.388, 0.418, 0.224, 0.223], pink),
              fill: "solid",
            },
            card("claude", "claude -p", [0.729, 0.437, 0.236, 0.183], green),
            {
              id: "trigger",
              is: "arrow",
              x: 0.298,
              y: 0.395,
              w: 0.083,
              h: 0.08,
              rough: "clean",
              color: blue,
            },
            {
              id: "read",
              is: "arrow",
              x: 0.298,
              y: 0.676,
              w: 0.083,
              h: -0.085,
              rough: "clean",
              color: green,
            },
            {
              id: "give",
              is: "arrow",
              x: 0.627,
              y: 0.476,
              w: 0.09,
              h: 0,
              rough: "clean",
              color: green,
            },
            {
              id: "return",
              is: "arrow",
              x: 0.717,
              y: 0.59,
              w: -0.09,
              h: 0,
              rough: "clean",
              color: blue,
            },
            label("json", "JSON", [0.617, 0.633, 0.11, 0.041], blue, "mono"),
            verdict("Read the result. Choose the next job."),
          ],
          onWord("github", enter("actions")),
          onWord("blueprint", enter("plan")),
          onWord(
            "javascript",
            enter("runner", "zoom"),
            stagger(0.22, enter("trigger", "draw"), enter("read", "draw")),
          ),
          onWord("claude", stagger(0.16, enter("give", "draw"), enter("claude"))),
          onWord("one", enter("return", "draw"), enter("json", "rise")),
          reveal("job"),
        ),
        last,
      ],
    },
  ];
  return { ...video, parts: [...video.parts.slice(0, start), ...recap] };
}
