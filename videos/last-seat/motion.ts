import { readFileSync } from "node:fs";
import { art, note, relay } from "../../packages/core/src/ink.ts";
import {
  canvas,
  delay,
  enter,
  label,
  onWord,
  panel,
  say,
  stagger,
  tween,
} from "../../packages/core/src/motion.ts";
import { frame, camera } from "../../packages/core/src/director.ts";
import { writeMotion } from "../../packages/core/src/motion.node.ts";
import type { CanvasItem, Move } from "../../packages/core/src/types.ts";
if (process.argv.includes("--score")) await import("./score.mjs");
const lines: string[][] = JSON.parse(
  readFileSync(new URL("./lines.json", import.meta.url), "utf8"),
);
const line = (scene: number, beat = 0) => lines[scene]![beat]!;
const cream = "#fff1cc",
  mint = "#6de5cf",
  gold = "#ffc95c",
  red = "#ff785f";
const sky = art("sky", "orbit", [0.5, 0.5], 1);
const cap = (text: string) => label("cap", text, [0.12, 0.075, 0.76, 0.048], gold, "mono");
const title = (text: string) => label("title", text, [0.06, 0.153, 0.88, 0.102], cream);
const leave = (on: string): Move => ({ on, do: "leave", how: "fade", for: 0.25 });
const pop = (on: string): Move[] => [
  tween(on, { scale: 1.13 }, 0.18, "out"),
  ...delay(0.18, tween(on, { scale: 1 }, 0.28)),
];
const swap = (on: string, withId: string): Move => ({
  on,
  do: "swap",
  how: "dissolve",
  with: withId,
  for: 0.22,
});
const pilot = (id: string, x: number, color: typeof mint | typeof gold) => ({
  ...art(id, "astronaut", [x, 0.56], 0.34, color),
  float: true,
});
const a = pilot("a", 0.165, mint),
  b = pilot("b", 0.835, gold);
const db = art("store", "database", [0.5, 0.54], 0.32, "#b7a3ff", "working");
const pass = (id: string, x: number, turn: number) => ({
  ...art(id, "ticket", [x, 0.715], 0.19, cream),
  turn,
});
const ship = { ...art("ship", "rocket", [0.735, 0.41], 0.62, red), turn: 24, float: true };
const intro = canvas(
  [
    sky,
    label("series", "CONCURRENCY    /    01", [0.04, 0.15, 0.46, 0.05], mint, "mono"),
    label("headline", "The last seat", [0.023, 0.238, 0.57, 0.158], cream),
    art("ink", "underline", [0.43, 0.414], 0.058, gold),
    note("question", "Who gets home?", [0.3, 0.53], 0.077, gold),
    ship,
    { ...a, x: 0.14, y: 0.61, h: 0.26, w: 0.146 },
    { ...b, x: 0.345, y: 0.61, h: 0.26, w: 0.146 },
    { ...pass("one", 0.264, -12), y: 0.693 },
    { ...pass("two", 0.473, 10), y: 0.693 },
  ],
  say(
    line(0),
    enter("series", "fade"),
    enter("headline", "rise", 0.6),
    onWord("seat", enter("ink", "wipe")),
    tween("ship", { y: 0.084, x: 0.58 }, 2.6, "out"),
    onWord("home", enter("question", "wipe")),
  ),
  say(
    line(0, 1),
    stagger(0.16, enter("a", "zoom"), enter("b", "zoom")),
    onWord("a", stagger(0.12, enter("one", "zoom"), enter("two", "zoom"))),
  ),
);
const outbound = relay("read-a", [0.26, 0.5], [0.426, 0.49], mint, -0.08);
const inbound = relay("read-b", [0.74, 0.5], [0.574, 0.49], gold, -0.08);
const ask = canvas(
  [
    sky,
    cap("01   /   READ"),
    title("One seat left"),
    a,
    b,
    db,
    ...outbound.items,
    ...inbound.items,
    note("yes-a", "Yes!", [0.315, 0.648], 0.085, mint, -9),
    note("yes-b", "Yes!", [0.685, 0.648], 0.085, gold, 8),
  ],
  say(line(1), enter("store", "zoom"), onWord("asked", outbound.moves, delay(0.2, inbound.moves))),
  frame(say(line(1, 1), pop("store")), camera.focus("store", 1.16)),
  frame(
    say(line(1, 2), onWord("same", enter("yes-a", "zoom"), delay(0.1, enter("yes-b", "zoom")))),
    camera.reset(),
  ),
);
const count = (id: string, text: string) =>
  label(id, text, [0.32, 0.725, 0.36, 0.069], cream, "mono");
