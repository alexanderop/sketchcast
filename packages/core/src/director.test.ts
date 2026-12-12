import { expect, it } from "vite-plus/test";
import { decodeVideoSync } from "@sketchcast/contracts/video";
import {
  bounds,
  camera,
  codeWalk,
  codeFocus,
  column,
  connect,
  continuation,
  extract,
  fit as fitGroup,
  follow,
  frame,
  grid,
  highlight,
  node,
  queue,
  refactor,
  row,
  spotlight,
  spring,
  stack,
  tokenLine,
  travel,
} from "./director.ts";
import { canvas, card, say, tween } from "./motion.ts";
import { regenerate } from "./regenerate.ts";
import { lensProblems, lensTweens } from "./scenes/lens.ts";
import { checkVideo } from "./rules.ts";
import { clipScene } from "./scenes/clip.ts";
import type { CanvasScene } from "./types.ts";

const a = card("a", "Source", [0.1, 0.2, 0.2, 0.1]);
const b = card("b", "Target", [0.7, 0.2, 0.2, 0.1]);
const plan = {
  start: 0,
  duration: 4,
  beats: [
    {
      file: "",
      at: 0.2,
      length: 3,
      words: [
        { word: "go", start: 0.1, end: 0.3 },
        { word: "go", start: 1.55, end: 1.8 },
      ],
    },
  ],
};
const check = (scene: CanvasScene) =>
  checkVideo(decodeVideoSync({ title: "Review", parts: [{ name: "Example", scenes: [scene] }] }));
it("a camera move tracks a repeated spoken word and keeps its crop on the board", () => {
  const scene = canvas([a, b], frame(say("Go go"), camera.focus("b", 2, "go#2")));
  expect(check(scene)).toEqual([]);
  const [move] = lensTweens(scene, plan, "page", { width: 1920, height: 1080 });
  expect(move).toContain("x: -960.00");
  expect(move).toContain("1.75);");
  expect(
    lensProblems(canvas([a], frame(say("Go"), camera.focus("missing", 9, "gone")))),
  ).toHaveLength(3);
  expect(check(canvas([a], frame(say("Reset"), camera.reset())))).toEqual([]);
});
it("positions nested groups, spans and independent connectors inside the frame", () => {
  const groups = row([node("db", "database", "Accounts"), column([a, b])]);
  expect(check(canvas(groups, say("Read the record.")))).toEqual([]);
  expect(grid([a, b], 1)[0]!.y).toBeLessThan(grid([a, b], 1)[1]!.y);
  expect(bounds(fitGroup(a, [0, 0, 1, 1]))).toEqual([
    expect.closeTo(0),
    expect.closeTo(0.25),
    expect.closeTo(1),
    expect.closeTo(0.5),
  ]);
  expect(stack([a, b], [0, 0, 1, 1])).toHaveLength(2);
  expect(() => grid([a, b], 0)).toThrow();
  const path = connect("transfer", a, b);
  expect(check(canvas([a, b, ...path.items], say("Move.", path.moves)))).toEqual([]);
  expect(queue("jobs", ["Build", "Test"], [0.1, 0.1, 0.8, 0.2])).toHaveLength(2);
  expect(
    check(
      canvas([a, b], say("Show.", spotlight([a, b], "b")), say("Go.", spring("b", { x: 0.6 }))),
    ),
  ).toEqual([]);
});
it("keeps end positions by identity and produces editable paths", () => {
  const earlier = canvas([a], say("Start.", tween("a", { x: 0.3 })));
  const next = continuation(earlier, [b, { ...a, x: 0.5 }], "Go.");
  expect(next.items[1]?.x).toBe(0.3);
  expect(check(next)).toEqual([]);
  expect(
    travel(a, [
      [0.2, 0.25],
      [0.5, 0.25],
    ])[1]?.after,
  ).toBe(0.5);
  expect(check(canvas([a], ...follow(a, [[0.5, 0.3]], ["Travel."])))).toEqual([]);
});
it("extracts a source line, walks values and keeps code tokens editable", () => {
  const code = "let x = 1\nx += 1";
  const revision = refactor([
    { source: code, say: "Start here." },
    { source: code + "\nreturn x", say: "Return x.", cue: "return" },
  ]);
  expect(check(revision)).toEqual([]);
  expect(revision.steps[1]?.moves?.[0]).toMatchObject({
    how: "shift",
    cue: "return",
    with: "revision-1",
  });
  expect(codeFocus(code, "x", 2)).toBe(2);
  expect(highlight("a", code, "+=").lines).toEqual([2]);
  expect(extract("a", code, "+=", [0, 0, 0.4, 0.1]).text).toBe("x += 1");
  expect(() => codeFocus(code, "missing")).toThrow();
  expect(
    check(
      codeWalk(code, [
        { say: "One.", find: "let", value: "1" },
        { say: "Two.", find: "+=", cue: "two", value: "2" },
      ]),
    ),
  ).toEqual([]);
  expect(
    check(
      canvas(
        tokenLine(
          [
            { id: "first", text: "let " },
            { id: "second", text: "x" },
          ],
          [0.1, 0.2, 0.5, 0.1],
        ),
        say("Tokens."),
      ),
    ),
  ).toEqual([]);
});
it("merges independent changes by layer ID and preserves approvals", () => {
  const base = { items: [a, b] };
  const edited = {
    items: [
      { ...b, locked: true },
      { ...a, x: 0.2 },
    ],
  };
  const proposal = {
    items: [
      { ...a, text: "New" },
      { ...b, text: "Changed" },
    ],
  };
  expect(regenerate(base, edited, proposal)).toEqual({
    value: { items: [edited.items[0], { ...a, x: 0.2, text: "New" }] },
    conflicts: [],
  });
  expect(regenerate(base, edited, { items: [{ ...a, x: 0.3 }, b] }).conflicts).toContain(
    "video.items[a].x",
  );
  expect(regenerate(a, { ...a, approved: true }, b).value).toEqual({ ...a, approved: true });
  expect(
    regenerate({ scenes: [a] }, { scenes: [b] }, { scenes: [] }).conflicts.length,
  ).toBeGreaterThan(0);
});
it("applies an in-frame zoom only to recordings with a focus region", () => {
  const html = clipScene(
    { type: "clip", video: "clip.mp4", say: "Look.", focus: { x: 0.8, y: 0.8, w: 0.2, h: 0.2 } },
    plan,
    "demo",
    "clip.mp4",
    4,
    16 / 9,
    () => {},
  );
  expect(html).toContain('tl.to("#demo-video", { scale: 4.00, x: -2400.00');
});
it("frames the current pose before a later move in the same sentence", () => {
  const scene = canvas(
    [a],
    frame(say("Go go", { ...tween("a", { x: 0.7 }), cue: "go#2" }), camera.focus("a", 2, "go")),
  );
  expect(lensTweens(scene, plan, "page", { width: 1920, height: 1080 })[0]).toContain("x: 960.00");
});
it("rejects ambiguous scene identities across parts", () => {
  const scene = { ...canvas([a], say("Go.")), sceneId: "intro" };
  expect(
    checkVideo({
      title: "Test",
      parts: ["A", "B"].map((name) => ({ name, scenes: [scene] })),
    }).join(),
  ).toContain("sceneId");
});
