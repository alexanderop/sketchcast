import type { Meta, StoryObj } from "@storybook/html-vite";
import { SceneFormCases } from "../SceneForm.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Patterns/Inspector" } satisfies Meta;
export const Statement: StoryObj = { render: () => renderCase(SceneFormCases.statement, "panel") };
export const Code: StoryObj = { render: () => renderCase(SceneFormCases.code, "panel") };
export const Blocks: StoryObj = { render: () => renderCase(SceneFormCases.blocks, "panel") };
export const Notes: StoryObj = { render: () => renderCase(SceneFormCases.notes, "panel") };
export const Sketch: StoryObj = { render: () => renderCase(SceneFormCases.sketch, "panel") };
