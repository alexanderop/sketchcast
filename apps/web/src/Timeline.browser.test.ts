import * as Layer from "effect/Layer";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { videoOf } from "../test/fixtures";
import { render } from "../test/render.ts";
import { draftOf } from "./domain/Draft.ts";
import { stage } from "./ItemBars.cases.ts";
import { ROW } from "./ItemBars.ts";
import type { PartView } from "./domain/Editor.ts";
import { TIMELINE } from "./Resizer.logic.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";
import { TimelineEvents, type TimelineProps } from "./Timeline.def.ts";
import { TimelineNoDeps } from "./Timeline.ts";
import { INTO } from "./Transitions.logic.ts";

// The timeline draws 22 pixels per second until the zoom is changed.
const PIXELS_PER_SECOND = 22;

const timelineOf = (count: number): TimelineProps => {
  const { state, program } = videoOf(count);
  return {
    state,
    program,
    scenes: draftOf(state.video).parts.flatMap((part) => part.scenes),
    peaks: [],
    time: 0,
    playing: false,
    initialZoom: PIXELS_PER_SECOND,
  };
};

const layer = WritePreference.layer.pipe(Layer.provide(Preferences.layerMemory()));

// A dock of a fixed size, as the editor gives it, so the scroller has a width to scroll in.
const dock = () => {
  const container = document.createElement("div");
  container.style.cssText = "display: grid; width: 900px; height: 220px;";
  return container;
};

