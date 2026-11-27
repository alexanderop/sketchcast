import * as Effect from "effect/Effect";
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

const program = fakeProgram("Hello monitor", 10);
const layer = BuildProgram.toLayer(() =>
  Effect.succeed(MonitorMessage.SucceededBuildProgram({ program })),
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

describe("Monitor in Chromium", () => {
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
      .toContainEqual(MonitorEvents.Picked({ scene: 1, edit: "text", alt: false }));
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
});
