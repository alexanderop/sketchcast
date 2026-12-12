import type { Meta, StoryObj } from "@storybook/html-vite";
import { Specimens } from "../ui/Specimen.cases.ts";
import { renderCase } from "./renderCase.ts";

type Args = {
  label: string;
  variant: "default" | "solid" | "accent" | "ghost";
  disabled: boolean;
  small: boolean;
};

/** Use solid for the main action. Ghost buttons keep frequent secondary actions quiet. */
const meta = {
  title: "Components/Button",
  tags: ["autodocs"],
  args: { label: "Save changes", variant: "default", disabled: false, small: false },
  argTypes: { variant: { control: "select", options: ["default", "solid", "accent", "ghost"] } },
  render: ({ label, variant, disabled, small }) =>
    renderCase({
      ...Specimens.button,
      props: { kind: "button", label, variant, disabled, small },
    }),
  parameters: {
    docs: {
      source: {
        code: 'UI.Button(h, "solid").disabled(busy).on("click", Msg.Saved()).children("Save changes")',
      },
    },
  },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;
export const Default: Story = {};
export const Primary: Story = { args: { variant: "solid" } };
export const Accent: Story = { args: { variant: "accent" } };
export const Compact: Story = { args: { variant: "ghost", small: true, label: "Cancel" } };
export const Disabled: Story = { args: { disabled: true } };
