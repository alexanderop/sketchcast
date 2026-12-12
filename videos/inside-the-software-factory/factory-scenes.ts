import {
  card,
  delay,
  enter,
  label,
  meter,
  onWord,
  panel,
  parallel,
  picture,
  send,
  stagger,
  tween,
} from "../../packages/core/src/motion.ts";
import type { CanvasItem, Move } from "../../packages/core/src/types.ts";
type Color = NonNullable<CanvasItem["color"]>;
export type Parts = { items: CanvasItem[]; moves: Move[] };
export const pink = "#ff81cf",
  blue = "#77ccfa",
  green = "#68edbc",
  red = "#ff8589",
  muted = "#abc0d8";
const gold = "#ffda88";
const header = (section: string, title: string) => [
  label("section", section, [0.04, 0.073, 0.92, 0.043], pink, "mono"),
  label("title", title, [0.035, 0.151, 0.93, 0.088]),
];
export const verdict = (text: string, color: Color = green) =>
  label("result", text, [0.03, 0.82, 0.94, 0.055], color, "mono");
export const reveal = (cue: string) => onWord(cue, enter("result", "rise", 0.36));
const swap = (on: string, other: string): Move => ({
  on,
  do: "swap",
  how: "dissolve",
  with: other,
  for: 0.28,
});
export const scene = (
  section: string,
  title: string,
  items: CanvasItem[],
  ...moves: (Move | Move[])[]
): Parts => ({
  items: [...header(section, title), ...items],
  moves: parallel(enter("section", "fade"), ...moves),
});
export function editors(name: string): Parts {
  const wrong = name === "blind",
    protect = name === "protect",
    write = ["contract", "assert", "protect"].includes(name);
  const [section, title, action, finish] = (
    {
      remember: ["Issue #4", "Remember my choice", "reload", "remember"],
      protect: ["Issue #4  /  scope", "What should stay dark?", "change", "page"],
      contract: [
        "Intake  /  acceptance criterion",
        "Pick light mode. Reload. Still light?",
        "pick",
        "reload",
      ],
      assert: ["Builder  /  automated test", "Was the choice saved?", "clicks", "saved"],
      blind: [
        "What if?  /  simulation",
        "The test passes. The screen is wrong.",
        "passes",
        "never",
      ],
      fresh: ["Verifier  /  real editor", "What comes back after a reload?", "reloads", "comes"],
    } as const
  )[name]!;
  const screen = [0.045, 0.325, 0.553, 0.615] as const;
  const grab = (id: string, shot: string) => picture(id, "shots/" + shot + ".png", screen);
  const items: CanvasItem[] = [grab("start", write ? "dark" : "light")];
  const moves: Move[] = [];
  if (write) {
    items.push(grab("light", "light"), {
      id: "ring",
      is: "ellipse",
      x: 0.325,
      y: 0.326,
      w: 0.044,
      h: 0.052,
      color: pink,
      rough: "clean",
    });
    moves.push(
      ...onWord(
        action,
        enter("ring", "draw", 0.2),
        delay(0.16, swap("start", "light")),
        delay(0.47, { on: "ring", do: "leave", how: "fade" }),
      ),
    );
  }
  if (protect) {
    items.push(
      {
        id: "frame",
        is: "rect",
        x: 0.198,
        y: 0.438,
        w: 0.228,
        h: 0.236,
        rough: "clean",
        color: green,
      },
      picture("original", "shots/monitor-dark.png", [0.655, 0.36, 0.29, 0.29]),
      label("caption", "Video preview", [0.643, 0.687, 0.315, 0.056], green),
      label("result", "Keep this dark", [0.626, 0.773, 0.35, 0.052], gold, "mono"),
    );
    moves.push(
      ...onWord(finish, stagger(0.22, enter("frame", "draw"), enter("original"), enter("caption"))),
      ...reveal("think"),
    );
  } else {
    const back = wrong || name === "fresh" || name === "remember";
    const link = send(
      "link",
      back ? [0.676, 0.533] : [0.605, 0.533],
      back ? [0.61, 0.533] : [0.681, 0.533],
      wrong ? red : blue,
      0.45,
    );
    items.push(
      ...(wrong ? [{ ...link.items[0]!, dash: true }] : link.items),
      card("storage", 'Saved theme\n"light"', [0.698, 0.425, 0.26, 0.216], green),
    );
    const read = name !== "assert";
    if (read) {
      const at = name === "contract" ? finish : action;
      items.push(
        grab("restored", wrong ? "dark" : "reload"),
        label("reload", "Reload", [0.65, 0.311, 0.345, 0.056], gold, "mono"),
      );
      moves.push(
        ...onWord(
          at,
          enter("reload", "rise"),
          delay(0.35, swap(write ? "light" : "start", "restored")),
        ),
      );
    }
    if (write)
      moves.push(...onWord(name === "assert" ? finish : "light", enter("storage", "zoom")));
    items.push(
      label(
        "outcome",
        wrong ? "Opened dark" : read ? "Opened light" : "Saved light",
        [0.638, 0.711, 0.38, 0.064],
        wrong ? red : green,
      ),
    );
    moves.push(
      ...onWord(
        back ? action : name === "assert" ? "checks" : "light",
        wrong ? enter("link", "draw") : link.moves,
      ),
      ...onWord(
        wrong ? "reads" : read ? (name === "contract" ? "still" : finish) : "word",
        enter("outcome", "rise"),
      ),
    );
  }
  return scene(section, title, items, moves);
}
export function branches(name: string): Parts {
  const [section, title, source, a, b, first, second, foot, last] = (
    {
      owner: [
        "01  /  Project owner",
        "Rules for every change",
        "pnpm check",
        "Type checking",
        "Test suite",
        "compiling",
        "running",
        "Runs after every build",
        "suite",
      ],
      intake: [
        "02  /  Intake agent",
        "Make the request observable",
        "Issue #4",
        "Switch to light",
        "Reload in light",
        "request",
        "list",
        "Keep the video preview unchanged",
        "observe",
      ],
      builder: [
        "03  /  Builder agent",
        "Ship the feature with its test",
        "Builder",
        "Implementation",
        "Automated test",
        "code",
        "tests",
        "Editor.play.test.ts",
        "behavior",
      ],
      gate: [
        "GitHub Actions",
        "Should this issue start a run?",
        "Issue #4",
        "factory:go",
        "Repository owner",
        "label",
        "who",
        "Both pass  →  line.mjs",
        "put",
      ],
      fork0: [
        "Verification",
        "If the change passes",
        "Verifier",
        "Pull request",
        "Builder",
        "passes",
        "passes",
        "pass  →  ship",
        "pull",
      ],
      fork1: [
        "Verification",
        "If a check fails",
        "Verifier",
        "Pull request",
        "Builder",
        "fails",
        "fails",
        "rework  →  feature-build",
        "back",
      ],
      merge0: [
        "JavaScript",
        "One result format",
        "Outcome",
        "Command",
        "Agent",
        "both",
        "paths",
        "pass   /   rework   /   blocked",
        "runner",
      ],
    } as const
  )[name]!;
  const merge = name === "merge0",
    pass = name === "fork0",
    fail = name === "fork1";
  const items: CanvasItem[] = [
    card("origin", source, [merge ? 0.63 : 0.07, 0.414, 0.3, 0.21], pink),
    verdict(foot, fail ? red : green),
  ];
  const moves: Move[] = onWord(last, enter("result", "rise", 0.3));
  for (const [j, text] of [a, b].entries()) {
    const y = 0.38 + 0.265 * j,
      c = j === 0 ? (pass ? green : blue) : fail ? red : green,
      active = j === 0 ? !fail : !pass;
    const link = send(
      "wire" + j,
      merge ? [0.38, y] : [0.385, 0.515],
      merge ? [0.615, 0.515] : [0.62, y],
      c,
      0.52,
    );
    const node = card("node" + j, text, [merge ? 0.07 : 0.63, y - 0.086, 0.3, 0.172], c);
    if (active) {
      items.push(...link.items, { ...node, fill: "solid" });
      moves.push(
        ...onWord(
          j === 0 ? first : second,
          link.moves,
          delay(merge ? 0 : 0.18, enter(node.id, "zoom", 0.36)),
        ),
      );
    } else items.push({ ...node, opacity: 0.27 }, { ...link.items[0]!, opacity: 0.22, dash: true });
  }
  return scene(section, title, items, moves);
}
export function contrast(name: string): Parts {
  const pale = name === "pale",
    again = name === "again",
    measure = name === "measure",
    bad = pale || again;
  const gauge = meter("contrast", [0.46, 0.57, 0.45, 0.042], pale || measure ? 0 : 16.47, 18, 4.5);
  const items: CanvasItem[] = [
    panel("paper", [0.092, 0.33, 0.284, 0.39], "#f4f1ea"),
    label("letter", "B", [0.092, 0.365, 0.284, 0.307], pale ? "#ffffff" : "#10131a"),
    ...gauge.items,
    label("minimum", "4.5 minimum", [0.451, 0.673, 0.245, 0.044], gold, "mono"),
    label(
      "ratio",
      bad ? "1.13 : 1" : "16.47 : 1",
      [0.46, 0.341, 0.45, 0.126],
      bad ? red : green,
      "mono",
    ),
    verdict(
      pale
        ? "White on #f4f1ea"
        : again
          ? "FAIL   •   Fix before review"
          : measure
            ? "#10131a on #f4f1ea"
            : "PASS   •   Above the minimum",
      bad ? red : green,
    ),
  ];
  const moves: Move[] = [];
  if (again) {
    items.push(label("before", "16.47 : 1", [0.46, 0.341, 0.45, 0.126], green, "mono"));
    moves.push(
      ...onWord(
        "turns",
        gauge.to(1.13, 0.61),
        tween("letter", { color: "#ffffff" }, 0.61),
        delay(0.34, swap("before", "ratio")),
      ),
      ...reveal("white"),
    );
  } else if (pale || measure) {
    moves.push(
      ...onWord(pale ? "white" : "measures", gauge.to(pale ? 1.13 : 16.47), enter("ratio", "zoom")),
      ...reveal(pale ? "almost" : "paper"),
    );
  } else
    moves.push(
      ...onWord("minimum", enter("contrast-limit", "draw"), enter("minimum", "rise")),
      ...reveal("4"),
    );
  return scene(
    again ? "Future change  /  simulation" : pale ? "Round one  /  recreation" : "style.test.ts",
    pale
      ? "Can you read this letter?"
      : measure
        ? "Measure the contrast"
        : again
          ? "What if the color changes back?"
          : "Set a minimum contrast",
    items,
    moves,
  );
}
