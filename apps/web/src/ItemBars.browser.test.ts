import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { stage } from "./ItemBars.cases.ts";
import { ItemBars, ItemBarsEvents } from "./ItemBars.ts";
import { timing } from "./Layers.cases.ts";

// 40 pixels a second: the scene starts 400 px in, its third sentence at 720 px.
const PX = 40;

const box = () => {
  const container = document.createElement("div");
  container.style.cssText = "display: grid; width: 1000px; height: 80px;";
  return container;
};

describe("ItemBars in Chromium", () => {
  it("dragging the start of a bar into the next sentence moves its way in there", async () => {
    await using screen = await render(ItemBars, {
      props: { scene: stage, index: 2, timing, scale: PX },
      container: box(),
    });
    const grip = screen.container.querySelector<HTMLElement>('[data-bar="word"] .grip.in')!;
    const rows = screen.container.querySelector<HTMLElement>(".rows")!;

    // From 14.5 s to 18.6 s, in the row of the word.
    await userEvent.dragAndDrop(page.elementLocator(grip), page.elementLocator(rows), {
      targetPosition: { x: 18.6 * PX, y: 25 },
    });

    const [event] = screen.emitted;
    expect(event?._tag).toBe("RequestedChange");
    const data = event?._tag === "RequestedChange" ? event.data : undefined;
    expect(data?.steps?.[2]?.["moves"]).toContainEqual({ on: "word", do: "enter", after: 0.6 });
    expect(data?.steps?.[1]?.["moves"]).toEqual([
      { on: "box", do: "move", place: { x: 0.3 }, after: 1 },
    ]);
    expect(screen.container.querySelector(".readout")?.hasAttribute("hidden")).toBe(true);
  });

  it("brings the selected bar into view and says how many are below the edge", async () => {
    const short = document.createElement("div");
    short.style.cssText = "display: grid; width: 1000px; height: 22px;";
    await using screen = await render(ItemBars, {
      props: { scene: stage, index: 2, timing, scale: PX },
      container: short,
    });
    const root = screen.container.querySelector<HTMLElement>('[data-c="ItemBars"]')!;
    expect(root.scrollTop).toBe(0);
    expect(root.dataset["more"]).toBe("2 more ▾");
    // The tag stands over the row, where it can be seen.
    expect(getComputedStyle(root, "::after").content).toBe('"2 more ▾"');

    await screen.rerender({ scene: stage, index: 2, timing, scale: PX, picked: "item:dot" });
    const dot = screen.container.querySelector<HTMLElement>('[data-bar="dot"]')!;
    const [top, bottom] = [root.getBoundingClientRect(), dot.getBoundingClientRect()];
    expect(bottom.bottom).toBeLessThanOrEqual(top.bottom + 0.5);
    expect(bottom.top).toBeGreaterThanOrEqual(top.top - 0.5);
    expect(root.dataset["more"]).toBeUndefined();
  });

  it("a click on a bar selects its thing", async () => {
    await using screen = await render(ItemBars, {
      props: { scene: stage, index: 2, timing, scale: PX },
      container: box(),
    });

    await screen.getByRole("button", { name: "dot: on from sentence 3 to the end" }).click();

    expect(screen.emitted).toEqual([ItemBarsEvents.Picked({ place: "item:dot" })]);
  });
});
