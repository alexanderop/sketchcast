import { card, enter, label, onWord, picture, stagger } from "../../packages/core/src/motion.ts";
import type { CanvasItem, Move, Part, Video } from "../../packages/core/src/types.ts";
import { blue, green, pink, red, muted, verdict, reveal } from "./factory-scenes.ts";
import { lesson } from "./lesson.ts";
const lines = [
  "Think of a blueprint as a map. Put an issue at the entrance and follow it from job to job.",
  "In Warp's format, start tells you where to begin. In my factory, every issue starts at intake.",
  "Each stage can name a worker, point to its instructions, and list the next stops.",
  "So Warp gives me a way to draw the map. I choose the routes.",
  "Sketchcast keeps those routes in one blueprint. Under my own extension, I call them playbooks.",
  "Intake makes two decisions. What kind of work is this? And how big is it?",
  "Imagine the editor already promises to remember my theme. I pick dark, reload, and the screen goes white.",
  "That's a bug. The verifier reproduces it and writes down the steps so the builder can repeat them.",
  "Now change just the request. If the editor has never saved my theme, adding that behavior is a feature.",
  "Same white screen. Different first job. For the bug we reproduce it. For this feature we plan how to store the choice.",
  "Size changes the route too. Suppose I want to rename the existing switch from Theme to Appearance.",
  "One label, one obvious edit. That's small. The builder works straight from the spec.",
  "Saving a theme for each project adds a field to the project file. That takes the standard route, starting with a plan.",
  "After the checks, one reviewer looks at the small change. Two look at the standard change.",
  "Both still have to pass verification in the editor before I get a pull request.",
  "But what if intake guesses wrong?",
  "Say the builder discovers it needs a new saved field. Before editing, it returns bigger and explains why.",
  "JavaScript reads that result and sends the feature to planning. Now it follows the full route.",
  "Start with one route of your own. When a bug needs proof before you start coding, add a reproduction step.",
];
const { frame, track, pair, listing } = lesson(lines);
const map = "Warp  /  Open Factory Spec 0.1",
  local = "Sketchcast  /  x-sketchcast";
