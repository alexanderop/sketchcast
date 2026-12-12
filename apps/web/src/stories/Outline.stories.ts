import type { Meta, StoryObj } from "@storybook/html-vite";
import { OutlineCases } from "../Outline.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Editor/Script panel" } satisfies Meta;
export const Selected: StoryObj = { render: () => renderCase(OutlineCases.selected, "panel") };
export const Empty: StoryObj = { render: () => renderCase(OutlineCases.empty, "panel") };
export const Adding: StoryObj = { render: () => renderCase(OutlineCases.adding, "panel") };
export const Playing: StoryObj = { render: () => renderCase(OutlineCases.playing, "panel") };
export const SceneMenu: StoryObj = { render: () => renderCase(OutlineCases.sceneMenu, "panel") };
