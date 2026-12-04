import { expect } from "playwright/test";
import { sketchcast } from "../scenarios/sketchcast.ts";
import { explore } from "./explore.ts";

const items = ["A", "B"].map((id, i) => ({
  id,
  is: "rect",
  x: 0.12 + 0.5 * i,
  y: 0.25,
  w: 0.16,
  h: 0.18,
}));
await using app = await sketchcast({
  pilot: {
    title: "Canvas",
    parts: [{ name: "Board", scenes: [{ type: "canvas", items, steps: [{ say: "Two boxes." }] }] }],
  },
});
await app.open("pilot");
const page = app.page;
await page.getByRole("button", { name: "Skip", exact: true }).click();
const snapshot = () =>
  page.evaluate(() => {
    const frame = [...document.querySelectorAll("iframe")].find(
      (el) => getComputedStyle(el).visibility === "visible",
    );
    const doc = frame?.contentDocument;
    const board = doc?.querySelector("[data-board]");
    if (!frame || !doc || !board) return null;
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect(),
        outer = frame.getBoundingClientRect();
      return { x: outer.x + r.x, y: outer.y + r.y, w: r.width, h: r.height };
    };
    const elements = ["A", "B"].map((id) => doc.querySelector(`[data-place="item:${id}"]`));
    if (!elements.every((el) => el !== null)) return null;
    const sel = doc.querySelector("#sel");
    return {
      frame: frame.title,
      board: rect(board),
      boxes: elements.map(rect),
      selection: sel && sel.querySelectorAll("i").length === 5 ? rect(sel) : null,
    };
  });
const stored = () => {
  const scene = app.script("pilot").parts[0]?.scenes[0];
  if (!scene || !("items" in scene) || !Array.isArray(scene.items))
    throw new Error("Missing saved canvas items");
  return scene.items as typeof items;
};
const actions = ["drag A", "resize B", "drag B", "resize A"];
await explore(
  actions,
  () => actions,
  async (action) => {
    await expect.poll(snapshot).not.toBeNull();
    const before = (await snapshot())!;
    const index = action.endsWith("A") ? 0 : 1;
    const box = before.boxes[index]!;
    const resize = action.startsWith("resize");
    const prior = stored();
    const original = prior[index]!;
    const direction = resize ? (original.w > 0.18 ? -1 : 1) : original.y > 0.32 ? -1 : 1;
    const dx = 16 * direction,
      dy = 12 * direction;
    await page.mouse.click(box.x + box.w / 2, box.y + box.h / 2);
    const x = box.x + box.w * (resize ? 1 : 0.5);
    const y = box.y + box.h * (resize ? 1 : 0.5);
    await page.keyboard.down("Alt");
    try {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 6 });
      await page.mouse.up();
    } finally {
      await page.keyboard.up("Alt");
    }
    const desired = { ...box };
    desired[resize ? "w" : "x"] += dx;
    desired[resize ? "h" : "y"] += dy;
    const near = (n: number) => expect.closeTo(n, -0.6);
    await expect
      .poll(async () => {
        const after = await snapshot();
        return after !== null && after.frame !== before.frame;
      })
      .toBe(true);
    await expect(async () => {
      const after = (await snapshot())!;
      const saved = stored();
      expect(saved[1 - index]).toEqual(prior[1 - index]);
      for (const key of ["x", "y", "w", "h"] as const) {
        expect(after.boxes[index]![key]).toEqual(near(desired[key]));
        expect(after.selection?.[key]).toEqual(near(desired[key]));
        for (const [i, b] of after.boxes.entries()) {
          const origin = key === "x" || key === "y" ? after.board[key] : 0;
          const scale = key === "x" || key === "w" ? after.board.w : after.board.h;
          expect(b[key]).toEqual(near(origin + saved[i]![key] * scale));
        }
      }
    }).toPass({ timeout: 5000 });
  },
);
