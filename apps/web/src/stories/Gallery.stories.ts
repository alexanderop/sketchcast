import type { Meta, StoryObj } from "@storybook/html-vite";
import { GalleryCases } from "../ui/Gallery.cases.ts";
import { renderCase } from "./renderCase.ts";

export default {
  title: "Overview/Sketchcast UI",
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export const Gallery: StoryObj = { render: () => renderCase(GalleryCases.default) };
export const Dialog: StoryObj = { render: () => renderCase(GalleryCases.modal) };
export const Tooltip: StoryObj = { render: () => renderCase(GalleryCases.tooltip) };
