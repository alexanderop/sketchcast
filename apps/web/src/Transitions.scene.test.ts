import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { board, card } from "./Transitions.cases.ts";
import { applyCard } from "./Transitions.logic.ts";
import { CarryCards, Transitions, TransitionsEvents } from "./Transitions.ts";

const button = (name: string) => HtmlLocator.role("button", { name });

describe("Transitions", () => {
  it.effect("marks the cards that are on, and a card can be dragged where it goes", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Transitions, {
        scene: board,
        index: 2,
        step: 1,
        picked: "item:word:text",
      });
      s.expect(button("push, between scenes"))
        .toHaveAttribute("aria-pressed", "true")
        .expect(button("type, in"))
        .toHaveAttribute("aria-pressed", "true")
        .expect(button("fade, in"))
        .toHaveAttribute("aria-pressed", "false")
        .expect(button("fade, in"))
        .toHaveAttribute("data-drag", "in")
        .expectMount(CarryCards());
    }),
  );

  it.effect("says a way out goes where the thing has come in, not before it", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Transitions, {
        scene: board,
        index: 2,
        step: 0,
        picked: "item:word:text",
      });
      s.expectMount(CarryCards())
        .expect(
          Locator.text(
            "It leaves in sentence 2, once it has come in. The card that is on takes it away again.",
          ),
        )
        .toExist()
        .click(button("fade, out"))
        .emitted(
          TransitionsEvents.RequestedChange({
            scene: applyCard(board, 2, "item:word:text", "out", "fade", 0),
          }),
        );
    }),
  );

  it.effect("asks for the scene with the picked card on it", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Transitions, {
        scene: board,
        index: 2,
        step: 1,
        picked: "item:box",
      });
      s.expectMount(CarryCards())
        .click(button("fade, out"))
        .emitted(
          TransitionsEvents.RequestedChange({
            scene: applyCard(board, 2, "item:box", "out", "fade", 1),
          }),
        )
        .click(button("dissolve, between scenes"))
        .emitted(
          TransitionsEvents.RequestedChange({
            scene: applyCard(board, 2, "item:box", "scene", "dissolve", 1),
          }),
        );
    }),
  );

  it.effect("says why a card cannot be picked, and it cannot be clicked", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Transitions, { scene: card, index: 0, step: 0 });
      s.expectMount(CarryCards())
        .expect(button("fade, between scenes"))
        .toHaveAttribute("aria-disabled", "true")
        .expect(button("fade, between scenes"))
        .toHaveAttribute("disabled", "")
        .expect(button("fade, in"))
        .toHaveAttribute("title", "For the things of a blocks scene or a whiteboard.")
        .expectNone();
    }),
  );
});
