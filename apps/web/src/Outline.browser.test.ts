import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { videoOf } from "../test/fixtures";
import { render } from "../test/render.ts";
import { draftOf } from "./domain/Draft.ts";
import { partViews } from "./Editor.logic.ts";
import { OutlineEvents, type OutlineProps } from "./Outline.def.ts";
import { Outline } from "./Outline.ts";

const outlineOf = (count: number, selected = 0): OutlineProps => {
  const { state } = videoOf(count);
  return {
    state,
    parts: partViews(draftOf(state.video).parts, state.lines),
    selected,
    busy: false,
    agentWorking: false,
    playingPart: -1,
    notes: [],
  };
};

const cardOf = (container: HTMLElement, scene: number) =>
  page.elementLocator(container.querySelector(`[data-scene="${scene}"]`)!);

describe("Outline", () => {
  it("a right-click on a scene selects it and opens its menu", async () => {
    await using screen = await render(Outline, { props: outlineOf(3) });

    await userEvent.click(cardOf(screen.container, 1), { button: "right" });

    expect(screen.emitted).toContainEqual(OutlineEvents.RequestedSelect({ scene: 1 }));
    await expect.element(page.getByRole("menu")).toBeVisible();
    await expect.element(page.getByRole("menu").getByText("2 · Statement")).toBeVisible();
    await expect.element(page.getByRole("menuitem", { name: "Find a source" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });

  it("Duplicate in the menu does what the copy button does", async () => {
    await using screen = await render(Outline, { props: outlineOf(3) });

    await screen.getByRole("button", { name: "Copy scene" }).click();
    expect(screen.emitted).toEqual([OutlineEvents.RequestedCopyScene({ scene: 0 })]);

    await userEvent.click(cardOf(screen.container, 0), { button: "right" });
    await page.getByRole("menuitem", { name: /^Duplicate/ }).click();

    expect(screen.emitted).toEqual([
      OutlineEvents.RequestedCopyScene({ scene: 0 }),
      OutlineEvents.RequestedCopyScene({ scene: 0 }),
    ]);
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("Shift+F10 opens the menu on the focused scene, and Escape gives the focus back", async () => {
    await using screen = await render(Outline, { props: outlineOf(2) });
    const card = screen.container.querySelector<HTMLElement>('[data-scene="1"]')!;
    card.focus();

    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(page.getByRole("menu").getByText("2 · Statement")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(card);
  });

  it("a right-click in a part's name keeps the browser's own menu", async () => {
    await using screen = await render(Outline, { props: outlineOf(2) });

    await userEvent.click(screen.getByRole("textbox", { name: "Name of part 1" }), {
      button: "right",
    });

    expect(screen.model()?.menu).toBeNull();
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("Rename in a part's menu puts the focus into its name, selected, and asks to rename", async () => {
    await using screen = await render(Outline, { props: outlineOf(2) });
    const name = screen.container.querySelector<HTMLInputElement>("input.name")!;

    await userEvent.click(screen.getByRole("button", { name: "Listen" }), { button: "right" });
    await page.getByRole("menuitem", { name: "Rename" }).click();

    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expect.poll(() => document.activeElement).toBe(name);
    expect([name.selectionStart, name.selectionEnd]).toEqual([0, "Part".length]);
    await userEvent.keyboard("Intro{Enter}");
    expect(screen.emitted).toContainEqual(
      OutlineEvents.RequestedRenamePart({ part: 0, name: "Intro" }),
    );
  });

  it("brings a scene selected from elsewhere into view", async () => {
    const container = document.createElement("div");
    container.style.cssText = "height: 200px; overflow: auto; width: 360px";
    await using screen = await render(Outline, { props: outlineOf(12), container });
    expect(container.scrollTop).toBe(0);

    await screen.rerender(outlineOf(12, 11));

    const card = container.querySelector('[data-scene="11"]')!.getBoundingClientRect();
    const box = container.getBoundingClientRect();
    expect(container.scrollTop).toBeGreaterThan(0);
    expect(card.bottom).toBeLessThanOrEqual(box.bottom + 1);
  });
});
