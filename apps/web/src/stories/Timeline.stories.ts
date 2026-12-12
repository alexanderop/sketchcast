import type { Meta, StoryObj } from "@storybook/html-vite";
import { TimelineCases } from "../Timeline.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Editor/Timeline" } satisfies Meta;
export const Tracks: StoryObj = { render: () => renderCase(TimelineCases.tracks, "timeline") };
export const Selected: StoryObj = { render: () => renderCase(TimelineCases.selected, "timeline") };
export const Empty: StoryObj = { render: () => renderCase(TimelineCases.empty, "timeline") };
export const Zoomed: StoryObj = { render: () => renderCase(TimelineCases.zoomed, "timeline") };
export const Tooltip: StoryObj = { render: () => renderCase(TimelineCases.tooltip, "timeline") };
