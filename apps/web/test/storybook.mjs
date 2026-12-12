// Run with pnpm storybook:test against a running local Storybook.
// Check every CSF entry, including multiple mounts on one Docs page.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://127.0.0.1:6006";
const index = await fetch(base + "/index.json");
assert.ok(index.ok, "Start Storybook with pnpm ui");
const { entries } = await index.json();
const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
try {
  const page = await browser.newPage({
    colorScheme: "light",
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.text().includes("Another root is already mounted")) errors.push(message.text());
  });
  for (const { id, type } of Object.values(entries)) {
    await page.goto(base + "/iframe.html?id=" + id + "&viewMode=" + type);
    try {
      const root = type === "docs" ? page.frameLocator("iframe").first() : page;
      await root.locator(".sc-example[data-ready]").first().waitFor({ state: "attached" });
    } catch (error) {
      throw new Error(
        id + " did not mount. " + (await page.locator("body").innerText()).slice(0, 320),
        { cause: error },
      );
    }
    if (id === "editor-timeline--selected") {
      const tracks = page.locator('[data-c="Timeline"] .scroller');
      assert.ok(
        await tracks.evaluate((node) => node.clientHeight >= 212),
        "Timeline needs a sized dock",
      );
      await page.getByText("1 · What we build").first().waitFor();
    }
    if (id === "components-scroll-area--long-script") {
      const area = page.getByRole("region", { name: "Script scenes" });
      assert.equal(
        await area.evaluate((node) => getComputedStyle(node).scrollbarColor),
        "rgb(108, 118, 134) rgb(16, 20, 26)",
      );
      // Chromium normally hides scrollbars in headless mode. Inspect the painted gutter
      // as well as the computed style so a light native track cannot silently return.
      const png = await area.screenshot();
      const colors = await page.evaluate(async (data) => {
        const image = new Image();
        image.src = "data:image/png;base64," + data;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        const gutter = ctx.getImageData(image.width - 6, 0, 1, image.height).data;
        const reds = Array.from(gutter).filter((_, i) => i % 4 === 0);
        return { darkest: Math.min(...reds), lightest: Math.max(...reds) };
      }, png.toString("base64"));
      assert.deepEqual(
        colors,
        { darkest: 16, lightest: 108 },
        "Expected the dark track and grey thumb",
      );
      await area.press("PageDown");
      await page.waitForFunction(() => document.querySelector(".ui-scroll")?.scrollTop > 0);
    }
    if (id === "components-actions--dropdown-menu") {
      await page.waitForFunction(
        () =>
          document.getElementById("storybook-root")?.dataset.menuTest === "passed" &&
          document.activeElement?.textContent === "Scene actions" &&
          document.activeElement?.getAttribute("aria-expanded") === "false",
      );
    }
    if (id === "components-fields--switch") {
      const toggle = page.getByRole("switch", { name: "Captions" });
      await toggle.press("Space");
      await page.getByRole("switch", { checked: true }).waitFor();
    }
  }
  await page.goto(base + "/?path=/story/components-button--default");
  const frame = page.frameLocator("#storybook-preview-iframe");
  const current = frame.locator(".sc-example[data-ready]");
  const previous = await current.elementHandle();
  await page.locator("#control-label").fill("Publish");
  await frame.getByRole("button", { name: "Publish" }).waitFor();
  await page.locator("#control-variant").selectOption({ label: "solid" });
  await current.locator("button.solid").waitFor();
  await page.locator('label[for="control-disabled"]').click();
  await current.locator("button:disabled").waitFor();
  assert.ok(
    await previous.evaluate((node) => !node.isConnected && !node.childElementCount),
    "The old Effect UI mount must be released",
  );
  const last = await current.elementHandle();
  await page.locator('[data-item-id="components-button--compact"]').click();
  await frame.getByRole("button", { name: "Cancel" }).waitFor();
  assert.ok(
    await last.evaluate((node) => !node.isConnected && !node.childElementCount),
    "Switching stories must release the old mount",
  );
  assert.deepEqual(errors, []);
  console.log(
    Object.keys(entries).length +
      " entries mounted. Controls, cleanup and keyboard interactions passed.",
  );
} finally {
  await browser.close();
}