const race = canvas(
  [
    sky,
    cap("02   /   WRITE"),
    title("Both write zero"),
    a,
    b,
    db,
    count("one", "seats = 1"),
    count("zero", "seats = 0"),
    pass("first", 0.215, -10),
    pass("second", 0.785, 12),
    note("stale", "still saw 1", [0.807, 0.33], 0.064, gold, 6),
    note("race", "Race condition!", [0.5, 0.205], 0.1, red, -4),
  ],
  say(
    line(2),
    onWord("booking", pop("a")),
    onWord("zero", swap("one", "zero"), enter("first", "zoom")),
  ),
  say(
    line(2, 1),
    onWord("old", enter("stale", "wipe")),
    onWord("zero", pop("zero"), enter("second", "zoom")),
  ),
  say(
    line(2, 2),
    pop("first"),
    delay(0.24, pop("second")),
    onWord("seat", leave("title"), leave("stale")),
    onWord("race", enter("race", "zoom")),
  ),
);
const sql = (id: string, text: string, y: number): CanvasItem => ({
  id,
  is: "code",
  text,
  lang: "sql",
  x: 0.102,
  y,
  w: 0.57,
  h: 0.085 * text.split("\n").length,
});
const fix = canvas(
  [
    sky,
    cap("03   /   ATOMIC UPDATE"),
    title("Check and write together"),
    panel("console", [0.064, 0.336, 0.581, 0.413], "#202d45"),
    sql("set", "UPDATE flights\nSET seats = seats - 1", 0.39),
    sql("guard", "WHERE id = 7 AND seats > 0", 0.565),
    art("ink", "underline", [0.534, 0.667], 0.051, gold),
    art("guard-icon", "shield", [0.793, 0.525], 0.343, mint, "success"),
    note("why", "Only if available", [0.783, 0.772], 0.061, mint),
  ],
  say(line(3), enter("console", "rise"), enter("title", "rise"), enter("set", "type", 1.2)),
  say(
    line(3, 1),
    onWord("only", enter("guard", "type", 1)),
    onWord("still", enter("ink", "wipe"), enter("guard-icon", "zoom")),
    onWord("single", enter("why", "wipe")),
  ),
);
const safe = canvas(
  [
    sky,
    cap("04   /   RESULT"),
    title("Check the affected row count"),
    a,
    b,
    db,
    note("yes", "1 row", [0.31, 0.362], 0.072, mint),
    note("no", "0 rows", [0.69, 0.362], 0.072, red, 6),
    pass("first", 0.215, -10),
    { ...b, id: "sad", art: { kind: "astronaut", state: "error" } },
    art("badge", "shield", [0.765, 0.712], 0.15, red, "error"),
    count("zero", "seats = 0"),
  ],
  say(
    line(4),
    onWord("request", pop("store")),
    onWord("one", enter("yes", "wipe"), enter("zero", "zoom")),
    onWord("ticket", enter("first", "zoom")),
  ),
  say(
    line(4, 1),
    onWord("zero", enter("no", "wipe"), swap("b", "sad")),
    onWord("no", enter("badge", "zoom")),
  ),
);
const fin = canvas(
  [
    sky,
    cap("THE LAST SEAT   /   01"),
    label("end", "One seat.\nOne ticket.", [0.03, 0.3, 0.53, 0.305], cream),
    art("line", "underline", [0.338, 0.63], 0.083, mint),
    note("endnote", "One atomic update.", [0.296, 0.764], 0.072, mint),
    { ...ship, turn: 10, y: 0.23 },
    art("flare", "burst", [0.735, 0.48], 0.73, gold),
  ],
  say(
    line(5),
    enter("end", "rise"),
    enter("ship", "rise"),
    onWord("decide", enter("flare", "zoom")),
  ),
  say(
    line(5, 1),
    onWord("database", enter("line", "wipe"), leave("flare")),
    onWord("change", enter("endnote", "wipe")),
    onWord(
      "same",
      tween("ship", { y: 0, x: 0.622, scale: 0.32 }, 1.42, "in"),
      delay(1.05, leave("ship")),
    ),
  ),
);
const scenes = [intro, ask, race, fix, safe, fin];
const names = ["The last seat", "The read", "The race", "The update", "The result", "Liftoff"];
console.log(
  writeMotion(
    import.meta.dirname,
    {
      title: "The last seat",
      music: { file: "orbit.m4a", volume: 0.21 },
      parts: scenes.map((scene, i) => ({
        name: names[i]!,
        scenes: [{ ...scene, sceneId: "seat-" + i }],
      })),
    },
    process.argv.includes("--merge") ? "merge" : process.argv.includes("--apply"),
  ),
);