describe("Timeline in Chromium", () => {
  it("a press in the ruler seeks to the second under the pointer", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });
    const ruler = screen.container.querySelector(".ruler");
    expect(ruler).not.toBeNull();

    await userEvent.click(page.elementLocator(ruler!), {
      position: { x: 5 * PIXELS_PER_SECOND, y: 4 },
    });

    expect(screen.emitted).toContainEqual(TimelineEvents.RequestedSeek({ seconds: 5 }));
  });

  it("a press past the end of the video seeks to its last second", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });
    const ruler = screen.container.querySelector(".ruler");

    await userEvent.click(page.elementLocator(ruler!), {
      position: { x: 14 * PIXELS_PER_SECOND, y: 4 },
    });

    expect(screen.emitted).toContainEqual(TimelineEvents.RequestedSeek({ seconds: 12 }));
  });

  it("Enter on a focused scene selects it", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });
    screen.container.querySelector<HTMLElement>('[data-scene="2"]')!.focus();

    await userEvent.keyboard("{Enter}");

    expect(screen.emitted).toEqual([TimelineEvents.RequestedSelectScene({ scene: 2 })]);
  });

  it("a click on a scene selects it and does not reorder", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });

    await screen.getByRole("button", { name: "Scene 2, statement" }).click();

    expect(screen.emitted).toEqual([TimelineEvents.RequestedSelectScene({ scene: 1 })]);
  });

  it("dragging a scene past the last one asks to move it to the end", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });

    await userEvent.dragAndDrop(
      screen.getByRole("button", { name: "Scene 1, statement" }),
      screen.getByRole("button", { name: "Scene 3, statement" }),
      { targetPosition: { x: 80, y: 10 } },
    );

    expect(screen.emitted).toEqual([TimelineEvents.RequestedReorder({ from: 0, before: 3 })]);
    expect(screen.container.querySelector(".drop")).toBeNull();
  });

  it("a part spans its scenes, and a click on it selects its first scene", async () => {
    const props = timelineOf(5);
    const partOf = (index: number, name: string, first: number, count: number): PartView => ({
      index,
      name,
      first,
      scenes: props.scenes.slice(first, first + count),
      lines: props.state.lines.slice(first, first + count),
      recorded: 0,
      seconds: count * 4,
    });
    // Two parts: scenes 1 and 2, then scenes 3 to 5.
    const parts = [partOf(0, "What we build", 0, 2), partOf(1, "Step by step", 2, 3)];
    await using screen = await render(TimelineNoDeps, {
      props: { ...props, parts },
      layer,
      container: dock(),
    });

    const box = (name: string) =>
      screen.getByRole("button", { name }).element().getBoundingClientRect();
    const part = box("Part 2, Step by step, 0 of 3 sentences recorded");
    const first = box("Scene 3, statement");
    const last = box("Scene 5, statement");
    expect(part.left).toBeCloseTo(first.left, 0);
    expect(part.right).toBeCloseTo(last.right, 0);

    await screen.getByRole("button", { name: /^Part 2,/ }).click();

    expect(screen.emitted).toEqual([TimelineEvents.RequestedSelectScene({ scene: 2 })]);
  });

  it("the view follows the playhead to a time out of sight, and stays for one in sight", async () => {
    const props = timelineOf(30);
    await using screen = await render(TimelineNoDeps, { props: props, layer, container: dock() });
    const scroller = screen.container.querySelector<HTMLElement>(".scroller")!;
    expect(scroller.scrollLeft).toBe(0);

    await screen.rerender({ ...props, time: 2 });
    expect(scroller.scrollLeft).toBe(0);

    await screen.rerender({ ...props, time: 100 });
    await expect.poll(() => scroller.scrollLeft).toBeGreaterThan(0);
    const playhead = screen.container.querySelector(".playhead")!.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    expect(playhead.left).toBeGreaterThan(view.left);
    expect(playhead.left).toBeLessThan(view.right);
  });

  it("fit zooms so the whole video shows in the scroller", async () => {
    const props = timelineOf(30);
    await using screen = await render(TimelineNoDeps, { props: props, layer, container: dock() });
    const scroller = screen.container.querySelector<HTMLElement>(".scroller")!;
    expect(scroller.scrollWidth).toBeGreaterThan(scroller.clientWidth);

    await screen.getByRole("button", { name: "fit" }).click();

    // A fit is stored as 0 and drawn at the largest zoom that fits, though never below 6 px a
    // second: two minutes in this narrow dock still scroll a little.
    const fitted = Math.max(6, Math.floor((scroller.clientWidth - 48) / 120));
    const lanes = screen.container.querySelector<HTMLElement>(".lanes")!;
    await expect.poll(() => lanes.offsetWidth).toBe(fitted * 120 + 48);
    expect(screen.model()?.scale).toBe(0);
  });

  it("names a zoom button's tooltip on hover", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });
    await userEvent.hover(screen.getByRole("button", { name: "fit" }));
    await expect.element(page.getByRole("tooltip")).toHaveTextContent("Show the whole video");
  });
  it("a right-click on a scene selects it and opens its menu by the pointer", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });
    const card = screen.getByRole("button", { name: "Scene 2, statement" });
    // The open menu hides the rest of the page from role queries, so measure first.
    const box = card.element().getBoundingClientRect();

    await userEvent.click(card, { button: "right" });

    await expect.element(page.getByRole("menu").getByText("2 · Statement")).toBeVisible();
    expect(screen.emitted).toEqual([TimelineEvents.RequestedSelectScene({ scene: 1 })]);
    const menu = page.getByRole("menu").element().getBoundingClientRect();
    // At the pointer, moved left as far as it must to fit the test's narrow viewport.
    expect(menu.left).toBeLessThanOrEqual(box.left + box.width / 2 + 1);
    expect(menu.right).toBeGreaterThanOrEqual(box.left);

    await page.getByRole("menuitem", { name: "Play from here" }).click();

    expect(screen.emitted.at(-1)).toEqual(
      TimelineEvents.ChoseMenuItem({ does: { _tag: "PlayFrom", scene: 1 } }),
    );
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
  });

  it("lines the item bars of a selected canvas up with its scene, under the moves, at the smallest height", async () => {
    const props = timelineOf(3);
    const scenes = [...props.scenes];
    scenes[1] = stage;
    const container = dock();
    // The timeline at its smallest.
    container.style.height = "212px";
    await using screen = await render(TimelineNoDeps, {
      props: { ...props, scenes, selectedScene: 1 },
      layer,
      container,
    });
    const rect = (selector: string) =>
      screen.container.querySelector(selector)!.getBoundingClientRect();
    const items = rect('[data-c="ItemBars"]');
    // The box is there from the start of scene 2, four seconds in.
    expect(rect('[data-bar="box"]').left).toBeCloseTo(rect('[data-scene="1"]').left, 0);
    expect(items.top).toBeCloseTo(rect(".lane.m").bottom, 0);
    expect(items.height).toBeGreaterThanOrEqual(19);
    expect(rect(".lane.a").top).toBeCloseTo(items.bottom, 0);
    expect(rect(".lane.s").bottom).toBeLessThanOrEqual(rect(".scroller").bottom + 0.5);
    expect(rect(".head.i").top).toBeCloseTo(items.top, 0);
  });

  it("keeps four item bars of a busy whiteboard in sight at the timeline's first height", async () => {
    const props = timelineOf(3);
    const scenes = [...props.scenes];
    const items = Array.from({ length: 6 }, (_, n) => ({
      id: `box${n}`,
      is: "rect" as const,
      x: 0.1,
      y: 0.1 * n,
      w: 0.2,
      h: 0.08,
    }));
    scenes[1] = { ...stage, items } as typeof stage;
    const container = dock();
    container.style.height = `${TIMELINE.initial}px`;
    await using screen = await render(TimelineNoDeps, {
      props: { ...props, scenes, selectedScene: 1 },
      layer,
      container,
    });
    const rect = (selector: string) =>
      screen.container.querySelector(selector)!.getBoundingClientRect();
    expect(rect('[data-c="ItemBars"]').height).toBeGreaterThanOrEqual(4 * ROW + 6);
    expect(rect(".lane.v").height).toBeGreaterThanOrEqual(44);
    expect(rect(".lane.a").height).toBeGreaterThanOrEqual(34);
    expect(rect(".lane.s").bottom).toBeLessThanOrEqual(rect(".scroller").bottom + 0.5);
  });

  it("Shift+F10 opens the menu of the focused scene, and Escape gives the focus back", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: { ...timelineOf(3), selectedScene: 2 },
      layer,
      container: dock(),
    });
    const card = screen.container.querySelector<HTMLElement>('[data-scene="2"]')!;
    card.focus();

    await userEvent.keyboard("{Shift>}{F10}{/Shift}");
    await expect.element(page.getByRole("menu").getByText("3 · Statement")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(card);
    expect(screen.emitted).toEqual([]);
  });

  it("Delete on the focused, selected scene asks to delete it; on another scene it does not", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: { ...timelineOf(3), selectedScene: 2 },
      layer,
      container: dock(),
    });
    const card = (scene: number) =>
      screen.container.querySelector<HTMLElement>(`[data-scene="${scene}"]`)!;
    card(1).focus();
    await userEvent.keyboard("{Delete}");

    card(2).focus();
    await userEvent.keyboard("{Backspace}");
    // Only the second key asked: the first, on a scene that is not selected, did nothing.
    await expect
      .poll(() => screen.emitted)
      .toEqual([TimelineEvents.RequestedRemoveScene({ scene: 2 })]);
  });
  it("a transition card marks the scene it is over, not the first, and the mark goes when the drag ends", async () => {
    await using screen = await render(TimelineNoDeps, {
      props: timelineOf(3),
      layer,
      container: dock(),
    });
    const card = (scene: number) =>
      screen.container.querySelector<HTMLElement>(`[data-scene="${scene}"]`)!;
    const carrying = () => {
      const data = new DataTransfer();
      data.setData(INTO, "push");
      return data;
    };
    const send = (type: string, scene: number) => {
      const event = new DragEvent(type, {
        bubbles: true,
        cancelable: true,
        dataTransfer: carrying(),
      });
      card(scene).dispatchEvent(event);
      return event;
    };
    // The listener attaches once the first render is done, so the card goes over until it is heard.
    await expect.poll(() => send("dragover", 2).defaultPrevented).toBe(true);
    expect(card(2).classList.contains("taking")).toBe(true);

    // Called off with Escape: the panel's card hears that its drag ended, and the timeline does too.
    document.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
    expect(screen.container.querySelector(".taking")).toBeNull();

    // The first scene has nothing to come in from, so it is not marked and takes no drop.
    expect(send("dragover", 0).defaultPrevented).toBe(false);
    expect(card(0).classList.contains("taking")).toBe(false);
    send("drop", 0);
    send("drop", 2);
    await expect
      .poll(() => screen.emitted)
      .toEqual([TimelineEvents.RequestedTransition({ scene: 2, into: "push" })]);
    expect(screen.container.querySelector(".taking")).toBeNull();
  });
});
