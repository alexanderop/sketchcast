import { execFileSync } from "node:child_process";
import { expect, it } from "vite-plus/test";
import { sketchcast } from "./sketchcast.ts";
it("creates, records and exports a manual video with AI unavailable", async () => {
  await using app = await sketchcast({}, true);
  const p = app.page;

  await p.goto("http://localhost:4292");
  await p
    .getByRole("button", { name: /New video/ })
    .first()
    .click();
  await p.getByLabel("The idea").fill("Manual journey");
  await p.getByRole("button", { name: "Start blank" }).click();
  await p.getByRole("button", { name: "Skip", exact: true }).click();
  expect(app.script("manual-journey").parts[0]?.scenes).toEqual([]);
  await p.getByRole("button", { name: "+ Scene", exact: true }).click();
  await p.getByRole("button", { name: /^Code A few/ }).click();
  await expect.poll(() => app.script("manual-journey").parts[0]?.scenes.length).toBe(1);
  await p.getByRole("button", { name: "+ Scene", exact: true }).click();
  await p.getByRole("button", { name: /^Diagram Hand/ }).click();
  await p.getByRole("button", { name: "Inspector panel" }).click();
  await p.getByLabel("Node text").first().fill("Browser");
  await p.getByRole("button", { name: "Move scene up" }).last().click();
  await expect
    .poll(() => app.script("manual-journey").parts[0]?.scenes[0])
    .toMatchObject({ type: "sketch", rows: [[{ text: "Browser" }, { text: "Second" }]] });
  await p.getByRole("tab", { name: "Media", exact: true }).click();
  const choose = p.waitForEvent("filechooser");
  await p.getByRole("button", { name: "Add files" }).press("Enter");
  await (
    await choose
  ).setFiles(new URL("../../videos/showcase/shots/editor.png", import.meta.url).pathname);
  await p.getByRole("button", { name: "editor.png", exact: true }).waitFor();
  await p.reload();
  await p.getByRole("button", { name: /^Record voice,/ }).click();
  const recordSentence = async () => {
    await p.getByRole("dialog", { name: /Record part/ }).waitFor();
    await p.keyboard.press("Space");
    await p
      .getByText(/REC 1\./)
      .first()
      .waitFor();
    await p.keyboard.press("Space");
    await p.getByRole("button", { name: /Keep, next sentence/ }).waitFor();
    await p.keyboard.press("Enter");
    const dialog = p.getByRole("dialog", { name: /Record part/ });
    await expect.poll(() => dialog.getByRole("combobox").first().inputValue()).toBe("1");
    await p.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  await recordSentence();
  await app.open("manual-journey?scene=1");
  await expect
    .poll(() => p.getByRole("button", { name: "Inspector panel" }).getAttribute("aria-pressed"))
    .toBe("true");
  await p.getByRole("tab", { name: "Inspector", exact: true }).press("Enter");
  await p.getByRole("textbox", { name: "Sentence 1", exact: true }).fill("Follow the arrow.");
  await expect
    .poll(() => app.script("manual-journey").parts[0]?.scenes[0])
    .toMatchObject({
      steps: [{ say: "Follow the arrow.", recordingText: "Say what the diagram shows." }],
    });
  const voice = p.getByRole("button", { name: /^Voice of sentence 1/ });
  await voice.press("Enter");
  await p.getByText("The sentence was edited.", { exact: false }).waitFor();
  await p.getByRole("button", { name: "Leave sentence silent" }).press("Enter");
  await expect
    .poll(() => app.script("manual-journey").parts[0]?.scenes[0])
    .toMatchObject({ steps: [{ silent: true }] });
  await p.getByRole("button", { name: "Restore narration" }).press("Enter");
  await expect
    .poll(() => app.script("manual-journey").parts[0]?.scenes[0])
    .toMatchObject({ steps: [{ silent: false }] });
  await p.getByRole("button", { name: "Record part 1 again" }).press("Enter");
  await recordSentence();
  await expect
    .poll(() => p.getByText("The sentence was edited.", { exact: false }).count())
    .toBe(0);
  await expect.poll(() => voice.getAttribute("aria-label")).toMatch(/recording/i);
  const down = p.waitForEvent("download", { timeout: 180000 });
  await p.getByRole("button", { name: /^Export,/ }).press("Enter");
  const file = await down;
  expect(file.suggestedFilename()).toBe("Manual journey.mp4");
  const path = await file.path();
  expect(
    path &&
      execFileSync(
        "ffprobe",
        ["-v", "error", "-show_entries", "stream=codec_type", "-of", "csv=p=0", path],
        { encoding: "utf8" },
      ),
  ).toContain("video");
}, 180000);
