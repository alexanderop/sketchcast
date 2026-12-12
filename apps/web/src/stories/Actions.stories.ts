import { expect, waitFor } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/html-vite";
import { Specimens } from "../ui/Specimen.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Components/Actions", tags: ["autodocs"] } satisfies Meta;
export const IconButton: StoryObj = { render: () => renderCase(Specimens.iconButton) };
export const DropdownMenu: StoryObj = {
  render: () => renderCase(Specimens.menu),
  async play({ canvas, userEvent, canvasElement }) {
    const trigger = await canvas.findByRole("button", { name: "Scene actions" });
    trigger.focus();
    await userEvent.keyboard("{ArrowDown}");
    const item = await canvas.findByRole("menuitem", { name: "Duplicate" });
    await waitFor(async () => {
      await expect(item).toBeVisible();
    });
    await userEvent.keyboard("{Escape}");
    await waitFor(async () => {
      await expect(trigger).toHaveFocus();
    });
    canvasElement.dataset.menuTest = "passed";
  },
};
export const SegmentedControl: StoryObj = { render: () => renderCase(Specimens.segments) };
