import type { StorybookConfig } from "@storybook/html-vite";

export default {
  framework: "@storybook/html-vite",
  stories: ["../src/stories/*.stories.ts"],
  storySorts: [{ order: ["Overview", "Foundations", "Components", "Patterns", "Editor"] }],
  addons: ["@storybook/addon-docs", "@storybook/addon-a11y"],
  features: { sidebarOnboardingChecklist: false },
  core: { disableTelemetry: true },
} satisfies StorybookConfig;
