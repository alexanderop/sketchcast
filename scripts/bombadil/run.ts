import { explore } from "./explore.ts";
// Bombadil chooses commands. Playwright executes them against the scenario's real editor.
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "playwright/test";
import { sketchcast } from "../scenarios/sketchcast.ts";

const initial = ["Opening", "Ending"];
const video = {
  title: "History pilot",
  parts: initial.map((name) => ({
    name,
    scenes: [{ type: "statement", text: name, say: name }],
  })),
};
let library = "";
await using app = await sketchcast({ pilot: video }, false, (path) => {
  library = path;
});
await app.open("pilot");
await app.page.getByRole("button", { name: "Skip", exact: true }).click();
const twoTabs = process.env.BOMBADIL_TWO_TABS === "1";
const second = twoTabs
  ? (
      await Promise.all([
        app.page.waitForEvent("popup"),
        app.page.evaluate(() => {
          window.open(location.href, "_blank");
        }),
      ])
    )[0]
  : app.page;
if (twoTabs) {
  await second.getByRole("textbox", { name: "Name of part 2" }).waitFor();
}
let active = app.page;
const field = (index: number) => active.getByRole("textbox", { name: `Name of part ${index + 1}` });
let expected = initial;
const history: string[][] = [];
const branch = process.argv[2] === "redo";
const future: string[][] = [];
const prefix = branch
  ? ["rename A", "rename B", "undo", "redo", "undo", "rename B", "undo", "reload"]
  : ["rename A", "rename B", "undo", "reload"];
await explore(
  prefix,
  () => [
    "rename A",
    "rename B",
    "reload",
    ...(history.length ? ["undo"] : []),
    ...(branch && future.length ? ["redo"] : []),
  ],
  async (action, turn) => {
    if (action === "reload") {
      await active.reload();
    } else if (action === "redo") {
      await active.getByRole("button", { name: "Redo", exact: true }).click();
      history.push(expected);
      expected = future.pop()!;
    } else if (action === "undo") {
      if (process.env.BOMBADIL_FAULT === "1" && turn === 3) {
        // Simulate undo restoring an older snapshot. Only this disposable library is affected.
        const dir = join(library, "pilot", ".history");
        const latest = readdirSync(dir)
          .filter((name) => name.endsWith(".json"))
          .sort()
          .at(-1);
        if (!latest) throw new Error("Missing undo fixture");
        writeFileSync(join(dir, latest), JSON.stringify(video));
      }
      await active.getByRole("button", { name: "Undo", exact: true }).click();
      future.push(expected);
      expected = history.pop()!;
    } else {
      const index = action === "rename A" ? 0 : 1;
      future.length = 0;
      active = index === 0 ? app.page : second;
      history.push(expected);
      if (history.length > 50) history.shift();
      expected = expected.with(index, `Part ${index + 1} edit ${turn}`);
      await field(index).fill(expected[index]!);
      await field(1 - index).focus();
    }
    await expect.poll(() => app.script("pilot").parts.map((part) => part.name)).toEqual(expected);
    for (const [index, name] of expected.entries()) await expect(field(index)).toHaveValue(name);
    if (branch) {
      const redo = active.getByRole("button", { name: "Redo", exact: true });
      if (future.length) await expect(redo).toBeEnabled();
      else await expect(redo).toBeDisabled();
    }
  },
);
