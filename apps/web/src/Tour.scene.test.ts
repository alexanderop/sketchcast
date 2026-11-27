import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { Positioning } from "@effect/ui-kit";

import { positionOf, ShowTourStep, Tour, TourEvents, type TourStep } from "./Tour.ts";

const steps: ReadonlyArray<TourStep> = [
  { id: "one", target: "one", title: "First", body: "The first.", side: "bottom", align: "center" },
  { id: "two", target: "two", title: "Second", body: "The second.", side: "top", align: "start" },
];

const card = (title: string) => HtmlLocator.role("dialog", { name: `Tour: ${title}` });
const next = HtmlLocator.role("button", { name: "Next" });

const showing = (step: TourStep) =>
  ShowTourStep({ position: positionOf(step), target: step.target });
describe("Tour", () => {
  it.effect("shows nothing while closed", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Tour, { steps, open: false });
      s.expect(HtmlLocator.role("dialog")).toBeAbsent();
    }),
  );

  it.effect("shows the step, where it is in the tour, and the way on", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Tour, { steps, open: true });
      s.expectMount(showing(steps[0]!))
        .expect(card("First"))
        .toExist()
        .expect(Locator.text("1 of 2"))
        .toExist()
        .expect(Locator.text("The first."))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Back" }))
        .toBeAbsent()
        .click(next)
        .expectMount(showing(steps[1]!))
        .expect(card("Second"))
        .toExist()
        .expect(HtmlLocator.role("button", { name: "Back" }))
        .toExist()
        .click(HtmlLocator.role("button", { name: "Done" }))
        .emitted(TourEvents.RequestedClose({ finished: true }));
    }),
  );

  it.effect("skips from its button", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Tour, { steps, open: true });
      s.expectMount(showing(steps[0]!))
        .click(HtmlLocator.role("button", { name: "Skip" }))
        .emitted(TourEvents.RequestedClose({ finished: false }));
    }),
  );

  it.effect("takes the keys before the editor does, but not from a field", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Tour, { steps, open: true });
      s.expectMount(showing(steps[0]!))
        .fireDocument("keydown", { key: "ArrowRight", editable: true })
        .expectIgnored()
        .fireDocument("keydown", { key: "ArrowRight" })
        .expectDefaultPrevented()
        .expectMount(showing(steps[1]!))
        .expect(card("Second"))
        .toExist()
        .fireDocument("keydown", { key: "Escape" })
        .emitted(TourEvents.RequestedClose({ finished: false }));
    }),
  );

  it.effect("leaves Enter to the card's buttons while one has the focus", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Tour, { steps, open: true });
      s.expectMount(showing(steps[0]!))
        .fire(card("First"), "focusin", { within: false })
        .fireDocument("keydown", { key: "Enter" })
        .expectIgnored()
        .expect(card("First"))
        .toExist()
        .fire(card("First"), "focusout", { within: false, disabled: false })
        .fireDocument("keydown", { key: "Enter" })
        .expectDefaultPrevented()
        .expectMount(showing(steps[1]!))
        .expect(card("Second"))
        .toExist();
    }),
  );

  it.effect("names the side it ended up on", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Tour, { steps, open: true });
      const placement: Positioning.Placement = {
        side: "top",
        align: "center",
        anchorHidden: false,
        arrowUncentered: false,
      };
      s.expectMount(showing(steps[0]!))
        .mounted(ShowTourStep, placement)
        .expect(Locator.attr("data-side", "top"))
        .toHaveAttribute("data-align", "center");
    }),
  );
});
