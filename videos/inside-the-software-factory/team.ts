import {
  card,
  delay,
  enter,
  label,
  onWord,
  panel,
  picture,
  send,
  tween,
} from "../../packages/core/src/motion.ts";
import type { CanvasItem, Move, Video } from "../../packages/core/src/types.ts";
import { blue, pink, green, red, muted, verdict, reveal } from "./factory-scenes.ts";
import { lesson } from "./lesson.ts";
const lines = [
  "Imagine you and I get the same issue. Add a theme switch to the editor.",
  "We both use the same coding agent. It writes the code, runs the tests, and everything passes.",
  "You open a pull request. I spend extra tokens asking a second agent to try the switch in the editor.",
  "It switches to light mode and spots something the tests missed. Can you read that letter B?",
  "Now imagine you're reviewing both pull requests. Both say the tests passed. Which one did somebody actually try?",
  "Without a shared workflow, every developer decides how to use AI, which checks to skip, and how many tokens to spend.",
  "Even on my own, I might remember to check the editor on Monday and forget on Friday.",
  "With a software factory, we make that decision once, as a team.",
  "For a change to the editor, run the tests automatically. Then have a verifier try the feature and record what happens.",
  "Now every reviewer gets the same kind of proof, whoever picked up the issue.",
];
const { frame, track } = lesson(lines);
const example = "What if?  /  One theme switch";
function compare(i: 2 | 4 | 6) {
  const days = i === 6;
  const items: CanvasItem[] = [],
    moves: Move[] = [];
  const steps =
    i === 2
      ? ["Skip the editor check", "Ask a verifier"]
      : i === 4
        ? ["Editor check?", "Editor check?"]
        : ["Try the switch", "Skip the check"];
  const words =
    i === 2 ? ["open", "second"] : i === 4 ? ["which", "actually"] : ["remember", "forget"];
  for (const j of [0, 1]) {
    const x = 0.052 + j * 0.466,
      ink = j ? pink : blue;
    items.push(
      panel("surface" + j, [x, 0.293, 0.43, 0.455], "#1b2837"),
      label(
        "name" + j,
        days
          ? j
            ? "Friday"
            : "Monday"
          : i === 4
            ? j
              ? "Pull request B"
              : "Pull request A"
            : j
              ? "Me"
              : "You",
        [x, 0.334, 0.43, 0.062],
        ink,
        "mono",
      ),
      label("tests" + j, "Tests passed", [x, 0.441, 0.43, 0.071], green),
      card(
        "action" + j,
        steps[j]!,
        [x + 0.033, 0.566, 0.364, 0.13],
        i === 4 ? muted : days && j ? red : ink,
      ),
    );
    moves.push(...onWord(words[j]!, enter("action" + j, "rise")));
  }
  return frame(
    i,
    days ? "Same developer  /  different day" : example,
    i === 2
      ? "Where do we stop?"
      : i === 4
        ? "What did we actually check?"
        : "Can I rely on memory?",
    [
      ...items,
      verdict(
        i === 2
          ? "Second agent → Extra tokens"
          : i === 4
            ? "Passing tests tell only part of the story"
            : "The process changes with the day",
        i === 2 ? pink : muted,
      ),
    ],
    moves,
    reveal(i === 2 ? "tokens" : i === 4 ? "try" : "friday"),
  );
}
function change() {
  return frame(
    3,
    "Transition preview  /  reconstructed colors",
    "Can you read both letters?",
    [
      panel("left", [0.176, 0.307, 0.297, 0.394], "#bf3383"),
      label("a", "A", [0.176, 0.353, 0.297, 0.294], "#ffffff"),
      panel("right", [0.527, 0.307, 0.297, 0.394], "#263349"),
      label("b", "B", [0.527, 0.353, 0.297, 0.294], "#ffffff"),
      verdict("Tests passed · B is barely visible", red),
    ],
    onWord("light", tween("right", { color: "#f4f1ea" }, 0.52)),
    reveal("letter"),
  );
}
export function addTeam(video: Video): Video {
  const first = video.parts.findIndex((p) => p.name === "From issue to pull request");
  const next = video.parts.findIndex((p) => p.name === "Three pieces");
  if (first < 0 || next <= first) throw Error("Missing team chapter boundaries");
  const top = send("you", [0.38, 0.503], [0.62, 0.365], blue, 0.45);
  const bottom = send("me", [0.38, 0.503], [0.62, 0.652], pink, 0.45);
  const scenes = [
    frame(
      0,
      example,
      "Same issue, two developers",
      [
        card("request", "Add a theme switch", [0.043, 0.394, 0.322, 0.218], green),
        ...top.items,
        ...bottom.items,
        card("alice", "You", [0.64, 0.286, 0.294, 0.158], blue),
        card("bob", "Me", [0.64, 0.573, 0.294, 0.158], pink),
        verdict("How would you use AI?"),
      ],
      onWord("you", top.moves, delay(0.2, enter("alice", "zoom"))),
      onWord("i", bottom.moves, delay(0.2, enter("bob", "zoom"))),
      reveal("switch"),
    ),
    track(
      1,
      example,
      "We start the same way",
      [
        ["Coding agent", "coding"],
        ["Write code", "writes"],
        ["Run tests", "runs"],
      ],
      "Tests pass for both of us",
      "passes",
    ),
    compare(2),
    change(),
    compare(4),
    frame(
      5,
      "Without a shared workflow",
      "Who decides what’s enough?",
      [
        card("who", "Each developer", [0.285, 0.285, 0.43, 0.159], pink),
        card("agent", "Which agent?", [0.041, 0.553, 0.286, 0.159], blue),
        card("checks", "Which checks?", [0.357, 0.553, 0.286, 0.159], blue),
        card("cost", "How many tokens?", [0.673, 0.553, 0.286, 0.159], blue),
        verdict("The reviewer has to ask", muted),
      ],
      onWord("developer", enter("who")),
      onWord("ai", enter("agent")),
      onWord("checks", enter("checks")),
      onWord("tokens", enter("cost")),
      reveal("spend"),
    ),
    compare(6),
    frame(
      7,
      "Software factory",
      "Agree on the checks once",
      [
        card("you", "You", [0.078, 0.306, 0.236, 0.164], blue),
        card("me", "Me", [0.078, 0.565, 0.236, 0.164], pink),
        card("rule", "Shared workflow", [0.563, 0.406, 0.39, 0.215], green),
        {
          is: "arrow",
          id: "first",
          x: 0.33,
          y: 0.39,
          w: 0.22,
          h: 0.12,
          color: blue,
          rough: "clean",
        },
        {
          is: "arrow",
          id: "second",
          x: 0.33,
          y: 0.65,
          w: 0.22,
          h: -0.14,
          color: pink,
          rough: "clean",
        },
        verdict("Same rule for either developer"),
      ],
      onWord("factory", enter("first", "draw"), delay(0.23, enter("second", "draw"))),
      onWord("decision", enter("rule", "zoom")),
      reveal("team"),
    ),
    track(
      8,
      "Our rule  /  editor changes",
      "What happens on every change?",
      [
        ["Run tests", "tests"],
        ["Try the switch", "verifier"],
        ["Record proof", "record"],
      ],
      "Automated checks + a verifier",
      "happens",
    ),
    frame(
      9,
      "Sketchcast  /  pull request #5",
      "What the reviewer receives",
      [
        picture("proof", "shots/pr.png", [0.045, 0.287, 0.57, 0.57]),
        card("checks", "Test results", [0.637, 0.348, 0.316, 0.145], blue),
        card("recording", "A recording", [0.637, 0.57, 0.316, 0.145], green),
      ],
      onWord("reviewer", enter("checks")),
      onWord("proof", enter("recording", "zoom")),
    ),
  ];
  return {
    ...video,
    parts: [
      ...video.parts.slice(0, first + 1),
      { name: "Same issue, two developers", scenes: scenes.slice(0, 5) },
      { name: "Why share a workflow?", scenes: scenes.slice(5) },
      ...video.parts.slice(next),
    ],
  };
}
