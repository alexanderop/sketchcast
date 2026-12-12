import type { Meta, StoryObj } from "@storybook/html-vite";
import { Specimens } from "../ui/Specimen.cases.ts";
import { renderCase } from "./renderCase.ts";

/** Constrain the height with a parent panel. The named region supports keyboard scrolling and inherits the editor theme. */
export default {
  title: "Components/Scroll area",
  tags: ["autodocs"],
  args: { rows: 32 },
  argTypes: { rows: { control: { type: "range", min: 1, max: 100, step: 1 } } },
  render: ({ rows }) => renderCase({ ...Specimens.scroll, props: { kind: "scroll", rows } }),
  parameters: {
    docs: {
      story: { height: "460px" },
      source: {
        code: 'Layout.ScrollArea(h, "list").attrs({ role: "region", "aria-label": "Script scenes" }).children(scenes)',
      },
    },
  },
} satisfies Meta<{ rows: number }>;
export const LongScript: StoryObj<{ rows: number }> = {};
export const ShortScript: StoryObj<{ rows: number }> = { args: { rows: 3 } };
