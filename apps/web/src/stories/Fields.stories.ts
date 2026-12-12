import type { Meta, StoryObj } from "@storybook/html-vite";
import { Specimens } from "../ui/Specimen.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Components/Fields", tags: ["autodocs"] } satisfies Meta;
export const Input: StoryObj = { render: () => renderCase(Specimens.input) };
export const Textarea: StoryObj = { render: () => renderCase(Specimens.textarea) };
export const Select: StoryObj = { render: () => renderCase(Specimens.select) };
export const Checkbox: StoryObj = { render: () => renderCase(Specimens.checkbox) };
export const Switch: StoryObj = { render: () => renderCase(Specimens.switch) };
export const Slider: StoryObj = { render: () => renderCase(Specimens.slider) };
