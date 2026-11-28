import { expect, it } from "vite-plus/test";
import { colorValue } from "../canvasLook.ts";
import { checkVideo } from "../rules.ts";
import { linesOf } from "../speech.ts";
import { theme, withFormat } from "../theme.ts";
import { plan } from "../timeline.ts";
import type { BlocksScene, CanvasItem, CanvasScene, Move, Scene, Video } from "../types.ts";
import { blocksScene } from "./blocks.ts";
import { canvasScene } from "./canvas.ts";

const box: CanvasItem = { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3, text: "Page" };
const arrow: CanvasItem = { id: "go", is: "arrow", x: 0.6, y: 0.5, w: -0.2, h: 0.1 };
const canvas = (items: CanvasItem[], moves: Move[] = []): CanvasScene => ({
  type: "canvas",
  items,
  steps: [{ say: "First this." }, { say: "Then that happens here.", moves }],
});
const video = (scene: Scene): Video => ({
  title: "Test",
  parts: [{ name: "One", scenes: [scene] }],
});
const planOf = (scene: Scene) =>
  plan(
    linesOf(video(scene)),
    linesOf(video(scene)).map(() => ({ file: "", length: 3 })),
  )[0]!;
const draw = (scene: CanvasScene) =>
  canvasScene(
    scene,
    planOf(scene),
    "s",
    (path) => path,
    () => {},
  );
const problems = (scene: Scene) => checkVideo(video(scene));

it("an item stands where its shares of the picture put it", async () => {
  const html = await draw(canvas([box]));
  expect(html).toContain('data-place="item:box"');
  expect(html).toContain("left: 192.0px; top: 216.0px; width: 576.0px; height: 324.0px;");
  expect(html).toContain('data-edit="item:box:text"');
});

it("a line's box is the one its two ends span, and it says which way it runs", async () => {
  const html = await draw(canvas([arrow]));
  expect(html).toContain('data-dir="-1,1"');
  expect(html).toContain("left: 768.0px; top: 540.0px; width: 384.0px; height: 108.0px;");
});

it("a shape is drawn in by the pen unless the move names another way", async () => {
  const drawn = await draw(canvas([box], [{ on: "box", do: "enter" }]));
  expect(drawn).toContain("strokeDashoffset: 1");
  const faded = await draw(canvas([box], [{ on: "box", do: "enter", how: "fade" }]));
  expect(faded).not.toContain("strokeDashoffset: 1");
});

it("a move happens `after` seconds into its sentence, and never after the sentence", async () => {
  const scene = canvas([box], [{ on: "box", do: "move", place: { x: 0.2 }, after: 1 }]);
  const start = planOf(scene).beats[1]!.at - 0.05;
  const html = await draw(scene);
  // A tenth of the picture to the right is 192 pixels.
  expect(html).toContain(
    `{ x: 192, duration: 0.60, ease: "power2.inOut" }, ${(start + 1).toFixed(2)});`,
  );
  const late = await draw(canvas([box], [{ on: "box", do: "move", place: { x: 0.2 }, after: 9 }]));
  expect(late).toContain(`}, ${(planOf(scene).duration - 0.4).toFixed(2)});`);
});

it("a thing goes to several places in one sentence, and the later move takes over", async () => {
  const scene = canvas(
    [box],
    [
      { on: "box", do: "move", place: { x: 0.3 }, after: 1.5 },
      { on: "box", do: "move", place: { x: 0.2 }, after: 0.2 },
      { on: "box", do: "move", place: { y: 0.5 }, after: 1.8, for: 1 },
    ],
  );
  const start = planOf(scene).beats[1]!.at - 0.05;
  const at = (seconds: number) => (start + seconds).toFixed(2);
  const html = await draw(scene);
  // The first move has arrived long before the second starts, so it keeps its own length.
  expect(html).toContain(`{ x: 192, duration: 0.60, ease: "power2.inOut" }, ${at(0.2)});`);
  // The second is still on its way when the third starts, so it arrives just then.
  expect(html).toContain(`{ x: 384, duration: 0.30, ease: "power2.inOut" }, ${at(1.5)});`);
  expect(html).toContain(`{ y: 324, duration: 1.00, ease: "power2.inOut" }, ${at(1.8)});`);
});

it("the rules let a thing move a few times in one sentence, each at its own moment", () => {
  const move = (after?: number): Move => ({
    on: "box",
    do: "move",
    place: { x: 0.2 },
    ...(after === undefined ? {} : { after }),
  });
  expect(problems(canvas([box], [move(), move(0.5), move(1), move(1.5)]))).toEqual([]);
  expect(problems(canvas([box], [move(), move(0.5), move(1), move(1.5), move(2)]))[0]).toContain(
    'moves "box" 5 times',
  );
  expect(problems(canvas([box], [move(), move(0)]))[0]).toContain("at the same moment");
  // The same moment in two sentences is two moments.
  expect(
    problems({
      ...canvas([box], [move(0.5)]),
      steps: [
        { say: "First this.", moves: [move(0.5)] },
        { say: "Then that.", moves: [move(0.5)] },
      ],
    }),
  ).toEqual([]);
  const title = (after: number): Move => ({ ...move(after), on: "title" });
  expect(problems(blocks([title(1), title(1)]))[0]).toContain("at the same moment");
});

it("a tall picture shows the same board, as wide as the picture", async () => {
  const html = await withFormat("tall", () => draw(canvas([box])));
  expect(html).toContain("width: 1080px; height: 608px;");
});

