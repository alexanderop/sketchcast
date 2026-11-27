import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { Tour, TourEvents, type TourStep } from "./Tour.ts";

const steps: ReadonlyArray<TourStep> = [
  { id: "one", target: "one", title: "First", body: "The first.", side: "bottom", align: "center" },
  { id: "two", target: "two", title: "Second", body: "The second.", side: "top", align: "center" },
];

// Two fake targets, where the editor's panels would be, with room above and below for the card.
function targets() {
  const box = document.createElement("div");
  box.style.cssText = "display:flex;justify-content:space-between;padding:240px 40px";
  for (const name of ["one", "two"]) {
    const target = document.createElement("button");
    target.dataset.tour = name;
    target.textContent = name;
    box.append(target);
  }
  document.body.append(box);
  return { box, [Symbol.dispose]: () => box.remove() };
}

const ringed = () => document.querySelector<HTMLElement>("[data-tour-on]")?.dataset.tour;
const target = (name: string) =>
  document.querySelector<HTMLElement>(`[data-tour="${name}"]`)!.getBoundingClientRect();
const card = () => page.getByRole("dialog").element().getBoundingClientRect();

describe("Tour", () => {
  it("points at each target in turn, and Done asks to close it as seen", async () => {
    using _targets = targets();
    await using screen = await render(Tour, { props: { steps, open: true } });

    await expect.element(page.getByRole("dialog", { name: "Tour: First" })).toBeVisible();
    await expect.element(page.getByText("1 of 2")).toBeVisible();
    await expect.element(page.getByRole("button", { name: "one" })).toHaveAttribute("data-tour-on");
    expect(ringed()).toBe("one");
    // Below its target, as the step asks.
    await expect.poll(() => card().top).toBeGreaterThan(target("one").bottom);

    await page.getByRole("button", { name: "Next" }).click();
    await expect.element(page.getByRole("dialog", { name: "Tour: Second" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "two" })).toHaveAttribute("data-tour-on");
    expect(ringed()).toBe("two");
    await expect.poll(() => card().bottom).toBeLessThan(target("two").top);

    await page.getByRole("button", { name: "Done" }).click();
    expect(screen.emitted).toEqual([TourEvents.RequestedClose({ finished: true })]);

    await screen.rerender({ steps, open: false });
    expect(ringed()).toBeUndefined();
  });

  it("moves by arrow keys, and Escape skips it", async () => {
    using _targets = targets();
    await using screen = await render(Tour, { props: { steps, open: true } });

    await expect.element(page.getByRole("button", { name: "Next" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("dialog", { name: "Tour: Second" })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Done" })).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect.element(page.getByRole("dialog", { name: "Tour: First" })).toBeVisible();

    await userEvent.keyboard("{Escape}");
    expect(screen.emitted).toEqual([TourEvents.RequestedClose({ finished: false })]);
  });

  it("leaves Enter to a button of the card", async () => {
    using _targets = targets();
    await using screen = await render(Tour, { props: { steps, open: true } });

    await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("dialog", { name: "Tour: Second" })).toBeVisible();
    await page.getByRole("button", { name: "Back" }).element().focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("dialog", { name: "Tour: First" })).toBeVisible();
    expect(screen.emitted).toEqual([]);
  });

  it("gives the focus back when it closes, and starts over when it opens again", async () => {
    using _targets = targets();
    const before = document.querySelector<HTMLElement>('[data-tour="two"]')!;
    before.focus();
    await using screen = await render(Tour, { props: { steps, open: true } });

    await expect.element(page.getByRole("button", { name: "Next" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(page.getByRole("dialog", { name: "Tour: Second" })).toBeVisible();

    await screen.rerender({ steps, open: false });
    expect(document.activeElement).toBe(before);
    // Closed, it goes back to the first step for next time.
    await expect.poll(() => screen.model()?.index).toBe(0);

    await screen.rerender({ steps, open: true });
    await expect.element(page.getByRole("dialog", { name: "Tour: First" })).toBeVisible();
  });
});
