import { Tooltip, TooltipEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import type { Step } from "./domain/Steps.ts";
import { Steps, StepsEvents } from "./Steps.ts";

const step = (id: Step["id"], fields: Partial<Step> = {}): Step => ({
  id,
  label: id,
  detail: "",
  says: "",
  action: `Run ${id}`,
  done: false,
  next: false,
  blocked: false,
  ...fields,
});

const steps: ReadonlyArray<Step> = [
  step("voice", { label: "Voice", detail: "34/34", says: "34 of 34 voiced", done: true }),
  step("record", { label: "Record", detail: "12/34", says: "12 of 34 recorded", next: true }),
  step("render", { label: "Render", blocked: true }),
  step("export", { label: "Export" }),
];

const record = HtmlLocator.role("button", { name: /^Record/ });

describe("Steps", () => {
  it.effect("names each step for a screen reader and marks the next one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Steps, { steps, busy: false, language: "en" });
      s.expect(HtmlLocator.role("button", { name: "Voice, 34 of 34 voiced, done" }))
        .toExist()
        .expect(record)
        .toHaveAttributes({ "aria-current": "step", class: "btn solid" })
        .expect(HtmlLocator.role("button", { name: "Render" }))
        .toBeDisabled()
        .expect(Locator.text("✓"))
        .toExist();
    }),
  );

  it.effect("says done and next step in the editor's language", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Steps, { steps, busy: false, language: "de" });
      s.expect(HtmlLocator.role("list", { name: "Schritte" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Voice, 34 of 34 voiced, fertig" }))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Record, 12 of 34 recorded, nächster Schritt" }))
        .toExist();
    }),
  );

  it.effect("asks the owner to run the step that was clicked", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Steps, { steps, busy: false, language: "en" });
      s.click(record).emitted(StepsEvents.Chose({ id: "record" }));
    }),
  );

  it.effect("waits while a job runs", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Steps, { steps, busy: true, language: "en" });
      s.expect(record)
        .toBeDisabled()
        .expect(HtmlLocator.role("list", { name: "Steps" }))
        .toHaveAttribute("class", "busy");
    }),
  );

  it.effect("shows a step's tooltip while it is open, and closes it when asked", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Steps, { steps, busy: false, language: "en" });
      const tip = HtmlLocator.role("tooltip");
      s.expect(tip)
        .toBeAbsent()
        .childEmit(Tooltip, "record", TooltipEvents.RequestedOpen())
        .expect(tip)
        .toHaveText("Run record")
        .expect(record)
        .toHaveAttribute("aria-describedby", /.+/)
        .childEmit(Tooltip, "record", TooltipEvents.RequestedClose())
        .expect(tip)
        .toBeAbsent();
    }),
  );
});
