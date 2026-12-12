import type { Meta, StoryObj } from "@storybook/html-vite";
import { VideoSettingsCases } from "../VideoSettings.cases.ts";
import { renderCase } from "./renderCase.ts";

export default { title: "Editor/Video settings" } satisfies Meta;
export const Closed: StoryObj = { render: () => renderCase(VideoSettingsCases.closed, "canvas") };
export const Open: StoryObj = { render: () => renderCase(VideoSettingsCases.open, "canvas") };
export const Filled: StoryObj = { render: () => renderCase(VideoSettingsCases.filled, "canvas") };
export const Blocked: StoryObj = { render: () => renderCase(VideoSettingsCases.blocked, "canvas") };