function reload() {
  const screen = [0.045, 0.3, 0.553, 0.615] as const;
  return frame(
    6,
    "What if?  /  editor simulation",
    "The editor promised to remember",
    [
      picture("dark", "shots/dark.png", screen),
      picture("light", "shots/light.png", screen),
      card("choice", "Choose dark", [0.63, 0.32, 0.32, 0.13], blue),
      card("refresh", "Reload", [0.63, 0.49, 0.32, 0.13], pink),
      card("wrong", "Back to light", [0.63, 0.66, 0.32, 0.13], red),
    ],
    onWord("pick", enter("choice")),
    onWord("reload", enter("refresh")),
    onWord(
      "screen",
      { on: "dark", do: "swap", how: "dissolve", with: "light", for: 0.32 },
      enter("wrong", "zoom"),
    ),
  );
}
function lanes(i: 9 | 13 | 14) {
  const kind = i === 9;
  const items: CanvasItem[] = [],
    moves: Move[] = [];
  const rows = kind
    ? [
        ["Bug", "Reproduce", "Build", "Check"],
        ["Feature", "Plan", "Build", "Check"],
      ]
    : [
        ["Small", "Build", "Checks", "1 reviewer", "Verify"],
        ["Standard", "Plan → Build", "Checks", "2 reviewers", "Verify"],
      ];
  rows.forEach((row, r) => {
    const ink = r ? pink : blue,
      y = 0.34 + r * 0.234;
    const ids = row.map((text, j) => {
      const id = "row" + r + "job" + j;
      const w = kind ? 0.238 : 0.19,
        x = 0.195 + (j - 1) * w;
      items.push(
        j === 0
          ? label(id, text, [0.018, y + 0.046, 0.17, 0.052], ink, "mono")
          : {
              ...card(
                id,
                text,
                [x, y, w - 0.014, 0.15],
                j === (kind ? 1 : i === 13 ? 3 : 4) ? ink : muted,
              ),
              ...(j === (kind ? 1 : i === 13 ? 3 : 4) ? { fill: "solid" as const } : {}),
            },
      );
      return id;
    });
    if (i !== 14)
      moves.push(
        ...onWord(
          kind ? (r ? "feature" : "bug") : r ? "two" : "one",
          stagger(0.19, ...ids.map((id) => enter(id, "rise"))),
        ),
      );
    else moves.push(...onWord("verification", enter(ids[4]!, "zoom")));
  });
  return frame(
    i,
    local,
    kind
      ? "What did the editor promise?"
      : i === 13
        ? "How many reviewers?"
        : "Verify before opening the pull request",
    kind ? [...items, verdict("Existing promise or new behavior?")] : items,
    moves,
    kind ? reveal("store") : [],
  );
}
function chapters(): Part[] {
  return [
    {
      name: "How to read a blueprint",
      scenes: [
        track(
          0,
          map,
          "A blueprint maps the work",
          [
            ["Issue", "issue"],
            ["Intake", "entrance"],
            ["Next stage", "follow"],
          ],
          "Follow one request",
          "job",
        ),
        listing(
          1,
          "factory.yaml",
          "Find the entrance",
          "yaml",
          "blueprint:\n  worker: foreman\n  start:\n    to: intake",
          "start",
          "First stage → intake",
          "intake",
        ),
        track(
          2,
          map,
          "Read a stage",
          [
            ["worker", "worker"],
            ["prompt", "instructions"],
            ["to", "next"],
          ],
          "Who → Instructions → Next stop",
          "stops",
        ),
        pair(
          3,
          "Open Factory Spec  /  Sketchcast",
          "Who decides the route?",
          "Warp’s format",
          "My workflow",
          "warp",
          "choose",
          "The spec leaves the decisions to you",
          "routes",
        ),
        listing(
          4,
          "factory.yaml  /  excerpt",
          "One blueprint, several playbooks",
          "yaml",
          "blueprint:\n  x-sketchcast:\n    playbooks:\n      bug-fix: …\n      feature: …",
          "blueprint",
          "Playbooks are a Sketchcast extension",
          "extension",
        ),
      ],
    },
    {
      name: "Bug or feature?",
      scenes: [
        frame(
          5,
          local,
          "Two questions at intake",
          [
            card("kind", "What kind?", [0.065, 0.36, 0.4, 0.18], blue),
            card("size", "How big?", [0.535, 0.36, 0.4, 0.18], pink),
            label("types", "Bug · Feature · Refactor", [0.04, 0.61, 0.45, 0.05], blue),
            label("sizes", "Small · Standard", [0.51, 0.61, 0.45, 0.05], pink),
          ],
          onWord("kind", enter("kind"), enter("types")),
          onWord("big", enter("size"), enter("sizes")),
        ),
        reload(),
        track(
          7,
          "Bug fix",
          "Make the failure repeatable",
          [
            ["Verifier", "verifier"],
            ["repro.md", "writes"],
            ["Builder", "builder"],
          ],
          "Dark → Reload → Unexpected light",
          "steps",
        ),
        pair(
          8,
          "Feature request",
          "What if saving is new?",
          "No saved theme",
          "Remember theme",
          "never",
          "adding",
          "New behavior → Feature",
          "feature",
        ),
        lanes(9),
      ],
    },
    {
      name: "Small or standard?",
      scenes: [
        pair(
          10,
          "Feature  /  example",
          "Rename the existing switch",
          "Theme",
          "Appearance",
          "theme",
          "appearance",
          "One label changes",
          "appearance",
        ),
        track(
          11,
          "Feature  /  small",
          "Go straight to the builder",
          [
            ["One label", "label"],
            ["Small", "small"],
            ["Build", "builder"],
          ],
          "No new control, type or saved field",
          "spec",
        ),
        listing(
          12,
          "Feature  /  standard",
          "Save the choice per project",
          "json",
          '{\n  "title": "Factory tour",\n  "theme": "dark"\n}',
          "field",
          "New saved field → Plan first",
          "standard",
        ),
        lanes(13),
        lanes(14),
      ],
    },
    {
      name: "When a small task grows",
      scenes: [
        frame(
          15,
          local,
          "Did intake miss something?",
          [card("size", "Small?", [0.33, 0.39, 0.34, 0.23], pink)],
          onWord("intake", enter("size", "zoom")),
        ),
        listing(
          16,
          "Builder  /  result excerpt",
          "Stop before changing the code",
          "json",
          '{\n  "outcome": "bigger",\n  "problems": [{\n    "title": "Needs a saved field"\n  }] }',
          "returns",
          "No files edited",
          "why",
        ),
        track(
          17,
          "line.mjs  /  feature",
          "Change the route",
          [
            ["bigger", "result"],
            ["Plan", "planning"],
            ["Build", "now"],
          ],
          "Standard checks, review and verification",
          "full",
        ),
        track(
          18,
          "Your factory",
          "Add a branch when you need it",
          [
            ["Issue", "route"],
            ["Reproduce", "bug"],
            ["Build", "coding"],
          ],
          "Save the steps in repro.md",
          "reproduction",
        ),
      ],
    },
  ];
}
export function addBlueprint(video: Video): Video {
  const a = video.parts.findIndex((p) => p.name === "The blueprint in Sketchcast"),
    b = video.parts.findIndex((p) => p.name === "Give each outcome a destination");
  if (a < 0 || b <= a) throw Error("Missing blueprint chapter boundaries");
  return {
    ...video,
    parts: [...video.parts.slice(0, a + 1), ...chapters(), ...video.parts.slice(b)],
  };
}
