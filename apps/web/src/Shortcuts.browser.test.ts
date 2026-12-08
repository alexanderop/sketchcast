import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { actionsOf } from "./actions.logic.ts";
import { Shortcuts } from "./Shortcuts.ts";

const actions = actionsOf({
  hasVideo: true,
  busy: false,
  agentWorking: false,
  canUndo: true,
  canRedo: false,
  toFix: 0,
  tab: "edit",
  tall: false,
  steps: [],
});

// The owner of `open`, as the editor's root will be: it grants every request.
const OwnerMessage = UiSchema.TaggedEnum({
  RequestedOpenShortcuts: {},
  RequestedCloseShortcuts: {},
  RequestedTour: {},
});
const Owner = Html.component({
  name: "Owner",
  model: Schema.Struct({ open: Schema.Boolean, tours: Schema.Number }),
  message: OwnerMessage,
}).make({
  init: () => ({ open: false, tours: 0 }),
  update: {
    RequestedOpenShortcuts: ($) => $.evolve({ open: true }),
    RequestedCloseShortcuts: ($) => $.evolve({ open: false }),
    RequestedTour: ($) => $.evolve({ tours: (n) => n + 1 }),
  },
  view: (h, model) =>
    h.div.children(
      Shortcuts(h, {
        props: { actions, open: model.open },
        onEmit: {
          RequestedOpen: () => OwnerMessage.RequestedOpenShortcuts(),
          RequestedClose: () => OwnerMessage.RequestedCloseShortcuts(),
          RequestedTour: () => OwnerMessage.RequestedTour(),
        },
      }),
    ),
});

describe("Shortcuts in Chromium", () => {
  it("opens from the ? button, and Escape closes it and puts the focus back on the button", async () => {
    await using screen = await render(Owner, { props: {} });
    const button = screen.getByRole("button", { name: "Shortcuts and how to edit on the picture" });

    await userEvent.click(button);
    expect(screen.model()?.open).toBe(true);
    await expect.element(page.getByText("Previous scene")).toBeVisible();

    await userEvent.keyboard("{Escape}");

    expect(screen.model()?.open).toBe(false);
    await expect.element(page.getByText("Previous scene")).not.toBeInTheDocument();
    await expect.element(button).toHaveFocus();
  });

  it("sits in the top layer below the button, inside the window", async () => {
    await using screen = await render(Owner, { props: {} });
    const button = screen.getByRole("button", { name: "Shortcuts and how to edit on the picture" });
    await userEvent.click(button);
    const sheet = page.getByText("Take the tour").element().closest<HTMLElement>(".sheet")!;
    await expect.element(page.getByText("Take the tour")).toBeVisible();

    expect(sheet.closest(":popover-open")).not.toBeNull();
    const box = sheet.getBoundingClientRect();
    expect(box.top).toBeGreaterThanOrEqual(button.element().getBoundingClientRect().bottom);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
  });

  it("opens at its top with the focus in the filter, which narrows the list", async () => {
    await using screen = await render(Owner, { props: {} });
    await userEvent.click(
      screen.getByRole("button", { name: "Shortcuts and how to edit on the picture" }),
    );
    const filter = page.getByRole("searchbox", { name: "Filter the shortcuts" });
    await expect.element(filter).toHaveFocus();
    expect(filter.element().closest<HTMLElement>(".sheet")!.scrollTop).toBe(0);

    await userEvent.keyboard("undo");

    await expect.element(page.getByText("Previous scene")).not.toBeInTheDocument();
    await expect.element(page.getByText("Undo", { exact: true })).toBeVisible();
    await expect.element(page.getByRole("button", { name: "Take the tour" })).toBeVisible();
  });

  it("closes, then asks for the tour", async () => {
    await using screen = await render(Owner, { props: {} });
    await userEvent.click(
      screen.getByRole("button", { name: "Shortcuts and how to edit on the picture" }),
    );
    await page.getByRole("button", { name: "Take the tour" }).click();
    expect(screen.model()).toEqual({ open: false, tours: 1 });
  });
});
