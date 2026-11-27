import { expect, it } from "vite-plus/test";
import { SCENES } from "../catalog.ts";
import { checkVideo } from "../rules.ts";
import { diagramScene } from "../scenes/sketch.ts";
import { linesOf } from "../speech.ts";
import type { Diagram, DiagramScene, Scene, Video } from "../types.ts";
import { idsOf, layoutDiagram, wrap } from "./diagrams.ts";

const video = (scene: Scene): Video => ({
  title: "Test",
  parts: [{ name: "One", scenes: [scene] }],
});
const scene = (diagram: Diagram, show: string[][]): DiagramScene => ({
  type: "diagram",
  diagram,
  steps: show.map((ids, n) => ({ show: ids, say: `Step ${n + 1}.` })),
});

const sequence: Diagram = {
  kind: "sequence",
  actors: [
    { id: "agent", text: "Agent" },
    { id: "page", text: "Page" },
  ],
  messages: [
    { id: "ask", from: "agent", to: "page", text: "list tools" },
    { id: "answer", from: "page", to: "agent", text: "add_to_cart", reply: true },
    { id: "think", from: "agent", to: "agent", text: "pick one" },
  ],
};
const kinds: Diagram[] = [
  sequence,
  {
    kind: "timeline",
    events: [
      { id: "a", when: "2014", text: "Vue is released" },
      { id: "b", when: "2020", text: "Vue 3" },
    ],
  },
  {
    kind: "gantt",
    unit: "s",
    bars: [
      { id: "a", text: "install", from: 0, to: 14 },
      { id: "b", text: "tests", from: 14, to: 41 },
    ],
  },
  {
    kind: "pie",
    slices: [
      { id: "a", text: "framework", value: 60 },
      { id: "b", text: "your code", value: 40 },
    ],
  },
  {
    kind: "mindmap",
    root: "State",
    branches: [
      { id: "a", text: "local", leaves: [{ id: "a1", text: "ref" }] },
      { id: "b", text: "shared" },
    ],
  },
  {
    kind: "quadrant",
    x: ["simple", "powerful"],
    y: ["slow", "fast"],
    points: [{ id: "a", text: "Vue", x: 0.6, y: 0.7 }],
  },
  {
    kind: "entities",
    entities: [
      { id: "user", title: "User", fields: ["id", "email"] },
      { id: "order", title: "Order", fields: ["id", "user_id"] },
      { id: "item", title: "Item", fields: ["id"] },
    ],
    links: [
      { from: "order", to: "user", text: "belongs to" },
      { from: "item", to: "user" },
    ],
  },
  {
    kind: "c4",
    rows: [
      [{ id: "buyer", text: "Buyer", is: "person" }],
      [
        { id: "web", text: "Web app", is: "container", tech: "Vue", about: "Shows the shop" },
        { id: "db", text: "Orders", is: "database", tech: "Postgres" },
        { id: "bank", text: "Bank", is: "system", external: true },
      ],
    ],
    boundary: { text: "Shop", holds: ["web", "db"] },
    links: [
      { from: "buyer", to: "web", text: "orders tea" },
      { from: "web", to: "db", text: "reads and writes" },
    ],
  },
];

it("every kind is laid out into shapes that each belong to an item, or to none", () => {
  for (const diagram of kinds) {
    const layout = layoutDiagram({ title: "A title", diagram });
    const ids = new Set(["", ...idsOf(diagram)]);
    const owners = [...layout.texts, ...layout.boxes, ...layout.paths].map((shape) => shape.owner);
    expect(owners.length, diagram.kind).toBeGreaterThan(2);
    expect(
      owners.filter((owner) => !ids.has(owner)),
      diagram.kind,
    ).toEqual([]);
    // Every item draws something, so a step that shows it is never empty.
    for (const id of idsOf(diagram)) expect(owners, `${diagram.kind} ${id}`).toContain(id);
    expect(layout.width).toBeGreaterThan(200);
    expect(layout.height).toBeGreaterThan(150);
  }
});

