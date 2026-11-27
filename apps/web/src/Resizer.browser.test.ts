import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { Resizer } from "./Resizer.ts";
import { INSPECTOR, SCENE_LIST } from "./Resizer.logic.ts";

const PanelsMessage = UiSchema.TaggedEnum({
  RequestedSizeSceneList: { size: Schema.Number },
  RequestedSizeInspector: { size: Schema.Number },
});

// Three panels side by side with an edge between each, laid out the way the editor lays them out:
// the owner keeps both sizes and places each edge by its `data-edge`.
const Panels = Html.component({
  name: "Panels",
  model: Schema.Struct({ left: Schema.Number, right: Schema.Number }),
  message: PanelsMessage,
}).make({
  init: () => ({ left: SCENE_LIST.initial, right: INSPECTOR.initial }),
  update: {
    RequestedSizeSceneList: ($, { size }) => $.evolve({ left: size }),
    RequestedSizeInspector: ($, { size }) => $.evolve({ right: size }),
  },
  view: (h, model) =>
    h.div
      .class("panels")
      .style({ gridTemplateColumns: `${model.left}px minmax(0, 1fr) ${model.right}px` })
      .children(
        h.section
          .attr("aria-label", "Scene list")
          .style({ gridColumn: "1" })
          .children("Scene list"),
        h.section.attr("aria-label", "Monitor").style({ gridColumn: "2" }).children("Monitor"),
        h.section.attr("aria-label", "Inspector").style({ gridColumn: "3" }).children("Inspector"),
        Resizer(h, {
          key: "left",
          props: {
            label: "Resize the scene list",
            orientation: "vertical",
            limits: SCENE_LIST,
            grows: 1,
            size: model.left,
            preference: "sceneListWidth",
          },
          onEmit: { RequestedSize: ({ size }) => PanelsMessage.RequestedSizeSceneList({ size }) },
        }),
        Resizer(h, {
          key: "right",
          props: {
            label: "Resize the inspector",
            orientation: "vertical",
            limits: INSPECTOR,
            grows: -1,
            size: model.right,
            preference: "inspectorWidth",
          },
          onEmit: { RequestedSize: ({ size }) => PanelsMessage.RequestedSizeInspector({ size }) },
        }),
      ),
});

// What the owner's CSS does: a grid, and each edge on the line between two panels.
function layout() {
  const style = document.createElement("style");
  style.textContent = `
    .panels { display: grid; width: 1440px; height: 300px; }
    .panels > section { grid-row: 1; }
    .panels > [data-edge="sceneListWidth"] { grid-row: 1; grid-column: 2; }
    .panels > [data-edge="inspectorWidth"] { grid-row: 1; grid-column: 3; }
  `;
  document.head.append(style);
  return { [Symbol.dispose]: () => style.remove() };
}

const widthOf = (name: string) =>
  page.getByRole("region", { name }).element().getBoundingClientRect().width;

describe("Resizer", () => {
  it("puts an edge between each pair of panels, side by side", async () => {
    using _layout = layout();
    await using _screen = await render(Panels, { props: {} });
    const [list, monitor, inspector] = ["Scene list", "Monitor", "Inspector"].map((name) =>
      page.getByRole("region", { name }).element().getBoundingClientRect(),
    );
    const [first, second] = page
      .getByRole("separator")
      .elements()
      .map((edge) => edge.getBoundingClientRect());
    expect(list!.right).toBe(monitor!.left);
    expect(monitor!.right).toBe(inspector!.left);
    expect(first!.left).toBeLessThan(list!.right);
    expect(first!.right).toBeGreaterThan(list!.right);
    expect(second!.left).toBeLessThan(inspector!.left);
    expect(second!.right).toBeGreaterThan(inspector!.left);
  });

  it("widens the neighbouring panel with the arrow key that points away from it", async () => {
    using _layout = layout();
    await using _screen = await render(Panels, { props: {} });
    const list = page.getByRole("separator", { name: "Resize the scene list" });
    const inspector = page.getByRole("separator", { name: "Resize the inspector" });

    await userEvent.tab();
    await expect.element(list).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect.element(list).toHaveAttribute("aria-valuenow", String(SCENE_LIST.initial + 16));
    expect(widthOf("Scene list")).toBe(SCENE_LIST.initial + 16);

    await userEvent.tab();
    await expect.element(inspector).toHaveFocus();
    await userEvent.keyboard("{ArrowLeft}");
    await expect
      .element(inspector)
      .toHaveAttribute("aria-valuenow", String(INSPECTOR.initial + 16));
    expect(widthOf("Inspector")).toBe(INSPECTOR.initial + 16);
    await expect
      .poll(() => localStorage.getItem("sketchcast-inspector"))
      .toBe(String(INSPECTOR.initial + 16));
  });

  it("puts the panel back on a double-click", async () => {
    using _layout = layout();
    await using _screen = await render(Panels, { props: {} });
    const list = page.getByRole("separator", { name: "Resize the scene list" });
    await userEvent.tab();
    await userEvent.keyboard("{End}");
    await expect.element(list).toHaveAttribute("aria-valuenow", String(SCENE_LIST.max));
    await userEvent.dblClick(list);
    await expect.element(list).toHaveAttribute("aria-valuenow", String(SCENE_LIST.initial));
  });

  it("follows a drag, and remembers the size once it ends", async () => {
    using _layout = layout();
    await using _screen = await render(Panels, { props: {} });
    const list = page.getByRole("separator", { name: "Resize the scene list" });
    // From the edge to 100px further right, which is inside the monitor.
    await userEvent.dragAndDrop(list, page.getByRole("region", { name: "Monitor" }), {
      sourcePosition: { x: 4, y: 150 },
      targetPosition: { x: 100, y: 150 },
    });
    // The press lands 4px into the edge, which starts 5px before the line: 101px of travel.
    const size = SCENE_LIST.initial + 101;
    await expect.element(list).toHaveAttribute("aria-valuenow", String(size));
    expect(widthOf("Scene list")).toBe(size);
    await expect.element(list).not.toHaveClass("dragging");
    // The preference is a silent Command that runs after the release's render.
    await expect.poll(() => localStorage.getItem("sketchcast-scene-list")).toBe(String(size));
    expect(document.documentElement.dataset.resizing).toBeUndefined();
  });
});
