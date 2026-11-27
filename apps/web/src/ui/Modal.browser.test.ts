import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../../test/render.ts";
import { Gallery } from "./Gallery.cases.ts";

describe("Modal in Chromium", () => {
  it("opens with focus on the autofocus field, and closes on Escape", async () => {
    await using screen = await render(Gallery, { props: {} });
    const opener = screen.getByRole("button", { name: "+ New video" });

    await opener.click();
    const dialog = page.getByRole("dialog", { name: "What is the video about?" });
    // The kit's <dialog> is an empty box at the corner, so `toBeVisible` is asked of its content.
    await expect.element(dialog).toBeInTheDocument();
    await expect.element(page.getByRole("textbox", { name: "The idea" })).toBeVisible();
    await expect.element(page.getByRole("textbox", { name: "The idea" })).toHaveFocus();

    await userEvent.keyboard("{Escape}");
    await expect.element(dialog).not.toBeInTheDocument();
    expect(screen.model()?.modal).toBe(false);
    await expect.element(opener).toHaveFocus();
  });

  it("closes on a press outside the panel, and from the caller's own button", async () => {
    await using screen = await render(Gallery, { props: {} });
    const dialog = page.getByRole("dialog", { name: "What is the video about?" });

    await screen.getByRole("button", { name: "+ New video" }).click();
    await expect.element(dialog).toBeInTheDocument();
    await userEvent.click(document.body, { position: { x: 5, y: 5 } });
    await expect.element(dialog).not.toBeInTheDocument();

    await screen.getByRole("button", { name: "+ New video" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect.element(dialog).not.toBeInTheDocument();
  });
});
