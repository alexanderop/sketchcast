import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { caseProps, fakeProgram } from "./Monitor.cases.ts";
import {
  BuildProgram,
  MonitorEvents,
  MonitorMessage,
  MonitorNoDeps,
  type MonitorEvents as MonitorEventsType,
} from "./Monitor.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";

const program = fakeProgram("Hello monitor", 10);
const layer = Layer.mergeAll(
  BuildProgram.toLayer(() => Effect.succeed(MonitorMessage.SucceededBuildProgram({ program }))),
  WritePreference.layer.pipe(Layer.provide(Preferences.layerMemory())),
);

type FrameWindow = Window & {
  readonly __received?: ReadonlyArray<{ type: string; time?: number }>;
};

// The picture needs a box to have a size: the monitor fills it, as it fills its grid cell.
const box = () => {
  const container = document.createElement("div");
  container.style.cssText = "display: grid; width: 800px; height: 520px;";
  return container;
};

const options = { props: caseProps, layer };

// Waits until the fake page is the front frame, and reads what it was told.
async function shown(screen: {
  readonly container: HTMLElement;
  readonly emitted: ReadonlyArray<MonitorEventsType>;
}) {
  await expect.poll(() => screen.emitted).toContainEqual(MonitorEvents.Built({ program }));
  const front = () => screen.container.querySelector<HTMLIFrameElement>("iframe.front")!;
  const received = () => (front().contentWindow as FrameWindow).__received ?? [];
  return { front, received };
}

const BOX = { id: "box", is: "rect", x: 0.1, y: 0.2, w: 0.3, h: 0.3 };

// The case's video with a whiteboard of these items as its third scene.
const boardWith = (items: ReadonlyArray<Record<string, unknown>>) => ({
  ...caseProps,
  video: {
    ...caseProps.video,
    parts: [
      ...caseProps.video.parts,
      { name: "Board", scenes: [{ type: "canvas", items, steps: [{ say: "Three." }] }] },
    ],
  },
});
const withCanvas = boardWith([BOX]);

