import type { Preview } from "@storybook/html-vite";
import { themes } from "storybook/theming";
import "../src/style.css";
import "./preview.css";

const preview: Preview = {
  parameters: {
    layout: "centered",
    // BrowserCase uses component names for root ids. Each Docs example needs its own document.
    docs: { theme: themes.dark, story: { inline: false, height: "190px" } },
    a11y: { test: "error" },
  },
};
export default preview;
