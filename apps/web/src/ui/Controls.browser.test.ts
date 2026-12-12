import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";
import { render } from "../../test/render.ts";
import { Gallery } from "./Gallery.cases.ts";

it("keeps the form, nested scroll area and menu themed at narrow widths", async () => {
  await page.viewport(390, 844);
  await using screen = await render(Gallery, { props: {} });
  const script = screen.getByRole("region", { name: "Script scenes" }).element();
  const narration = screen.getByRole("textbox", { name: "Narration" }).element();
  expect(getComputedStyle(narration).scrollbarColor).toBe(getComputedStyle(script).scrollbarColor);
  expect(getComputedStyle(narration).scrollbarColor).not.toBe("auto");
  expect(screen.container.scrollWidth).toBeLessThanOrEqual(screen.container.clientWidth);
  const title = screen.getByRole("textbox", { name: "Video title" }).element();
  expect(getComputedStyle(title).borderRadius).toBe("10px");
  expect(getComputedStyle(title).backgroundColor).toBe("rgb(19, 23, 29)");
  const sound = screen.getByRole("checkbox", { name: "Sound effects" });
  await sound.click();
  await expect.element(sound).toBeChecked();
  const volume = screen.getByRole("slider", { name: "Music volume" });
  (volume.element() as HTMLElement).focus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(volume).toHaveValue("41");
  const captions = screen.getByRole("switch", { name: "Captions" });
  await captions.click();
  await expect.element(captions).toHaveAttribute("aria-checked", "false");
  await screen.getByRole("button", { name: "9:16 Short" }).click();
  await expect
    .element(screen.getByRole("button", { name: "16:9", exact: true }))
    .toHaveAttribute("aria-pressed", "false");
  const trigger = screen.getByRole("button", { name: "Scene actions" });
  await trigger.click();
  await expect.element(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(trigger).toHaveFocus();
  await trigger.click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  expect(screen.model()?.action).toBe("Duplicate");
});
