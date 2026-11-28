import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { blocks, board, timing } from "./Layers.cases.ts";
import { layersOf } from "./Layers.logic.ts";
import { Layers, LayersEvents } from "./Layers.ts";

const row = (name: RegExp) => HtmlLocator.role("button", { name });
const eye = (id: string) => HtmlLocator.role("button", { name: `Show ${id}` });

const seekOf = (id: string) => {
  const show = layersOf(board, timing, 11, undefined).find((each) => each.id === id)?.show;
  return show?._tag === "Seek" ? show.time : -1;
};

describe("Layers", () => {
  it.effect("names every row with its kind and when it is on, and marks the selected one", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Layers, {
        scene: board,
        time: 11,
        timing,
        picked: "item:big:text",
      });
      s.expect(row(/^rect small, Draft, from the start · swapped out: sentence 2$/))
        .toExist()
        .expect(
          row(
            /^rect big, Video, swapped in: sentence 2 · leaves: sentence 3, not on the picture now$/,
          ),
        )
        .toHaveAttribute("aria-current", "true")
        .expect(Locator.attr("data-layer", "big"))
        .toHaveAttribute("class", "on off")
        .expect(Locator.attr("data-layer", "new"))
        .toHaveAttribute("class", "off");
    }),
  );

  it.effect("asks for the thing of a row to be selected, also one that is hidden", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Layers, { scene: board, time: 11, timing });
      s.click(row(/^rect big/))
        .emitted(LayersEvents.Picked({ place: "item:big" }))
        .click(row(/^text old/))
        .emitted(LayersEvents.Picked({ place: "item:old" }));
    }),
  );

  it.effect("asks to show a hidden thing where it is seen, and only selects one already seen", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Layers, { scene: board, time: 11, timing });
      s.click(eye("big"))
        .emitted(LayersEvents.RequestedShow({ place: "item:big", time: seekOf("big") }))
        .click(eye("small"))
        .emitted(LayersEvents.Picked({ place: "item:small" }));
    }),
  );

  it.effect("says why an eye cannot show anything, and does nothing", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Layers, { scene: blocks, time: 15 });
      s.expect(eye("old"))
        .toHaveAttributes({ "aria-disabled": "true", title: "The picture is not built yet." })
        .click(eye("old"))
        .expectNone();
    }),
  );
});
