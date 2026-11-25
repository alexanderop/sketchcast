import { describe, expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { videoOf } from "../test/fixtures";
import { render } from "../test/render";
import Timeline from "./Timeline.vue";
import { draftOf } from "./types";

// The timeline draws 22 pixels per second until the zoom is changed.
const PIXELS_PER_SECOND = 22;

const timelineOf = (count: number) => {
  const { state, program } = videoOf(count);
  return {
    state,
    program,
    scenes: draftOf(state.video).parts.flatMap((part) => part.scenes),
    peaks: [],
    time: 0,
    playing: false,
  };
};

describe("Timeline", () => {
  it("a press in the ruler seeks to the second under the pointer", async () => {
    const onSeek = vi.fn();
    await using screen = await render(Timeline, { props: { ...timelineOf(3), onSeek } });
    const ruler = screen.container.querySelector(".ruler");
    expect(ruler).not.toBeNull();

    await userEvent.click(page.elementLocator(ruler!), {
      position: { x: 5 * PIXELS_PER_SECOND, y: 4 },
    });

    expect(onSeek).toHaveBeenCalledWith(5);
  });

  it("a press past the end of the video seeks to its last second", async () => {
    const onSeek = vi.fn();
    await using screen = await render(Timeline, { props: { ...timelineOf(3), onSeek } });
    const ruler = screen.container.querySelector(".ruler");

    await userEvent.click(page.elementLocator(ruler!), {
      position: { x: 14 * PIXELS_PER_SECOND, y: 4 },
    });

    expect(onSeek).toHaveBeenCalledWith(12);
  });

  it("a click on a scene selects it and does not reorder", async () => {
    const onSelectScene = vi.fn();
    const onReorder = vi.fn();
    await using screen = await render(Timeline, {
      props: { ...timelineOf(3), onSelectScene, onReorder },
    });

    await screen.getByRole("button", { name: "Scene 2, statement" }).click();

    expect(onSelectScene).toHaveBeenCalledWith(1);
    expect(onReorder).not.toHaveBeenCalled();
  });
});