it("the rules keep a canvas inside the picture and its moves to what an item can do", () => {
  expect(
    problems(canvas([box, arrow], [{ on: "go", do: "enter", how: "draw", after: 0.5 }])),
  ).toEqual([]);
  expect(problems(canvas([{ ...box, x: 0.9 }]))[0]).toContain("leaves the picture");
  expect(problems(canvas([{ ...box, w: 0 }]))[0]).toContain("has no size");
  expect(problems(canvas([box], [{ on: "box", do: "enter", how: "type" }]))[0]).toContain(
    "only a text or code is typed in",
  );
  expect(problems(canvas([box], [{ on: "box", do: "reveal" }]))[0]).toContain("blocks scene");
  expect(problems(canvas([box], [{ on: "box", do: "move" }]))[0]).toContain('needs a "place"');
  expect(problems(canvas([box], [{ on: "box", do: "enter", after: 30 }]))[0]).toContain('"after"');
  expect(problems(canvas([{ id: "pen", is: "pen", x: 0.1, y: 0.1, w: 0.2, h: 0.2 }]))[0]).toContain(
    '"points"',
  );
});

const blocks = (moves: Move[], nudge?: { x: number; y: number }): BlocksScene => ({
  type: "blocks",
  blocks: [{ id: "title", block: "text", text: "Before", ...(nudge ? { nudge } : {}) }],
  steps: [{ say: "First this." }, { say: "Then that happens here.", moves }],
});
const drawBlocks = (scene: BlocksScene) =>
  blocksScene(
    scene,
    planOf(scene),
    "s",
    (path) => path,
    () => {},
  );

it("a nudge pushes a block in the wide picture and is left out of the tall one", async () => {
  const scene = blocks([], { x: 0.1, y: -0.05 });
  expect(await drawBlocks(scene)).toContain('gsap.set("#s-title-w", { x: 192, y: -54 });');
  expect(await withFormat("tall", () => drawBlocks(scene))).not.toContain('gsap.set("#s-title-w"');
});

it("a block without the new fields is drawn as it always was", async () => {
  const html = await drawBlocks(blocks([{ on: "title", do: "enter" }]));
  expect(html).toContain(
    'tl.fromTo("#s-title", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.4',
  );
  expect(problems(blocks([{ on: "title", do: "enter", how: "draw" }]))[0]).toContain(
    "only a shape of a canvas is drawn in",
  );
});

