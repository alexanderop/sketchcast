import { describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const browserTest = createOxlintRuleHarness("sketchcast/require-disposable-render", {
  filename: "Widget.browser.test.ts",
});
const unitTest = createOxlintRuleHarness("sketchcast/require-disposable-render", {
  filename: "widget.test.ts",
});

describe("sketchcast/require-disposable-render", () => {
  browserTest.valid(
    "allows the disposable helper",
    [
      'import { render } from "../test/render";',
      'import { expect, it } from "vite-plus/test";',
      'it("renders", async () => {',
      "  await using screen = await render(Widget, { props: { open: true } });",
      '  await expect.element(screen.getByRole("button")).toBeVisible();',
      "});",
    ].join("\n"),
  );
  browserTest.invalid(
    "rejects a screen that is not disposed",
    ['import { render } from "../test/render";', "const screen = await render(Widget);"].join("\n"),
  );
  browserTest.invalid(
    "rejects a render whose screen is dropped",
    ['import { render } from "../test/render.ts";', "await render(Widget);"].join("\n"),
  );
  browserTest.invalid(
    "rejects mounting through vitest-browser-vue",
    'import { render } from "vitest-browser-vue";',
  );
  browserTest.invalid(
    "rejects mounting through @vue/test-utils",
    'import { mount } from "@vue/test-utils";',
  );
  browserTest.invalid(
    "rejects lifecycle hooks in a browser test",
    ['import { beforeEach } from "vite-plus/test";', "beforeEach(() => {});"].join("\n"),
  );
  unitTest.valid(
    "leaves lifecycle hooks in unit tests alone",
    ['import { beforeEach } from "vite-plus/test";', "beforeEach(() => {});"].join("\n"),
  );
  browserTest.valid(
    "allows a type import from the renderer",
    'import type { RenderResult } from "vitest-browser-vue";',
  );
});
