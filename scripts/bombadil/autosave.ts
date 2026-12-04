import { expect } from "playwright/test";
import { sketchcast } from "../scenarios/sketchcast.ts";
import { explore } from "./explore.ts";

const expected = ["First claim", "Second claim"];
await using app = await sketchcast({
  pilot: {
    title: "Autosave",
    parts: [
      { name: "Claims", scenes: expected.map((text) => ({ type: "statement", text, say: text })) },
    ],
  },
});
await app.open("pilot");
const page = app.page;
await page.getByRole("button", { name: "Skip", exact: true }).click();
const claim = page.getByRole("textbox", { name: /^Claim/ });
const select = (index: number) =>
  page.getByRole("navigation", { name: "Script" }).locator(`[data-scene="${index}"] .head`).click();
const routes = { "A then B": [0, 1], "B then A": [1, 0], "A B A": [0, 1, 0], "B A B": [1, 0, 1] };
await explore(
  Object.keys(routes),
  () => Object.keys(routes),
  async (action, turn) => {
    let edit = 0;
    for (const index of routes[action as keyof typeof routes]) {
      await select(index);
      const text = `Claim ${index + 1} revision ${turn}.${++edit}`;
      await claim.fill(text);
      expected[index] = text;
    }
    await expect
      .poll(() =>
        app.script("pilot").parts[0]?.scenes.map((scene) => (scene as { text: string }).text),
      )
      .toEqual(expected);
    await page.reload();
    for (const [index, text] of expected.entries()) {
      await select(index);
      await expect(claim).toHaveValue(text);
    }
  },
);
