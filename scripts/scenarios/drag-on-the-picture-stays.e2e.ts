import { expect, it } from "vite-plus/test";

import { sketchcast, type Script } from "./sketchcast.ts";

const video: Script = {
  title: "Scenario",
  parts: [
    {
      name: "The board",
      scenes: [
        {
          type: "canvas",
          items: [{ id: "box", is: "rect", x: 0.2, y: 0.3, w: 0.2, h: 0.2 }],
          steps: [{ say: "A box on a board." }],
        },
      ],
    },
  ],
};

it("a dragged item stays where it was dropped, and stays picked on the rebuilt picture", async () => {
  await using app = await sketchcast({ scenario: video });
  await app.open("scenario");
  // The tour opens on the first visit and would sit on the picture.
  await app.page.getByRole("button", { name: "Skip" }).click();
  // The box on the frame that is shown, in pixels of the page, and the handles of its frame.
  const box = () =>
    app.page.evaluate(() => {
      const frame = [...document.querySelectorAll("iframe")].find(
        (each) => getComputedStyle(each).visibility === "visible",
      );
      const item = frame?.contentDocument?.querySelector('[data-place="item:box"]');
      if (!frame || !item) return null;
      const outer = frame.getBoundingClientRect();
      const inner = item.getBoundingClientRect();
      return {
        frame: frame.title,
        left: Math.round(outer.left + inner.left),
        top: Math.round(outer.top + inner.top),
        width: Math.round(inner.width),
        height: Math.round(inner.height),
        handles: frame.contentDocument!.querySelectorAll("#sel i").length,
      };
    });
  const drag = async (from: [number, number], by: [number, number]) => {
    await app.page.mouse.move(...from);
    await app.page.mouse.down();
    await app.page.mouse.move(from[0] + by[0], from[1] + by[1], { steps: 6 });
    await app.page.mouse.up();
  };
  const near = (value: number) => expect.closeTo(value, -0.6);
  const item = () =>
    app.script("scenario").parts[0]?.scenes[0] as { items: Array<{ x: number; w: number }> };

  await expect.poll(box).not.toBeNull();
  const start = (await box())!;

  // Moved: it is where it was let go at once, and still there once the new version shows. Alt
  // keeps it from snapping to the middle of the board, which this drag passes close to.
  await app.page.keyboard.down("Alt");
  await drag([start.left + start.width / 2, start.top + start.height / 2], [100, 50]);
  await app.page.keyboard.up("Alt");
  const dropped = { left: near(start.left + 100), top: near(start.top + 50) };
  expect(await box()).toMatchObject(dropped);
  await expect.poll(() => item().items[0]?.x).toBeGreaterThan(0.2);
  await expect.poll(async () => (await box())?.frame).not.toBe(start.frame);
  expect(await box()).toMatchObject({ ...dropped, handles: 5 });

  // Resized by a corner, without picking it again: the box itself grows while it is dragged.
  const moved = (await box())!;
  await drag([moved.left + moved.width, moved.top + moved.height], [60, 40]);
  const grown = { width: near(moved.width + 60), height: near(moved.height + 40) };
  expect(await box()).toMatchObject({ ...dropped, ...grown });
  await expect.poll(async () => (await box())?.frame).toBe(start.frame);
  expect(await box()).toMatchObject({ ...dropped, ...grown, handles: 5 });
  await app.screenshot("drag-on-the-picture-stays");
  await expect.poll(() => item().items[0]?.w).toBeGreaterThan(0.2);
  const original = item().items[0];
  const size = (await box())!;
  await app.page.keyboard.down("Alt");
  await app.page.keyboard.down("Shift");
  await drag([size.left + size.width / 2, size.top + size.height / 2], [-100, 0]);
  await app.page.keyboard.up("Shift");
  await app.page.keyboard.up("Alt");
  await expect.poll(() => item().items.length).toBe(2);
  expect(item().items[0]).toEqual(original);
  expect(item().items[1]!.x).toBeLessThan(original!.x);
});
