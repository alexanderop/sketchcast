import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { actionsOf } from "./actions.logic.ts";
import { Palette, PaletteEvents } from "./Palette.ts";
import { IS_MAC, keyLabel } from "./ui/Kbd.logic.ts";

const props = {
  open: true,
  parts: [
    {
      name: "Intro",
      scenes: [
        { type: "statement", say: "Signals are back." },
        { type: "code", say: "Here the store keeps the matcha." },
      ],
    },
  ],
  videos: ["showcase"],
  current: "showcase",
  busy: false,
  actions: actionsOf({
    hasVideo: true,
    busy: false,
    agentWorking: false,
    canUndo: true,
    canRedo: false,
    toFix: 0,
    tab: "edit" as const,
    tall: false,
    steps: [],
  }),
};

const search = () => page.getByPlaceholder("Go to a scene, or run a command…");

describe("Palette in Chromium", () => {
  it("finds a scene by a word it says, and Enter selects it at once", async () => {
    await using screen = await render(Palette, { props });
    await expect.element(search()).toHaveFocus();

    await userEvent.keyboard("matcha");
    await expect.element(page.getByRole("option", { name: /2 · Code/ })).toBeVisible();
    await userEvent.keyboard("{Enter}");

    // The palette asks to close first, then the scene is selected.
    expect(screen.emitted).toEqual([
      PaletteEvents.RequestedClose(),
      PaletteEvents.Chose({ run: { _tag: "Scene", index: 1 } }),
    ]);
  });

  it("shows an action that cannot run as disabled, with its keys", async () => {
    await using _screen = await render(Palette, { props });
    await expect.element(search()).toHaveFocus();
    await userEvent.keyboard("redo");
    const redo = page.getByRole("option", { name: /Redo/ });
    await expect.element(redo).toHaveAttribute("data-disabled");
    expect(
      [...redo.element().querySelectorAll("kbd")].map((kbd) => kbd.textContent?.trim()),
    ).toEqual(["shift", "meta", "z"].map((key) => keyLabel(key, IS_MAC)));
  });

  it("asks to close on Escape", async () => {
    await using screen = await render(Palette, { props });
    await expect.element(search()).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(screen.emitted).toEqual([PaletteEvents.RequestedClose()]);
  });

  it("sits near the top of the window, above the page, and starts with an empty search", async () => {
    await using screen = await render(Palette, { props });
    await expect.element(search()).toHaveFocus();
    await userEvent.keyboard("matcha");
    const panel = search().element().closest<HTMLElement>(".panel")!;
    expect(panel.closest(":popover-open")).not.toBeNull();
    const top = panel.getBoundingClientRect().top;
    expect(top).toBeGreaterThan(window.innerHeight * 0.1);
    expect(top).toBeLessThan(window.innerHeight * 0.2);

    await screen.rerender({ ...props, open: false });
    await expect.element(search()).not.toBeInTheDocument();
    await screen.rerender(props);
    await expect.element(search()).toHaveValue("");
  });
});