it("a pie writes each slice's share, and the same diagram is drawn the same way twice", () => {
  const pie = kinds[3]!;
  const texts = layoutDiagram({ diagram: pie }).texts.map((text) => text.lines.join(" "));
  expect(texts).toEqual(["framework 60%", "your code 40%"]);
  expect(layoutDiagram({ diagram: pie })).toEqual(layoutDiagram({ diagram: pie }));
});

it("each step of a diagram is a sentence, and shows its items when it is spoken", () => {
  const shown = scene(sequence, [
    ["agent", "page", "ask"],
    ["answer", "think"],
  ]);
  expect(checkVideo(video(shown))).toEqual([]);
  expect(linesOf(video(shown)).map((line) => line.say)).toEqual(["Step 1.", "Step 2."]);
  const html = diagramScene(
    shown,
    {
      start: 0,
      duration: 5,
      beats: [
        { file: "", at: 0.3, length: 2 },
        { file: "", at: 2.6, length: 2 },
      ],
    },
    "scene-01",
    () => undefined,
  );
  // The second step's lines draw themselves just before its sentence.
  expect(html).toContain('tl.fromTo("path.scene-01-p1", { strokeDashoffset: 1 }');
  expect(html).toContain("add_to_cart");
  // A diagram has no fields to click on the picture.
  expect(html).not.toContain("data-edit");
});

it("a diagram is checked: every item once, and what its kind needs", () => {
  const problems = (diagram: Diagram, show: string[][]) =>
    checkVideo(video(scene(diagram, show))).join("\n");
  expect(problems(sequence, [["agent", "page", "ask", "answer"]])).toMatch(
    /"think" is never shown/,
  );
  expect(problems(sequence, [["agent", "page", "ask", "answer", "think", "ask", "nope"]])).toMatch(
    /"ask" is shown more than once[\s\S]*|a step shows "nope"/,
  );
  expect(
    problems({ ...sequence, messages: [{ id: "m", from: "agent", to: "ghost", text: "hi" }] }, [
      ["agent", "page", "m"],
    ]),
  ).toMatch(/goes from or to an actor that does not exist/);
  expect(
    problems({ kind: "gantt", bars: [{ id: "a", text: "x", from: 5, to: 2 }] }, [["a"]]),
  ).toMatch(/from a smaller "from" to a larger "to"/);
  expect(problems({ kind: "pie", slices: [{ id: "a", text: "x", value: 1 }] }, [["a"]])).toMatch(
    /at least 2 slices/,
  );
  expect(
    problems(
      {
        kind: "quadrant",
        x: ["a", "b"],
        y: ["c", "d"],
        points: [{ id: "p", text: "x", x: 2, y: 0 }],
      },
      [["p"]],
    ),
  ).toMatch(/shares from 0 to 1/);
});

it("a C4 diagram keeps what is not held out of its boundary, and draws its shapes", () => {
  const c4: Diagram = {
    kind: "c4",
    rows: [
      [
        { id: "web", text: "Web", is: "container", icon: "browser" },
        { id: "bank", text: "Bank", is: "system", external: true },
        { id: "db", text: "Orders", is: "database" },
      ],
    ],
    boundary: { text: "Shop", holds: ["web", "db"] },
    links: [{ from: "web", to: "db", tech: "SQL", both: true }],
  };
  expect(checkVideo(video(scene(c4, [["web", "bank", "db", "web-db"]]))).join("\n")).toMatch(
    /"bank" stands inside the boundary's frame/,
  );
  const layout = layoutDiagram({ diagram: c4 });
  // A database is a cylinder and not a card, so only the other two are boxes.
  expect(layout.boxes.map((box) => box.owner)).toEqual(["web", "bank"]);
  expect(layout.texts.map((text) => text.lines.join(" "))).toContain("[SQL]");
});

it("the catalogue's diagram example passes the rules", () => {
  const example = SCENES.find((entry) => entry.name === "diagram")!.example;
  expect(checkVideo(video(example))).toEqual([]);
});

it("wraps a text at its spaces", () => {
  expect(wrap("Vue 3 and the Composition API", 15)).toBe("Vue 3 and the\nComposition API");
  expect(wrap("short", 15)).toBe("short");
});
