import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { RightMenuDemo } from "./RightMenu.cases.ts";

const sceneOf = (container: HTMLElement, scene: number) =>
  page.elementLocator(container.querySelector(`[data-scene="${scene}"]`)!);

describe("RightMenu in Chromium", () => {
  it("opens the target's menu at the pointer, in the top layer", async () => {
    await using screen = await render(RightMenuDemo, { props: {} });

    await userEvent.click(sceneOf(screen.container, 1), { button: "right" });

    await expect.element(page.getByRole("menu").getByText("2 · Code")).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: /^Delete/ })).toBeVisible();
    expect(screen.model()?.target).toBe("scene-1");
    expect(document.querySelector(".ui-right-menu")?.matches(":popover-open")).toBe(true);
    await userEvent.keyboard("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("reports the item picked, and closes", async () => {
    await using screen = await render(RightMenuDemo, { props: {} });

    await userEvent.click(sceneOf(screen.container, 0), { button: "right" });
    await page.getByRole("menuitem", { name: /^Duplicate/ }).click();

    expect(screen.model()?.chose).toEqual([{ _tag: "CopyScene", scene: 0 }]);
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("picks from a submenu", async () => {
    await using screen = await render(RightMenuDemo, { props: {} });

    await userEvent.click(sceneOf(screen.container, 0), { button: "right" });
    await userEvent.hover(page.getByRole("menuitem", { name: "Add a scene after" }));
    await page.getByRole("menuitem", { name: "Keyword" }).click();

    expect(screen.model()?.chose).toEqual([{ _tag: "AddScene", part: 0, at: 1, kind: 10 }]);
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("Shift+F10 opens it on the focused target, and Escape gives the focus back", async () => {
    await using screen = await render(RightMenuDemo, { props: {} });
    const card = screen.container.querySelector<HTMLElement>('[data-scene="1"]')!;
    card.focus();

    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(page.getByRole("menu").getByText("2 · Code")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(card);
  });

  it("keeps the browser's own menu in a field", async () => {
    await using screen = await render(RightMenuDemo, { props: {} });

    await userEvent.click(screen.getByRole("textbox", { name: "Name of part 1" }), {
      button: "right",
    });

    expect(screen.model()?.open).toBe(false);
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("opens the part's menu from a button inside the part", async () => {
    await using screen = await render(RightMenuDemo, { props: {} });

    await userEvent.click(screen.getByRole("button", { name: "Listen" }), { button: "right" });

    await expect.element(page.getByRole("menu").getByText("1 · Intro")).toBeVisible();
    expect(screen.model()?.target).toBe("part-0");
    await userEvent.keyboard("{Escape}");
  });
});
