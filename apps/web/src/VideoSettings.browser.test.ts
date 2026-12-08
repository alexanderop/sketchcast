import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { videoOf } from "../test/fixtures";
import { render } from "../test/render.ts";
import { draftOf } from "./domain/Draft.ts";
import { VideoSettings, VideoSettingsEvents, type VideoSettingsProps } from "./VideoSettings.ts";

const draft = draftOf(videoOf(2).state.video);
const settingsOf = (open: boolean): VideoSettingsProps => ({
  draft,
  name: "fixture",
  shots: [],
  blocked: false,
  thumbnail: "",
  short: "",
  open,
});

describe("VideoSettings in Chromium", () => {
  it("asks to open from the gear, asks to close on Escape, and puts the focus back on the gear", async () => {
    await using screen = await render(VideoSettings, { props: settingsOf(false) });
    const gear = screen.getByRole("button", { name: "Video settings" });

    await userEvent.click(gear);
    expect(screen.emitted).toEqual([VideoSettingsEvents.RequestedOpen()]);
    await screen.rerender(settingsOf(true));
    await userEvent.click(page.getByRole("textbox", { name: "Word" }));

    await userEvent.keyboard("{Escape}");
    expect(screen.emitted.at(-1)).toEqual(VideoSettingsEvents.RequestedClose());
    await screen.rerender(settingsOf(false));

    await expect.element(page.getByRole("textbox", { name: "Word" })).not.toBeInTheDocument();
    await expect.element(gear).toHaveFocus();
  });

  it("asks to close on a click outside it", async () => {
    await using screen = await render(VideoSettings, { props: settingsOf(true) });
    await expect.element(page.getByRole("textbox", { name: "Word" })).toBeVisible();

    await userEvent.click(page.elementLocator(document.body), { position: { x: 1, y: 1 } });

    expect(screen.emitted).toEqual([VideoSettingsEvents.RequestedClose()]);
  });

  it("sends the draft with a word the AI voice says wrong", async () => {
    await using screen = await render(VideoSettings, { props: settingsOf(true) });

    await userEvent.fill(page.getByRole("textbox", { name: "Word" }), "WebMCP");
    await userEvent.fill(page.getByRole("textbox", { name: "How to say it" }), "web M C P");
    await userEvent.click(page.getByRole("button", { name: "add" }));

    expect(screen.emitted).toEqual([
      VideoSettingsEvents.RequestedChange({
        draft: { ...draft, pronounce: { WebMCP: "web M C P" } },
      }),
    ]);
  });

  it("shows the target length field whole and sends what is typed key by key", async () => {
    await using screen = await render(VideoSettings, { props: settingsOf(true) });
    const field = page.getByRole("spinbutton", { name: "Target length (seconds)" });
    await expect.element(field).toBeVisible();
    await expect.element(field).toHaveValue(null);

    const box = field.element().getBoundingClientRect();
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(window.innerWidth);
    expect(box.bottom).toBeLessThanOrEqual(window.innerHeight);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    const sent = (targetSeconds: number) =>
      VideoSettingsEvents.RequestedChange({ draft: { ...draft, targetSeconds } });
    await userEvent.click(field);
    await userEvent.keyboard("9");
    expect(screen.emitted.at(-1)).toEqual(sent(9));
    await screen.rerender({ ...settingsOf(true), draft: { ...draft, targetSeconds: 9 } });
    await userEvent.keyboard("0");
    expect(screen.emitted.at(-1)).toEqual(sent(90));
  });
});
