import { describe, expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { render } from "../test/render.ts";
import type { Step } from "./domain/Steps.ts";
import { Steps, StepsEvents } from "./Steps.ts";

const step = (id: Step["id"], label: string, fields: Partial<Step> = {}): Step => ({
  id,
  label,
  detail: "",
  says: "",
  action: `Run ${label}`,
  done: false,
  next: false,
  blocked: false,
  ...fields,
});

const steps = [step("voice", "Voice", { done: true }), step("record", "Record", { next: true })];

describe("Steps in Chromium", () => {
  it("shows a step's tooltip on hover and hides it when the pointer leaves", async () => {
    await using screen = await render(Steps, { props: { steps, busy: false, language: "en" } });
    const record = screen.getByRole("button", { name: /^Record/ });

    await userEvent.hover(record);
    await expect.element(page.getByRole("tooltip")).toHaveTextContent("Run Record");

    await userEvent.unhover(record);
    await expect.element(page.getByRole("tooltip")).not.toBeInTheDocument();
  });

  it("asks its owner to run the clicked step", async () => {
    await using screen = await render(Steps, { props: { steps, busy: false, language: "en" } });
    await screen.getByRole("button", { name: /^Voice/ }).click();
    expect(screen.emitted).toEqual([StepsEvents.Chose({ id: "voice" })]);
  });

  it("takes new props from its owner", async () => {
    await using screen = await render(Steps, { props: { steps, busy: false, language: "en" } });
    await screen.rerender({ steps, busy: true, language: "en" });
    await expect.element(screen.getByRole("button", { name: /^Record/ })).toBeDisabled();
  });
});
