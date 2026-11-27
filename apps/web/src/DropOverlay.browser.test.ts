import { describe, expect, it } from "vite-plus/test";
import { page } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { DropOverlay, DropOverlayEvents } from "./DropOverlay.ts";

const carrying = (file: File) => {
  const data = new DataTransfer();
  data.items.add(file);
  return data;
};
const png = new File(["png"], "release.png", { type: "image/png" });
const text = new File(["hello"], "notes.txt", { type: "text/plain" });

const enter = (data: DataTransfer) =>
  document.body.dispatchEvent(new DragEvent("dragenter", { bubbles: true, dataTransfer: data }));
// The window listener attaches once the first render is done, so the drag starts once it hears.
const dragOver = (
  screen: { readonly model: () => { readonly depth: number } | undefined },
  data: DataTransfer,
) =>
  expect
    .poll(() => {
      if (screen.model()?.depth === 0) enter(data);
      return screen.model()?.depth;
    })
    .toBe(1);
const dropOn = (data: DataTransfer) =>
  document
    .querySelector('[data-c="DropOverlay"]')!
    .dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data }));

describe("DropOverlay in Chromium", () => {
  it("says where a dragged picture goes, and hands it over on the drop", async () => {
    await using screen = await render(DropOverlay, { props: { sceneType: "shot", scene: 3 } });

    await dragOver(screen, carrying(png));
    await expect.element(page.getByText("Drop to use it in scene 3")).toBeVisible();

    dropOn(carrying(png));
    await expect.element(page.getByText("Drop to use it in scene 3")).not.toBeInTheDocument();
    expect(screen.emitted).toEqual([DropOverlayEvents.Chose({ file: png })]);
  });

  it("refuses a file the scene cannot show", async () => {
    await using screen = await render(DropOverlay, { props: { sceneType: "shot", scene: 3 } });

    await dragOver(screen, carrying(text));
    await expect.element(page.getByRole("status")).toBeVisible();
    dropOn(carrying(text));

    await expect.element(page.getByRole("status")).not.toBeInTheDocument();
    expect(screen.emitted).toEqual([
      DropOverlayEvents.Rejected({ reason: "A screenshot scene takes a PNG, JPG or WebP picture" }),
    ]);
  });

  it("asks for a screenshot or clip scene, and does nothing on the drop", async () => {
    await using screen = await render(DropOverlay, { props: { sceneType: "code", scene: 2 } });

    await dragOver(screen, carrying(png));
    await expect
      .element(page.getByText("Scene 2 is a code scene: select a screenshot or a clip scene first"))
      .toBeVisible();
    dropOn(carrying(png));

    await expect.element(page.getByRole("status")).not.toBeInTheDocument();
    expect(screen.emitted).toEqual([]);
  });

  it("stops listening to the window when it goes", async () => {
    await using screen = await render(DropOverlay, { props: { sceneType: "shot", scene: 1 } });
    await dragOver(screen, carrying(png));
    await screen.unmount();
    enter(carrying(png));
    enter(carrying(png));
    expect(screen.model()?.depth).toBe(1);
    expect(screen.emitted).toEqual([]);
  });
});
