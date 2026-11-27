import { describe, expect, it } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import { SceneFormHost } from "../test/SceneFormHost.ts";
import { blockScenes } from "./BlocksForm.cases.ts";
import { propsFor, showcase } from "./SceneForm.cases.ts";

// The form is controlled by its scene prop: every key goes to the owner (the host here) and comes
// back as the new scene. These check that the round trip keeps up with fast typing.
const sceneOf = (screen: { model: () => { scene: unknown } | undefined }) => screen.model()?.scene;
const field = (container: HTMLElement, name: string) =>
  container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-field="${name}"]`)!;

describe("SceneForm in Chromium", () => {
  it("keeps every key typed fast into a textarea, with the caret where it was", async () => {
    await using screen = await render(SceneFormHost, { props: propsFor(showcase.keyword) });
    const say = field(screen.container, "say");
    await userEvent.clear(say);
    await userEvent.type(say, "Typing fast into the sentence works.");
    expect(say.value).toBe("Typing fast into the sentence works.");
    expect(sceneOf(screen)).toMatchObject({ say: "Typing fast into the sentence works." });

    // A word typed in the middle stays in the middle.
    say.setSelectionRange(6, 6);
    await userEvent.keyboard(" very");
    expect(say.value).toBe("Typing very fast into the sentence works.");
    expect(say.selectionStart).toBe(11);
  });

  it("keeps every key typed fast into an input, and drops an emptied optional field", async () => {
    await using screen = await render(SceneFormHost, { props: propsFor(showcase.statement) });
    const kicker = field(screen.container, "kicker");
    await userEvent.clear(kicker);
    expect(sceneOf(screen)).not.toHaveProperty("kicker");
    await userEvent.type(kicker, "Tip 12 of many");
    expect(kicker.value).toBe("Tip 12 of many");
    expect(sceneOf(screen)).toMatchObject({ kicker: "Tip 12 of many" });
  });

  it("keeps up in the blocks form too", async () => {
    await using screen = await render(SceneFormHost, { props: propsFor(blockScenes.morph) });
    const code = field(screen.container, "block:c:code");
    await userEvent.clear(code);
    await userEvent.type(code, "const answer = 42");
    expect(code.value).toBe("const answer = 42");
    expect(sceneOf(screen)).toMatchObject({ blocks: [{ id: "c", code: "const answer = 42" }] });
  });

  it("puts the cursor on the picked line of code", async () => {
    await using screen = await render(SceneFormHost, {
      props: propsFor(showcase.code, { picked: { scene: 4, edit: "code", line: 2 } }),
    });
    const code = field(screen.container, "code");
    await expect.poll(() => document.activeElement).toBe(code);
    expect([code.selectionStart, code.selectionEnd]).toEqual([13, 47]);
  });

  it("draws a zoom on the screenshot by dragging", async () => {
    await using screen = await render(SceneFormHost, {
      props: propsFor({ type: "shot", image: "shots/release.png", say: "A page." }),
    });
    const picker = screen.container.querySelector<HTMLElement>(".picker")!;
    const box = picker.getBoundingClientRect();
    const at = (type: string, x: number, y: number) =>
      picker.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          clientX: box.left + box.width * x,
          clientY: box.top + box.height * y,
        }),
      );
    at("pointerdown", 0.1, 0.2);
    at("pointermove", 0.6, 0.7);
    await expect.poll(() => screen.container.querySelector(".region")).not.toBeNull();
    at("pointerup", 0.6, 0.7);
    await expect
      .poll(() => sceneOf(screen))
      .toMatchObject({
        focus: { x: 0.1, y: 0.2, w: 0.5, h: 0.5 },
      });
  });
});
