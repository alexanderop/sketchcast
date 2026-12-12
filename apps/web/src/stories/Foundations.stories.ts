import type { Meta, StoryObj } from "@storybook/html-vite";
import { Specimens } from "../ui/Specimen.cases.ts";
import { renderCase } from "./renderCase.ts";

export default {
  title: "Foundations/Design tokens",
  tags: ["autodocs"],
  parameters: { docs: { story: { height: "490px" } } },
} satisfies Meta;
export const Colors: StoryObj = { render: () => renderCase(Specimens.colors) };
export const Typography: StoryObj = { render: () => renderCase(Specimens.type) };
export const Spacing: StoryObj = { render: () => renderCase(Specimens.spacing) };
export const Icons: StoryObj = { render: () => renderCase(Specimens.icons) };
