import type { Meta, StoryObj } from "@storybook/html-vite";
import { Specimens } from "../ui/Specimen.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Patterns/Toolbar", tags: ["autodocs"] } satisfies Meta;
export const Playback: StoryObj = { render: () => renderCase(Specimens.toolbar) };
