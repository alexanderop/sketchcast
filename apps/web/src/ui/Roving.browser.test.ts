import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render.ts";
import { Roving } from "./Roving.ts";

const StripMessage = UiSchema.TaggedEnum({ ClickedTool: { tool: Schema.String } });

// A strip of tools as the monitor draws it: a button before it, the tools, a button after it.
const Strip = Html.component({
  name: "Strip",
  model: Schema.String,
  message: StripMessage,
}).make({
  init: () => "box",
  update: { ClickedTool: ($, { tool }) => tool },
  view: (h, tool) =>
    h.div.children(
      h.button.children("Before"),
      h.div
        .attrs({ role: "toolbar", "aria-label": "Drawing tools", "aria-orientation": "vertical" })
        .onMount(Roving({ list: "tools" }))
        .children(
          ["select", "box", "line"].map((each) =>
            h.button
              .key(each)
              .attr("aria-pressed", String(each === tool))
              .on("click", StripMessage.ClickedTool({ tool: each }))
              .children(each),
          ),
        ),
      h.button.children("After"),
    ),
});

const tool = (name: string) => page.getByRole("button", { name, exact: true });

describe("given a strip of tools that is one stop of Tab", () => {
  it("should reach only the pressed tool with Tab", async () => {
    await using _screen = await render(Strip, { props: {} });
    await userEvent.click(tool("Before"));
    await userEvent.tab();
    await expect.element(tool("box")).toHaveFocus();
    await userEvent.tab();
    await expect.element(tool("After")).toHaveFocus();
  });

  it("should move the focus with the arrows and Home and End, without pressing a tool", async () => {
    await using screen = await render(Strip, { props: {} });
    await userEvent.click(tool("Before"));
    await userEvent.tab();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(tool("line")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    await expect.element(tool("select")).toHaveFocus();
    await userEvent.keyboard("{End}");
    await expect.element(tool("line")).toHaveFocus();
    await userEvent.keyboard("{Home}");
    await expect.element(tool("select")).toHaveFocus();
    expect(screen.model()).toBe("box");
  });

  it("should keep the stop on the tool the arrows reached, coming back with Shift+Tab", async () => {
    await using _screen = await render(Strip, { props: {} });
    await userEvent.click(tool("Before"));
    await userEvent.tab();
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.tab();
    await userEvent.tab({ shift: true });
    await expect.element(tool("select")).toHaveFocus();
  });
});
