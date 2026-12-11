import { expect, it } from "vite-plus/test";
import { sketchcast } from "./sketchcast.ts";

it("edits narration, replays a selection and changes workspaces without losing the video", async () => {
  await using app = await sketchcast({
    demo: {
      title: "Workspace test",
      parts: [
        {
          name: "Opening",
          scenes: [
            { type: "statement", text: "A question", say: "What happens next?" },
            {
              type: "canvas",
              items: [{ id: "box", is: "rect", text: "Hello", x: 0.2, y: 0.3, w: 0.2, h: 0.2 }],
              steps: [{ say: "First." }, { say: "Second." }],
            },
          ],
        },
      ],
    },
  });
  const p = app.page;
  p.setDefaultTimeout(7000);
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  await app.open("demo");
  await button("Skip").click();
  const workspace = p.getByRole("combobox", { name: "Workspace" });
  const timeline = p.getByRole("combobox", { name: "Timeline size" });
  const dock = p.getByRole("region", { name: "Timeline" });
  const height = async () => (await dock.boundingBox())?.height;
  await expect.poll(height).toBe(120);
  await expect.poll(() => p.getByRole("tab", { name: "Inspector" }).isVisible()).toBe(false);
  await p.keyboard.press("f");
  await button("Exit focus mode").waitFor();
  await expect.poll(height).toBe(48);
  await p.keyboard.press("f");
  await expect.poll(height).toBe(120);
  await p.keyboard.press("Meta+j");
  const prompt = p.getByRole("textbox", { name: "Ask about selection" });
  await prompt.waitFor();
  await p.keyboard.type("focus");
  expect(await prompt.inputValue()).toBe("focus");
  await prompt.press("Escape");
  await prompt.waitFor({ state: "hidden" });
  await button("More video actions").click();
  await button("Review with Claude").waitFor();
  await p.keyboard.press("Escape");
  await dock.getByRole("button", { name: /^Scene 1,/ }).dblclick();
  await expect.poll(() => timeline.inputValue()).toBe("expanded");
  await expect.poll(height).toBeGreaterThan(200);
  await timeline.selectOption("collapsed");
  await expect.poll(height).toBe(48);
  await expect.poll(() => dock.getByRole("button", { name: /^Scene 1,/ }).isVisible()).toBe(false);
  await timeline.selectOption("compact");
  await expect.poll(height).toBe(120);
  await workspace.selectOption("script");
  const script = p.getByRole("navigation", { name: "Script" });
  await script.getByText("Second.", { exact: true }).click();
  const field = script.getByRole("textbox", { name: "Sentence 2 of scene 2" });
  await field.fill("Next.");
  await field.press("End");
  await field.press("Enter");
  await p.keyboard.type("Last.");
  await field.blur();
  await expect
    .poll(() => app.script("demo").parts[0]?.scenes[1])
    .toMatchObject({ steps: [{ say: "First." }, { say: "Next." }, { say: "Last." }] });
  await button("Play sentence 1 of scene 2").click();
  await button("Loop sentence").click();
  // A full cycle passes without the second sentence starting.
  let previous = "";
  await expect
    .poll(
      async () => {
        const now = await p.locator(".timecode").first().innerText();
        const wrapped = previous !== "" && now < previous;
        previous = now;
        return wrapped;
      },
      { timeout: 6000, interval: 80 },
    )
    .toBe(true);
  await script.locator(".speaking").getByText("First.").waitFor();
  await workspace.selectOption("timing");
  await expect.poll(() => script.isVisible()).toBe(false);
  await expect.poll(() => button("Loop sentence").getAttribute("aria-pressed")).toBe("true");
  await p.locator(".ruler").hover({ position: { x: 50, y: 10 } });
  await p.locator('iframe[title="Timeline preview"]').waitFor();
  await button("Pause").click();
  await workspace.selectOption("design");
  await p.locator("iframe.front").contentFrame().locator('[data-place="item:box"]').click();
  const tools = p.getByRole("group", { name: "Selection actions" });
  await tools.getByRole("button", { name: "Text", exact: true }).click();
  await tools.getByRole("combobox", { name: "Font" }).selectOption("mono");
  await p.keyboard.press("Escape");
  await expect
    .poll(() => app.script("demo").parts[0]?.scenes[1])
    .toMatchObject({ items: [{ font: "mono" }] });
  await tools.getByRole("button", { name: "Animate" }).click();
  await expect
    .poll(() => p.getByRole("tab", { name: "Transitions" }).getAttribute("aria-selected"))
    .toBe("true");
  await button("fade, in").click();
  const length = p.getByRole("spinbutton", { name: "Duration (s)" });
  await length.fill("0.75");
  await length.blur();
  await p.getByRole("combobox", { name: "Easing" }).selectOption("bounce");
  await expect
    .poll(() => app.script("demo").parts[0]?.scenes[1])
    .toMatchObject({
      steps: [
        { moves: [{ on: "box", do: "enter", how: "fade", for: 0.75, ease: "bounce" }] },
        {},
        {},
      ],
    });
  await app.screenshot("design-workspace");
  await workspace.selectOption("studio");
  await script.waitFor();
  await app.screenshot("studio-workspace");
  await workspace.selectOption("script");
  await script.getByText("Last.", { exact: true }).click();
  const last = script.getByRole("textbox", { name: "Sentence 3 of scene 2" });
  await last.press("Home");
  await last.press("Backspace");
  await expect
    .poll(() => app.script("demo").parts[0]?.scenes[1])
    .toMatchObject({ steps: [{ say: "First." }, { say: "Next. Last." }] });
  const first = script.getByText("First.", { exact: true });
  await script
    .locator("[data-grip]")
    .last()
    .dragTo(first, { targetPosition: { x: 12, y: 2 } });
  await expect
    .poll(() => app.script("demo").parts[0]?.scenes[1])
    .toMatchObject({ steps: [{ say: "Next. Last." }, { say: "First." }] });
  await button("Play sentence 1 of scene 2").click();
  await button("Play").waitFor();
  await expect.poll(() => button("Replay sentence").isVisible()).toBe(true);
  await timeline.selectOption("collapsed");
  await p.reload();
  await expect.poll(height).toBe(48);
  await expect.poll(() => workspace.inputValue()).toBe("script");
});