it("a leave goes out the way its `how` says, as long and as soft as the move asks", async () => {
  const html = await draw(
    canvas([box], [{ on: "box", do: "leave", how: "slide", for: 0.8, ease: "bounce" }]),
  );
  expect(html).toContain(
    'tl.to("#s-box", { opacity: 0, x: 90, duration: 0.80, ease: "bounce.in" }',
  );
  const erased = await draw(canvas([box], [{ on: "box", do: "leave", how: "draw" }]));
  // The pen takes the strokes back one after another, the last one first, in 0.45 s in all.
  const [, each, amount] = erased.match(
    /tl\.to\("#s-box path:not\(\.s-solid\)", \{ strokeDashoffset: 1.01, duration: ([\d.]+), ease: "[^"]+", stagger: \{ amount: ([\d.]+), from: "end" \}/,
  )!;
  expect(Number(each) + Number(amount)).toBeCloseTo(0.45, 2);
});

it("a morph starts the new item at the place and the size of the old one", async () => {
  // A picture is not drawn by the pen, so the two boxes morph into each other.
  const next: CanvasItem = {
    id: "big",
    is: "image",
    image: "a.png",
    x: 0.5,
    y: 0.2,
    w: 0.6,
    h: 0.6,
  };
  const html = await draw(
    canvas([box, next], [{ on: "box", do: "swap", with: "big", how: "morph" }]),
  );
  // The old box is half as wide and half as tall, and 768 pixels to the left.
  expect(html).toContain(
    'tl.fromTo("#s-big", { opacity: 0, x: -768, y: 0, scaleX: 0.5, scaleY: 0.5, transformOrigin: "0 0" }',
  );
  expect(html).toContain('tl.to("#s-box", { opacity: 0, x: 768, y: 0, scaleX: 2, scaleY: 2');
});

it("a swap starts where the moves before it left the old item, not where the script put it", async () => {
  const next: CanvasItem = {
    id: "big",
    is: "image",
    image: "a.png",
    x: 0.5,
    y: 0.2,
    w: 0.6,
    h: 0.6,
  };
  const scene: CanvasScene = {
    type: "canvas",
    items: [box, next],
    steps: [
      {
        say: "First this.",
        moves: [{ on: "box", do: "move", place: { x: 0.2, w: 0.15, h: 0.15 } }],
      },
      {
        say: "Then that happens here.",
        moves: [{ on: "box", do: "swap", with: "big", how: "morph", after: 1 }],
      },
    ],
  };
  const html = await draw(scene);
  // Moved to 384 pixels and shrunk to 288 by 162: a quarter of the new picture's size.
  expect(html).toContain(
    'tl.fromTo("#s-big", { opacity: 0, x: -576, y: 0, scaleX: 0.25, scaleY: 0.25, transformOrigin: "0 0" }',
  );
  expect(html).toContain('tl.to("#s-box", { opacity: 0, x: 576, y: 0, scaleX: 4, scaleY: 4');
  // A turn and a scale of the same sentence, before the swap, count too.
  const turned = await draw(
    canvas(
      [box, next],
      [
        { on: "box", do: "move", place: { turn: 90, scale: 2 } },
        { on: "box", do: "swap", with: "big", how: "morph", after: 1 },
      ],
    ),
  );
  expect(turned).toMatch(
    /tl\.fromTo\("#s-big", \{ opacity: 0, x: [-\d.]+, y: [-\d.]+, rotation: 90, /,
  );
  // A move after the swap is not where the swap starts from.
  const later = await draw(
    canvas(
      [box, next],
      [
        { on: "box", do: "swap", with: "big", how: "morph" },
        { on: "box", do: "move", place: { x: 0.3 }, after: 1 },
      ],
    ),
  );
  expect(later).toContain('tl.fromTo("#s-big", { opacity: 0, x: -768, y: 0, scaleX: 0.5');
});

it("a move still on its way when a swap starts arrives just then", async () => {
  const next: CanvasItem = { ...box, id: "next", x: 0.5 };
  const html = await draw(
    canvas(
      [box, next],
      [
        { on: "box", do: "move", place: { x: 0.2 }, for: 2 },
        { on: "box", do: "swap", with: "next", after: 0.5 },
      ],
    ),
  );
  expect(html).toContain('tl.to("#s-box-w", { x: 192, duration: 0.50,');
});

it("a morph between two shapes starts from the outline and the colour the moves left", async () => {
  const ring: CanvasItem = { id: "ring", is: "ellipse", x: 0.5, y: 0.2, w: 0.3, h: 0.4 };
  const html = await draw(
    canvas(
      [box, ring],
      [
        { on: "box", do: "move", place: { x: 0.2, color: "bad" } },
        { on: "box", do: "swap", with: "ring", how: "morph", after: 1 },
      ],
    ),
  );
  expect(html).toContain(`tl.fromTo("#s-box-m0", { color: "${colorValue("bad")}" }`);
  const from = /tl\.fromTo\("#s-box-m0-a", \{ attr: \{ d: "([^"]+)"/.exec(html)![1]!;
  const xs = from.match(/[ML](-?[\d.]+)/g)!.map((each) => Number(each.slice(1)));
  // The box was moved from 192 to 384 pixels, and the outline starts there.
  expect(Math.min(...xs)).toBeGreaterThan(380);
  expect(Math.max(...xs)).toBeLessThan(384 + 576 + 4);
});

it("a morph between two drawn shapes turns one outline into the other", async () => {
  const ring: CanvasItem = {
    id: "ring",
    is: "ellipse",
    x: 0.5,
    y: 0.2,
    w: 0.3,
    h: 0.4,
    color: "accent",
  };
  const html = await draw(
    canvas([box, ring], [{ on: "box", do: "swap", with: "ring", how: "morph" }]),
  );
  expect(html).toContain('<svg class="s-morph" id="s-box-m0"');
  const tween =
    /tl\.fromTo\("#s-box-m0-a", \{ attr: \{ d: "([^"]+)".*?\{ attr: \{ d: "([^"]+)"/.exec(html);
  // GSAP tweens a path number by number, so both outlines are written with as many numbers.
  const numbers = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.length;
  expect(numbers(tween![1]!)).toBe(numbers(tween![2]!));
  expect(tween![1]!.startsWith("M")).toBe(true);
  // The colour goes from the old shape's to the new one's, and the real shapes stand at both ends.
  expect(html).toContain('{ color: "');
  expect(html).toContain('tl.fromTo("#s-box .s-pen", { opacity: 1 }, { opacity: 0');
  expect(html).toContain('tl.fromTo("#s-ring .s-pen", { opacity: 0 }, { opacity: 1');
  // An arrow keeps its head at its end while it turns into a line.
  const line: CanvasItem = { id: "line", is: "line", x: 0.1, y: 0.8, w: 0.5, h: 0 };
  const pointed = await draw(
    canvas([arrow, line], [{ on: "go", do: "swap", with: "line", how: "morph" }]),
  );
  expect(pointed).toContain('<path id="s-go-m0-h"');
});

it("a shift moves the words both texts share and fades the others", async () => {
  const old: CanvasItem = {
    id: "old",
    is: "text",
    x: 0.3,
    y: 0.7,
    w: 0.3,
    h: 0.08,
    text: "one take",
  };
  const next: CanvasItem = {
    id: "new",
    is: "text",
    x: 0.3,
    y: 0.6,
    w: 0.4,
    h: 0.12,
    text: "ten takes",
  };
  const html = await draw(
    canvas([old, next], [{ on: "old", do: "swap", with: "new", how: "shift" }]),
  );
  // Every word is an element of its own, and the space between them stays as it was.
  expect(html).toContain(
    '<span class="s-u" id="s-old-u0">one</span> <span class="s-u" id="s-old-u1">take</span>',
  );
  expect(html).toContain('data-edit="item:new:text"');
  expect(html).toContain("const shiftPaint");
  expect(html).toContain('"pairs":[["#s-old-u1","#s-new-u1"]]');
  expect(html).toContain('"gone":[["#s-old-u0",0,0.4]]');
  expect(html).toContain("modifiers: { p: (p) => { shiftPaint(shift, p); return p; } }");
  // The painter is told where each wrapper stands: here neither has moved.
  expect(html).toContain(
    '"stances":[{"wrap":"#s-old-w","x":0,"y":0,"scale":1,"turn":0},{"wrap":"#s-new-w","x":0,"y":0,"scale":1,"turn":0}]',
  );
  const moved = await draw(
    canvas(
      [old, next],
      [
        { on: "old", do: "move", place: { x: 0.4, scale: 1.5, turn: 10 } },
        { on: "old", do: "swap", with: "new", how: "shift", after: 1 },
      ],
    ),
  );
  expect(moved).toContain('{"wrap":"#s-old-w","x":192,"y":0,"scale":1.5,"turn":10}');
  // A text that takes no part in a shift keeps its words as they are.
  const plain = await draw(canvas([old]));
  expect(plain).not.toContain("s-old-u0");
  expect(plain).not.toContain("shiftPaint");
});

it("a shift of code moves the lines that stay", async () => {
  const before: CanvasItem = {
    id: "a",
    is: "code",
    x: 0.1,
    y: 0.1,
    w: 0.4,
    h: 0.2,
    text: "let a = 1\nuse(a)",
  };
  const after: CanvasItem = {
    id: "b",
    is: "code",
    x: 0.1,
    y: 0.1,
    w: 0.4,
    h: 0.3,
    text: "let a = 1\nlet b = 2\nuse(a)",
  };
  const html = await draw(
    canvas([before, after], [{ on: "a", do: "swap", with: "b", how: "shift" }]),
  );
  expect(html).toContain('"pairs":[["#s-a-u0","#s-b-u0"],["#s-a-u1","#s-b-u2"]]');
  expect(html).toContain('<span class="ln" id="s-b-u1"');
});

it("a swap is checked: it names another item, and only a canvas has one", () => {
  expect(problems(canvas([box], [{ on: "box", do: "swap" }]))[0]).toContain('needs "with"');
  expect(problems(canvas([box], [{ on: "box", do: "swap", with: "gone" }]))[0]).toContain(
    "not an item of this canvas",
  );
  expect(
    problems(canvas([box, arrow], [{ on: "box", do: "swap", with: "go", how: "fade" }]))[0],
  ).toContain('a "dissolve", a "push", a "morph" or a "shift"');
  const words: CanvasItem = { id: "word", is: "text", x: 0.1, y: 0.8, w: 0.3, h: 0.08, text: "Hi" };
  expect(
    problems(canvas([box, words], [{ on: "box", do: "swap", with: "word", how: "shift" }]))[0],
  ).toContain('a "shift" turns words into words');
  expect(problems(canvas([words], [{ on: "word", do: "leave", how: "shift" }]))[0]).toContain(
    'belongs to a "swap"',
  );
  expect(problems(canvas([box], [{ on: "box", do: "enter", how: "push" }]))[0]).toContain(
    'belongs to a "swap"',
  );
  expect(problems(canvas([box], [{ on: "box", do: "leave", for: 9 }]))[0]).toContain(
    "0.1 to 3 seconds",
  );
  expect(problems(canvas([box], [{ on: "box", do: "dim", ease: "soft" }]))[0]).toContain(
    '"for" and "ease"',
  );
});

it("a scene with `into` comes in on its stage, and the one before it gives way", async () => {
  const { renderScene } = await import("../build.ts");
  const assets = { url: (path: string) => path, seconds: () => 1, aspect: () => 1 };
  const scene: Scene = { type: "keyword", into: "push", text: "ref", say: "This is a ref." };
  const html = await renderScene(scene, planOf(scene), "s", assets, () => {}, undefined, "fade");
  expect(html).toContain('tl.fromTo("#s-stage", { opacity: 0, x: 220 }');
  expect(html).toContain('tl.to("#s-stage", { opacity: 0, duration: 0.24');
  const plain: Scene = { type: "keyword", text: "ref", say: "This is a ref." };
  expect(await renderScene(plain, planOf(plain), "s", assets, () => {})).not.toContain("x: 220");
  // A wipe starts fast, so the ground left by the scene before is not on screen for long.
  const wiped: Scene = { type: "keyword", into: "wipe", text: "ref", say: "This is a ref." };
  expect(await renderScene(wiped, planOf(wiped), "s", assets, () => {})).toMatch(
    /clipPath: "inset\(0 0% 0 0\)", duration: 0.5, ease: "power2.out"/,
  );
  // A zoom arrives large and settles, and the scene before grows away the same way.
  const zoomed: Scene = { type: "keyword", into: "zoom", text: "ref", say: "This is a ref." };
  const zoomedHtml = await renderScene(
    zoomed,
    planOf(zoomed),
    "s",
    assets,
    () => {},
    undefined,
    "zoom",
  );
  expect(zoomedHtml).toContain("scale: 1.55, transformOrigin");
  expect(zoomedHtml).toMatch(/tl\.to\("#s-stage", \{ opacity: 0, scale: 1\.55/);
});

it("every line drawn in by the pen keeps the fractions of its offset, so it draws instead of popping", async () => {
  // A path has a length of 1, and GSAP would round its offset to whole pixels: 1, then 0.
  const { renderScene } = await import("../build.ts");
  const assets = { url: (path: string) => path, seconds: () => 1, aspect: () => 1 };
  const drawn: Scene[] = [
    { type: "keyword", text: "ref", say: "This is a ref." },
    {
      type: "sketch",
      rows: [
        [
          { id: "a", text: "Page" },
          { id: "b", text: "Agent", box: true },
        ],
      ],
      lines: [{ from: "a", to: "b" }],
      steps: [
        { show: ["a"], say: "First the page." },
        { show: ["b", "a-b"], say: "Then the agent." },
      ],
    },
    {
      type: "cuts",
      cuts: [
        {
          image: "a.png",
          notes: [{ note: "arrow", from: { x: 0.8, y: 0.5 }, to: { x: 0.45, y: 0.25 } }],
        },
      ],
      say: "This line is new.",
    },
  ];
  for (const scene of drawn) {
    const html = await renderScene(scene, planOf(scene), "s", assets, () => {});
    const tweens = html.match(/tl\.\w+\([^;]*strokeDashoffset: 0[^;]*;/g)!;
    expect(tweens.length).toBeGreaterThan(0);
    for (const tween of tweens) expect(tween).toContain("autoRound: false");
  }
});

it("a shape's line is thin, usual or bold, and a bold arrow has a larger head", async () => {
  expect(await draw(canvas([box]))).not.toContain("--pen:");
  expect(await draw(canvas([{ ...box, stroke: "bold" }]))).toContain("--pen: 4.4");
  expect(await draw(canvas([{ ...box, stroke: "thin" }]))).toContain("--pen: 1.8");
  const usual = await draw(canvas([arrow]));
  const bold = await draw(canvas([{ ...arrow, stroke: "bold" }]));
  expect(bold).not.toBe(usual);
});

it("a dashed shape is cut into dashes, and the pen draws them in one after another", async () => {
  const html = await draw(canvas([{ ...box, dash: true }], [{ on: "box", do: "enter" }]));
  // Drawn once around, each dash a path of its own.
  expect(html.match(/<path class="s-pen"/g)!.length).toBeGreaterThan(40);
  // One after another, each about as long as two of them take apart, all within the usual time.
  const [, each, amount] = html.match(
    /tl\.fromTo\("#s-box path:not\(\.s-solid\)", \{ strokeDashoffset: 1.01 \}, \{ strokeDashoffset: 0, duration: ([\d.]+), ease: "none", stagger: \{ amount: ([\d.]+) \}, autoRound: false \}/,
  )!;
  expect(Number(each) + Number(amount)).toBeCloseTo(0.6, 1);
  expect(Number(each)).toBeLessThan(0.05);
  const erased = await draw(
    canvas([{ ...box, dash: true }], [{ on: "box", do: "leave", how: "draw" }]),
  );
  expect(erased).toMatch(/stagger: \{ amount: [\d.]+, from: "end" \}/);
  // The head of a dashed arrow stays solid: its strokes come after the dashes of the shaft.
  const solid = await draw(canvas([arrow]));
  const dashed = await draw(canvas([{ ...arrow, dash: true }]));
  expect(solid.match(/<path class="s-pen"/g)!.length).toBeLessThan(10);
  expect(dashed.match(/<path class="s-pen"/g)!.length).toBeGreaterThan(10);
});

it("the strokes of a solid shape are drawn one after another, not all at once", async () => {
  // In one path of several strokes the dash starts again at each stroke, so they would all be drawn together.
  const html = await draw(canvas([box], [{ on: "box", do: "enter" }]));
  // Two passes around a rectangle are eight strokes.
  expect(html.match(/<path class="s-pen"/g)).toHaveLength(8);
  const [, each, amount] = html.match(
    /tl\.fromTo\("#s-box path:not\(\.s-solid\)", \{ strokeDashoffset: 1.01 \}, \{ strokeDashoffset: 0, duration: ([\d.]+), ease: "power1.inOut", stagger: \{ amount: ([\d.]+) \}, autoRound: false \}/,
  )!;
  expect(Number(each) + Number(amount)).toBeCloseTo(0.6, 1);
  expect(Number(amount)).toBeGreaterThan(0.3);
});

it("an item's own opacity is a layer inside the one a move dims, so the two multiply", async () => {
  const faint = { ...box, opacity: 0.5 };
  const html = await draw(canvas([faint], [{ on: "box", do: "dim" }]));
  expect(html).toContain('<div class="s-in" id="s-box"><div class="s-look" style="opacity: 0.5">');
  expect(html).toContain('tl.to("#s-box", { opacity: 0.25');
  expect(await draw(canvas([box]))).not.toContain('class="s-look"');
});

it("the words inside a shape are fitted, and may be smaller or larger within it", async () => {
  const sizeOf = async (item: CanvasItem) =>
    Number((await draw(canvas([item]))).match(/s-label[^>]+font-size: (\d+)px/)![1]);
  const wide = { ...box, w: 0.5, h: 0.3, text: "Hi" };
  const [small, usual, large] = [
    await sizeOf({ ...wide, textSize: "small" }),
    await sizeOf(wide),
    await sizeOf({ ...wide, textSize: "large" }),
  ];
  expect(small).toBeLessThan(usual);
  expect(large).toBeGreaterThan(usual);
  // Larger never leaves the shape: a narrow box keeps its words inside its width.
  const narrow = { ...box, w: 0.08, h: 0.3, text: "Longer" };
  const width = 0.08 * 1920;
  expect((await sizeOf({ ...narrow, textSize: "large" })) * 6 * 0.56).toBeLessThanOrEqual(width);
});

it("the rules keep each style to the items it works on", () => {
  const text: CanvasItem = { id: "t", is: "text", x: 0.1, y: 0.7, w: 0.2, h: 0.08, text: "Hi" };
  expect(
    problems(
      canvas([
        { ...box, stroke: "bold", dash: true, textSize: "large", opacity: 0.4 },
        { ...arrow, stroke: "thin", dash: true },
        { ...text, opacity: 1 },
      ]),
    ),
  ).toEqual([]);
  expect(problems(canvas([box, { ...text, stroke: "bold" }]))[0]).toContain(
    '"stroke" does nothing',
  );
  expect(problems(canvas([box, { ...text, dash: true }]))[0]).toContain('"dash" does nothing');
  const { text: _words, ...empty } = box;
  expect(problems(canvas([{ ...empty, textSize: "small" }]))[0]).toContain(
    '"textSize" sizes the words inside',
  );
  expect(problems(canvas([box, { ...text, textSize: "large" }]))[0]).toContain('"textSize"');
  expect(problems(canvas([{ ...box, opacity: 0.05 }]))[0]).toContain("Use 0.1 to 1");
  expect(problems(canvas([{ ...box, opacity: 1.5 }]))[0]).toContain("opacity of 1.5");
});

it("a move to another size resizes the item and redraws its pen at the same weight", async () => {
  const html = await draw(
    canvas([box], [{ on: "box", do: "move", place: { w: 0.4, h: 0.2 }, ease: "back" }]),
  );
  // The wrapper takes the new box, the words keep their size inside it.
  expect(html).toMatch(
    /tl\.to\("#s-box-w", \{ width: 768, height: 216, duration: 0\.60, ease: "back\.out\(1\.7\)" \}/,
  );
  expect(html).not.toMatch(/"#s-box-w", \{[^}]*scale/);
  // The svg keeps one pen unit to a pixel ratio, so the line keeps its weight.
  expect(html).toContain('viewBox: "0 0 384.00 108.00"');
  // Every stroke has both its ends written, so scrubbing back puts it where it was.
  const strokes = [
    ...html.matchAll(
      /tl\.fromTo\("#s-box-p(\d+)", \{ attr: \{ d: "([^"]+)" \} \}, \{ attr: \{ d: "([^"]+)" \}/g,
    ),
  ];
  expect(strokes).toHaveLength(8);
  for (const [, , from, to] of strokes)
    expect(from!.match(/-?[\d.]+/g)!.length).toBe(to!.match(/-?[\d.]+/g)!.length);
  expect(html).toContain('id="s-box-p0"');
});

it("a text moved to another size follows its height, like one resized by hand", async () => {
  const words: CanvasItem = {
    id: "note",
    is: "text",
    x: 0.1,
    y: 0.1,
    w: 0.2,
    h: 0.06,
    text: "tools",
  };
  const html = await draw(canvas([words], [{ on: "note", do: "move", place: { h: 0.12 } }]));
  expect(html).toMatch(/tl\.to\("#s-note-w", \{ height: 129\.6, duration/);
  expect(html).toMatch(/tl\.fromTo\("#s-note \.s-words", \{ zoom: 1 \}, \{ zoom: 2,/);
});

it("a move to another colour tweens the line, and the fill with it, from the colour before", async () => {
  const html = await draw(
    canvas(
      [{ ...box, fill: true, color: "quiet" }],
      [
        { on: "box", do: "move", place: { color: "good" }, ease: "snap" },
        { on: "box", do: "move", place: { color: "bad" }, after: 1 },
      ],
    ),
  );
  const tweens = [
    ...html.matchAll(
      /tl\.fromTo\("#s-box svg", \{ color: "([^"]+)" \}, \{ color: "([^"]+)", duration: [\d.]+, ease: "([^"]+)"/g,
    ),
  ];
  expect(tweens.map(([, from, to, ease]) => [from, to, ease])).toHaveLength(2);
  expect(tweens[0]![2]).toBe(tweens[1]![1]);
  expect(tweens[0]![3]).toBe("expo.out");
});

it("a size or a colour in a move belongs to an item of a canvas, and stays on the picture", () => {
  const code: CanvasItem = { id: "code", is: "code", x: 0.1, y: 0.6, w: 0.3, h: 0.1, text: "x" };
  const ok = canvas(
    [box, code],
    [
      { on: "box", do: "move", place: { w: 0.5, h: 0.4, color: "good" }, ease: "elastic" },
      { on: "code", do: "move", place: { h: 0.2 }, after: 1 },
    ],
  );
  expect(problems(ok)).toEqual([]);
  expect(problems(blocks([{ on: "title", do: "move", place: { w: 0.4 } }]))[0]).toContain(
    "belong to an item of a canvas",
  );
  // The box stands at x 0.1, so 0.95 wide reaches past the right edge.
  expect(problems(canvas([box], [{ on: "box", do: "move", place: { w: 0.95 } }]))[0]).toContain(
    "out of the picture",
  );
  // A later move starts where the one before left it.
  const later = canvas(
    [box],
    [
      { on: "box", do: "move", place: { x: 0.5 } },
      { on: "box", do: "move", place: { w: 0.6 }, after: 1 },
    ],
  );
  expect(problems(later)[0]).toContain("out of the picture");
  expect(problems(canvas([box], [{ on: "box", do: "move", place: { h: 0 } }]))[0]).toContain(
    "no size",
  );
  expect(
    problems(canvas([code], [{ on: "code", do: "move", place: { color: "bad" } }]))[0],
  ).toContain("has none");
});

it("a rect takes round or pill corners, still drawn in stroke by stroke, dashed and filled inside", async () => {
  const pathsOf = (html: string) => [...html.matchAll(/<path class="s-pen"[^>]* d="([^"]+)"/g)];
  const square = await draw(canvas([box], [{ on: "box", do: "enter" }]));
  const round = await draw(canvas([{ ...box, corner: "round" }], [{ on: "box", do: "enter" }]));
  const pill = await draw(canvas([{ ...box, corner: "pill" }], [{ on: "box", do: "enter" }]));
  // Each pass goes around in one stroke of curves, and the pen still draws it in.
  expect(pathsOf(round)).toHaveLength(2);
  expect(pathsOf(pill)).toHaveLength(2);
  expect(round).not.toBe(square);
  expect(round).toMatch(
    /tl\.fromTo\("#s-box path:not\(\.s-solid\)", \{ strokeDashoffset: 1\.01 \}/,
  );
  // A pill is round to its middle: no point of its outline sits in the corner of its box.
  const [[, d]] = pathsOf(pill) as unknown as [[string, string]];
  const corner = d
    .match(/-?[\d.]+ -?[\d.]+/g)!
    .map((pair) => pair.split(" ").map(Number))
    .filter(([x, y]) => x! < 6 && y! < 6);
  expect(corner).toEqual([]);
  const dashed = await draw(canvas([{ ...box, corner: "pill", dash: true }]));
  expect(pathsOf(dashed).length).toBeGreaterThan(20);
  // The fill lines of a round shape stay inside it, so they are shorter than a square's.
  const fillOf = async (item: CanvasItem) =>
    (await draw(canvas([item]))).match(/<path class="s-fill"[^>]* d="([^"]+)"/)![1]!;
  const spread = (d: string) => {
    const xs = d.match(/M(-?[\d.]+)/g)!.map((each) => Number(each.slice(1)));
    return Math.min(...xs);
  };
  expect(spread(await fillOf({ ...box, fill: true, corner: "pill" }))).toBeGreaterThan(
    spread(await fillOf({ ...box, fill: true })),
  );
});

it("a solid fill is a flat shape, and a pen can be filled that way", async () => {
  const html = await draw(canvas([{ ...box, fill: "solid" }]));
  expect(html).toContain('class="s-solid"');
  expect(html).not.toContain('class="s-fill"');
  // The fill is the light ink, so the words inside go dark.
  expect(html).toContain(`color: ${theme.ground}`);
  const pointer: CanvasItem = {
    id: "cursor",
    is: "pen",
    x: 0.4,
    y: 0.4,
    w: 0.08,
    h: 0.12,
    points: [0.1, 0.05, 0.1, 0.75, 0.35, 0.55, 0.55, 0.95, 0.7, 0.8, 0.45, 0.48, 0.85, 0.4],
    fill: "solid",
  };
  const pen = await draw(canvas([pointer]));
  const d = pen.match(/<path class="s-solid"[^>]* d="([^"]+)"/)![1]!;
  expect(d.endsWith("Z")).toBe(true);
});

it("an ellipse asked to be filled is filled with pen lines inside its outline", async () => {
  const ring: CanvasItem = { id: "ring", is: "ellipse", x: 0.2, y: 0.2, w: 0.3, h: 0.3 };
  expect(await draw(canvas([ring]))).not.toContain('class="s-fill"');
  const html = await draw(canvas([{ ...ring, fill: true }]));
  const d = html.match(/<path class="s-fill"[^>]* d="([^"]+)"/)![1]!;
  const [w, h] = [(0.3 * 1920) / 2, (0.3 * 1080) / 2];
  // Every fill line starts and ends inside the ellipse its box holds.
  for (const [x, y] of d
    .match(/[MC](?:-?[\d.]+ -?[\d.]+ ){0,2}-?[\d.]+ -?[\d.]+/g)!
    .flatMap((part) => [part.slice(1).split(" ").map(Number).slice(-2)])) {
    expect(((x! - w / 2) / (w / 2)) ** 2 + ((y! - h / 2) / (h / 2)) ** 2).toBeLessThan(1.08);
  }
});

it("the pen is clean, usual or wild, from one table", async () => {
  const lineOf = async (item: CanvasItem) =>
    (await draw(canvas([item]))).match(/<path class="s-pen"[^>]* d="([^"]+)"/)![1]!;
  const flat: CanvasItem = { id: "flat", is: "line", x: 0.1, y: 0.5, w: 0.5, h: 0 };
  // A clean line is straight: every point lies on the line between its two ends.
  const pointsOf = (d: string) =>
    d.match(/-?[\d.]+ -?[\d.]+/g)!.map((pair) => pair.split(" ").map(Number) as [number, number]);
  const spread = (d: string) => {
    const points = pointsOf(d);
    const [[x0, y0], [x1, y1]] = [points[0]!, points.at(-1)!];
    const length = Math.hypot(x1 - x0, y1 - y0);
    return Math.max(
      ...points.map(([x, y]) => Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / length),
    );
  };
  expect(spread(await lineOf({ ...flat, rough: "clean" }))).toBeLessThan(0.2);
  expect(spread(await lineOf({ ...flat, rough: "wild" }))).toBeGreaterThan(
    spread(await lineOf(flat)),
  );
  // A clean shape goes around once.
  const html = await draw(canvas([{ ...box, rough: "clean" }]));
  expect(html.match(/<path class="s-pen"/g)).toHaveLength(4);
});

it("a text and the words in a shape take a font, a text its weight and its alignment", async () => {
  const note: CanvasItem = { id: "n", is: "text", x: 0.1, y: 0.7, w: 0.2, h: 0.08, text: "Hi" };
  const html = await draw(
    canvas([
      { ...box, font: "serif" },
      { ...note, font: "mono", weight: "bold", align: "right" },
    ]),
  );
  expect(html).toMatch(/class="s-label"[^>]+font-family: 'EB Garamond'/);
  expect(html).toMatch(
    /s-words[^>]+font-family: 'JetBrains Mono', monospace; font-weight: 700; text-align: right"/,
  );
  expect(await draw(canvas([note]))).not.toMatch(/class="s-words"[^>]+font-family/);
});

it("a shadow and a bob are a layer inside the entrance, and the bob is on the timeline", async () => {
  const html = await draw(
    canvas([{ ...box, shadow: true, float: true }], [{ on: "box", do: "enter", how: "fade" }]),
  );
  expect(html).toContain(
    '<div class="s-in" id="s-box"><div class="s-fx" id="s-box-f" style="filter: drop-shadow(',
  );
  // Up a quarter of a bob, then halves that turn around a set number of times: never forever.
  expect(html).toMatch(
    /tl\.fromTo\("#s-box-f", \{ y: 0 \}, \{ y: -7, duration: [\d.]+, ease: "sine\.out" \}, 0\);/,
  );
  const [, repeat] = html.match(
    /"#s-box-f", \{ y: -7 \}, \{ y: 7, [^}]*repeat: (\d+), yoyo: true/,
  )!;
  expect(Number(repeat)).toBeGreaterThanOrEqual(0);
  expect(html).not.toContain("repeat: -1");
  // It ends inside the scene.
  const [, quarter] = html.match(/y: -7, duration: ([\d.]+)/)!;
  const [, half] = html.match(/y: 7, duration: ([\d.]+)/)!;
  const length = Number(quarter) + Number(half) * (Number(repeat) + 1);
  expect(length).toBeLessThanOrEqual(planOf(canvas([box])).duration + 0.01);
  expect(await draw(canvas([box]))).not.toContain('class="s-fx"');
});

it("an image may be cut to a circle or a round rectangle, which it fills", async () => {
  const picture: CanvasItem = {
    id: "pic",
    is: "image",
    x: 0.1,
    y: 0.1,
    w: 0.3,
    h: 0.4,
    image: "shots/a.png",
  };
  expect(await draw(canvas([{ ...picture, mask: "circle" }]))).toContain(
    'class="s-mask" style="clip-path: circle(closest-side)"',
  );
  expect(await draw(canvas([{ ...picture, mask: "round" }]))).toMatch(
    /class="s-mask" style="border-radius: [\d.]+px"/,
  );
  expect(await draw(canvas([picture]))).not.toContain('class="s-mask"');
});

it("a colour may be a hex of its own, on an item and in a move", async () => {
  const html = await draw(
    canvas(
      [{ ...box, color: "#ff8800" }],
      [{ on: "box", do: "move", place: { color: "#00aaff" } }],
    ),
  );
  expect(html).toContain("color: #ff8800");
  expect(html).toMatch(/\{ color: "#ff8800" \}, \{ color: "#00aaff"/);
});

it("the rules keep the new looks to the items they work on, and a hex to six digits", () => {
  const note: CanvasItem = { id: "n", is: "text", x: 0.1, y: 0.7, w: 0.2, h: 0.08, text: "Hi" };
  const picture: CanvasItem = {
    id: "pic",
    is: "image",
    x: 0.5,
    y: 0.1,
    w: 0.3,
    h: 0.4,
    image: "shots/a.png",
  };
  expect(
    problems(
      canvas([
        { ...box, corner: "pill", rough: "wild", font: "sans", shadow: true, color: "#A0b1C2" },
        { ...note, font: "serif", weight: "bold", align: "center", float: true },
        { ...arrow, rough: "clean" },
        { ...picture, mask: "circle", shadow: true },
      ]),
    ),
  ).toEqual([]);
  const first = (item: CanvasItem) => problems(canvas([item]))[0] ?? "";
  expect(first({ ...arrow, corner: "round" })).toContain('"corner" does nothing');
  expect(first({ ...note, fill: "solid" })).toContain('"fill" does nothing');
  expect(first({ ...arrow, fill: true })).toContain('"fill" does nothing');
  const pen: CanvasItem = {
    id: "pen",
    is: "pen",
    x: 0.1,
    y: 0.1,
    w: 0.2,
    h: 0.2,
    points: [0, 0, 1, 1],
  };
  expect(first({ ...pen, fill: true })).toContain('is "solid"');
  expect(problems(canvas([{ ...pen, fill: "solid" }]))).toEqual([]);
  expect(first({ ...note, rough: "wild" })).toContain('"rough" does nothing');
  const { text: _words, ...empty } = box;
  expect(first({ ...empty, font: "mono" })).toContain('"font" is the font');
  expect(first({ ...box, weight: "bold" })).toContain('"weight" belongs to a text');
  expect(first({ ...box, align: "left" })).toContain('"align" belongs to a text');
  expect(first({ ...box, mask: "circle" })).toContain('"mask" cuts a picture');
  expect(first({ ...box, color: "#fff" })).toContain("six hex digits");
  expect(first({ ...box, color: "#gg0000" })).toContain("is not a colour");
  expect(
    problems(canvas([box], [{ on: "box", do: "move", place: { color: "#12345" } }]))[0],
  ).toContain("six hex digits");
});

it("a wipe and a typing clip an item with a margin, so its shadow, its bob and its line stay whole", async () => {
  const card: CanvasItem = { ...box, shadow: true, float: true };
  const words: CanvasItem = {
    id: "word",
    is: "text",
    x: 0.1,
    y: 0.7,
    w: 0.3,
    h: 0.1,
    text: "typed",
  };
  const html = await draw({
    type: "canvas",
    items: [card, words],
    steps: [
      {
        say: "First this.",
        moves: [
          { on: "box", do: "enter", how: "wipe" },
          { on: "word", do: "enter", how: "type" },
        ],
      },
      {
        say: "Then that happens here.",
        moves: [
          { on: "box", do: "leave", how: "wipe" },
          { on: "word", do: "leave", how: "type" },
        ],
      },
    ],
  });
  // The clip reaches 64 pixels past the box once the item is whole, and a typing shows whole letters.
  expect(html).toContain("clip-path: inset(-64px max(");
  expect(html).toContain('<div class="s-in s-clip" style="--clip-n: 5" id="s-word">');
  expect(html).toContain('tl.fromTo("#s-box", { "--clip-to": 0 }, { "--clip-to": 1,');
  expect(html).toContain('tl.fromTo("#s-word", { "--clip-type": 0 }, { "--clip-type": 1,');
  // The way out leaves the edge as the way in left it until it starts.
  expect(html).toMatch(
    /tl\.fromTo\("#s-box", \{ "--clip-from": 0 \}, \{ "--clip-from": 1, .*immediateRender: false \}/,
  );
  expect(html).toMatch(
    /tl\.fromTo\("#s-word", \{ "--clip-type": 1 \}, \{ "--clip-type": 0, .*immediateRender: false \}/,
  );
  expect(html).not.toContain("clipPath");
  // An item that is not wiped or typed keeps no clip.
  expect(await draw(canvas([card], [{ on: "box", do: "enter", how: "fade" }]))).not.toContain(
    'class="s-in s-clip"',
  );
});
