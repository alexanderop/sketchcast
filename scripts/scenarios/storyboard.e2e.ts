import { expect, it } from "vite-plus/test";
import { sketchcast } from "./sketchcast.ts";

it("reorders shots and saves a word-timed camera move, a direction and a protected layer", async () => {
  await using app = await sketchcast({
    demo: {
      title: "Review",
      parts: [
        {
          name: "Example",
          scenes: [
            { type: "statement", text: "A review", say: "First." },
            {
              type: "canvas",
              items: [{ id: "job", is: "rect", text: "Job", x: 0.6, y: 0.4, w: 0.25, h: 0.2 }],
              steps: [{ say: "Follow this job." }],
            },
          ],
        },
      ],
    },
  });
  const p = app.page;
  const button = (name: string) => p.getByRole("button", { name, exact: true });
  const choice = (name: string) => p.getByRole("combobox", { name, exact: true });
  await app.open("demo");
  await button("Skip").click();
  await choice("Workspace").selectOption("storyboard");
  await button("Move shot 02 earlier").click();
  const saved = () => app.script("demo").parts[0]?.scenes[0];
  await expect.poll(saved).toMatchObject({ type: "canvas" });
  const direction = p.getByRole("textbox", { name: "Visual direction 01" });
  await direction.fill("Follow the job");
  await direction.blur();
  await expect.poll(saved).toMatchObject({ intent: "Follow the job" });
  await button("Approve").first().click();
  await expect.poll(saved).toMatchObject({ approved: true });
  await button("Select shot 01").click();
  await button("Edit selected shot").click();
  await choice("Camera target").selectOption("job");
  await choice("Camera cue").selectOption("job");
  await expect
    .poll(saved)
    .toMatchObject({ steps: [{ lens: { target: "job", zoom: 2, cue: "job" } }] });
  await p.getByText("Protect layers from AI edits", { exact: true }).click();
  await p.getByRole("checkbox", { name: "job", exact: true }).check();
  await expect.poll(saved).toMatchObject({ items: [{ locked: true }] });
  await p.getByText("Illustrations", { exact: true }).click();
  await button("Add astronaut illustration").click();
  await choice("State of astronaut-1").selectOption("success");
  await expect
    .poll(saved)
    .toMatchObject({ items: [{ id: "job" }, { art: { kind: "astronaut", state: "success" } }] });
  await p.reload();
  await p.getByText("Illustrations", { exact: true }).click();
  await expect.poll(() => choice("State of astronaut-1").inputValue()).toBe("success");
  await expect.poll(() => choice("Camera cue").inputValue()).toBe("job");
  await choice("Camera target").selectOption("");
  await expect.poll(saved).toMatchObject({ steps: [{ say: "Follow this job." }] });
  await expect.poll(() => JSON.stringify(saved())).not.toContain('"lens"');
});