describe("Monitor in Chromium", () => {
  it("keeps the picture's frames when the tools of a canvas come and go", async () => {
    await using screen = await render(MonitorNoDeps, {
      props: withCanvas,
      layer,
      container: box(),
    });
    const { front, received } = await shown(screen);
    const frame = front();
    await screen.rerender({ ...withCanvas, selectedScene: 2, time: 3 });
    const tool = () => screen.container.querySelector('button[aria-label="Draw a box"]');
    await expect.poll(tool).not.toBeNull();
    // The same frame is still there and still follows the playhead.
    expect(front()).toBe(frame);
    await expect.poll(received).toContainEqual({ type: "seek", time: 3 });
    await screen.rerender({ ...withCanvas, selectedScene: 0, time: 1 });
    await expect.poll(tool).toBeNull();
    expect(front()).toBe(frame);
    await expect.poll(received).toContainEqual({ type: "seek", time: 1 });
  });

  it("turns a drag reported by the picture into the item's new place", async () => {
    await using screen = await render(MonitorNoDeps, {
      props: { ...withCanvas, selectedScene: 2 },
      layer,
      container: box(),
    });
    const { front } = await shown(screen);
    const page = front().contentWindow as Window & { eval: (code: string) => void };
    page.eval(
      'tell({ type: "placed", scene: 2, place: "item:box", dx: 0.2, dy: 0, dw: 0, dh: 0, turn: 0 })',
    );
    await expect
      .poll(() => screen.emitted.findLast((event) => event._tag === "RequestedChange"))
      .toMatchObject({
        video: { parts: [{}, { scenes: [{ items: [{ id: "box", x: 0.3, y: 0.2 }] }] }] },
      });
  });

  it("pushes the selected item by a key pressed inside the picture", async () => {
    await using screen = await render(MonitorNoDeps, {
      props: { ...withCanvas, selectedScene: 2, picked: { scene: 2, edit: "item:box" } },
      layer,
      container: box(),
    });
    const { front } = await shown(screen);
    const page = front().contentWindow as Window & { eval: (code: string) => void };
    // The page hands the key to the editor's document, where the picture hears it first.
    page.eval('tell({ type: "key", key: "ArrowDown", code: "ArrowDown", shiftKey: true })');
    await expect
      .poll(() => screen.emitted.findLast((event) => event._tag === "RequestedChange"))
      .toMatchObject({
        video: { parts: [{}, { scenes: [{ items: [{ id: "box", x: 0.1, y: 0.2093 }] }] }] },
      });
  });

  it("fits the tools and the look of a shape in one row of a 560 px monitor, and the picture keeps its size", async () => {
    const container = box();
    // The monitor of a 1280 px window.
    container.style.width = "560px";
    await using screen = await render(MonitorNoDeps, {
      props: { ...withCanvas, selectedScene: 2 },
      layer,
      container,
    });
    await shown(screen);
    const row = screen.container.querySelector<HTMLElement>(".tools")!;
    const screenHeight = () =>
      screen.container.querySelector(".screen")!.getBoundingClientRect().height;
    const before = screenHeight();
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);

    await screen.rerender({
      ...withCanvas,
      selectedScene: 2,
      picked: { scene: 2, edit: "item:box" },
    });
    const more = screen.container.querySelector<HTMLElement>('[aria-label="More of the look"]')!;
    await expect.poll(() => more.offsetWidth).toBeGreaterThan(0);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    expect(screenHeight()).toBe(before);
    const bold = () => screen.container.querySelector<HTMLElement>('[aria-label="Bold line"]')!;
    // The line folds behind the button, and opens from it.
    expect(bold().offsetWidth).toBe(0);
    await userEvent.click(more);
    expect(bold().offsetWidth).toBeGreaterThan(0);
  });

  it("keeps the fill, the line and the opacity in the row of a wide monitor", async () => {
    const container = box();
    container.style.width = "880px";
    await using screen = await render(MonitorNoDeps, {
      props: { ...withCanvas, selectedScene: 2, picked: { scene: 2, edit: "item:box" } },
      layer,
      container,
    });
    await shown(screen);
    const row = screen.container.querySelector<HTMLElement>(".tools")!;
    const bold = () => screen.container.querySelector<HTMLElement>('[aria-label="Bold line"]');
    await expect.poll(() => bold()?.offsetWidth ?? 0).toBeGreaterThan(0);
    expect(
      screen.container.querySelector<HTMLElement>('[aria-label="More of the look"]')!.offsetWidth,
    ).toBe(0);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
  });

  it("sets a new page to the playhead and the pick before it takes over", async () => {
    await using screen = await render(MonitorNoDeps, {
      props: { ...caseProps, picked: { scene: 1, edit: "text" } },
      layer,
      container: box(),
    });
    const { received } = await shown(screen);
    expect(received().slice(0, 3)).toEqual([
      { type: "seek", time: 2 },
      { type: "pick", scene: 1, edit: "text", also: [] },
      { type: "sync" },
    ]);
  });

  it("moves the frame to the owner's playhead while it stands still", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    const { received } = await shown(screen);
    await screen.rerender({ ...caseProps, time: 6.5 });
    await expect.poll(received).toContainEqual({ type: "seek", time: 6.5 });
  });

  it("reports the playhead while it plays, and does not seek to a time it reported", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    const { received } = await shown(screen);
    await screen.rerender({ ...caseProps, playing: true });
    await expect.poll(() => screen.emitted.some((event) => event._tag === "Advanced")).toBe(true);

    // The owner writes the reported time back, together with a pick that is posted after any seek.
    const advanced = screen.emitted.findLast((event) => event._tag === "Advanced");
    const time = advanced?._tag === "Advanced" ? advanced.time : -1;
    await screen.rerender({ ...caseProps, playing: true, time, picked: { scene: 1 } });
    await expect.poll(() => received().some((message) => message.type === "pick")).toBe(true);
    expect(
      received().filter((message) => message.type === "seek" && message.time === time),
    ).toEqual([]);
  });

  it("reports a click on the picture as a pick", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    await shown(screen);
    await userEvent.click(screen.getByTitle("Program monitor, next version"));
    await expect
      .poll(() => screen.emitted)
      .toContainEqual(MonitorEvents.Picked({ scene: 1, edit: "text", alt: false, quiet: true }));
  });

  it("opens a field on a double-click and asks for the changed draft as it is typed", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    await shown(screen);
    await userEvent.dblClick(screen.getByTitle("Program monitor, next version"));
    const field = screen.getByRole("textbox", { name: "Edit on the picture" });
    await expect.element(field).toHaveValue("Hello monitor");
    await expect.element(field).toHaveFocus();
    await userEvent.keyboard("Bye");
    await expect
      .poll(() => screen.emitted.findLast((event) => event._tag === "RequestedChange"))
      .toMatchObject({ video: { parts: [{ scenes: [{}, { text: "Bye" }] }] } });
    await userEvent.keyboard("{Enter}");
    await expect.element(field).not.toBeInTheDocument();
  });

  it("hands a key pressed in the picture to the editor's document listeners", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    const { front } = await shown(screen);
    const heard: Array<{ key: string; shift: boolean; target: EventTarget | null }> = [];
    const listen = (event: KeyboardEvent) =>
      heard.push({ key: event.key, shift: event.shiftKey, target: event.target });
    document.addEventListener("keydown", listen);
    try {
      front().contentWindow!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "K", shiftKey: true }),
      );
      await expect.poll(() => heard).toEqual([{ key: "K", shift: true, target: document }]);
    } finally {
      document.removeEventListener("keydown", listen);
    }
  });

  it("keeps the delete keys from the editor's document listeners, so they never delete a scene", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    const { front } = await shown(screen);
    const heard: Array<string> = [];
    const listen = (event: KeyboardEvent) => heard.push(event.key);
    document.addEventListener("keydown", listen);
    try {
      const press = (key: string) =>
        front().contentWindow!.dispatchEvent(new KeyboardEvent("keydown", { key }));
      press("Backspace");
      press("Delete");
      // A key after them arrives alone: the two before it were kept back, not late.
      press("K");
      await expect.poll(() => heard).toEqual(["K"]);
      expect(screen.emitted.some((event) => event._tag === "RequestedChange")).toBe(false);
    } finally {
      document.removeEventListener("keydown", listen);
    }
  });

  it("removes the item picked on the picture on Delete, and keeps its scene", async () => {
    const twoItems = {
      ...boardWith([BOX, { id: "dot", is: "ellipse", x: 0.6, y: 0.2, w: 0.1, h: 0.1 }]),
      selectedScene: 2,
      picked: { scene: 2, edit: "item:box" },
    };
    await using screen = await render(MonitorNoDeps, { props: twoItems, layer, container: box() });
    const { front } = await shown(screen);
    front().contentWindow!.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete" }));
    await expect
      .poll(() => screen.emitted.findLast((event) => event._tag === "RequestedChange"))
      .toMatchObject({ video: { parts: [{}, { scenes: [{ items: [{ id: "dot" }] }] }] } });
    expect(screen.emitted).toContainEqual(MonitorEvents.Picked({ scene: 2 }));
  });

  it("opens the picture's menu where it was right-clicked, and runs what is picked", async () => {
    const twoItems = {
      ...boardWith([BOX, { id: "dot", is: "ellipse", x: 0.6, y: 0.2, w: 0.1, h: 0.1 }]),
      selectedScene: 2,
    };
    await using screen = await render(MonitorNoDeps, { props: twoItems, layer, container: box() });
    const { front } = await shown(screen);
    const page = front().contentWindow as Window & { eval: (code: string) => void };
    // The test page is narrower than the box and may have scrolled; the editor never does.
    window.scrollTo(0, 0);
    page.eval('tell({ type: "contextmenu", scene: 2, place: "item:box", x: 120, y: 90 })');
    // The right-click selects the item, and the menu opens at that point of the window.
    await expect
      .poll(() => screen.emitted)
      .toContainEqual(MonitorEvents.Picked({ scene: 2, edit: "item:box", quiet: true }));
    const front_ = screen.getByRole("menuitem", { name: /^Bring to front/ });
    await expect.element(front_).toBeVisible();
    const at = front().getBoundingClientRect();
    // Its corner sits at the pointer, once it is placed: the kit puts it 2 px right of the
    // point and 5 px above it.
    const corner = () => {
      const popup = document.querySelector(".ui-right-menu-popup")!.getBoundingClientRect();
      return [Math.round(popup.left - at.left - 120), Math.round(popup.top - at.top - 90)];
    };
    await expect.poll(corner).toEqual([2, -5]);
    await userEvent.click(front_);
    await expect
      .poll(() => screen.emitted.findLast((event) => event._tag === "RequestedChange"))
      .toMatchObject({
        video: { parts: [{}, { scenes: [{ items: [{ id: "dot" }, { id: "box" }] }] }] },
      });
    await expect.element(front_).not.toBeInTheDocument();
  });

  it("zooms both frames the same way, and fits the picture in again", async () => {
    await using screen = await render(MonitorNoDeps, { ...options, container: box() });
    const { front, received } = await shown(screen);
    const page = front().contentWindow as Window & { eval: (code: string) => void };
    page.eval(
      'tell({ type: "wheel", zoom: true, x: 0.5, y: 0.5, dx: 0, dy: -138.63, width: 800, height: 450 })',
    );
    await expect.element(screen.getByText("200%")).toBeVisible();
    await expect.poll(received).toContainEqual({ type: "view", zoom: 2, x: 0.5, y: 0.5 });
    await userEvent.click(screen.getByRole("button", { name: "Fit the picture" }));
    await expect.element(screen.getByText("100%")).toBeVisible();
    await expect.poll(received).toContainEqual({ type: "view", zoom: 1, x: 0.5, y: 0.5 });
  });
});
