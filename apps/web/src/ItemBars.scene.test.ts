import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { stage } from "./ItemBars.cases.ts";
import { retimeEdge } from "./ItemBars.logic.ts";
import {
  FollowBars,
  ItemBars,
  ItemBarsEvents,
  ItemBarsMessage,
  TrackItemDrag,
  type ItemBarsProps,
} from "./ItemBars.ts";
import { board, timing } from "./Layers.cases.ts";

const PX = 20;
const props: ItemBarsProps = { scene: stage, index: 4, timing, scale: PX };

const started = (fields: Partial<ItemBarsProps> = {}) =>
  Effect.map(HtmlScene.make(ItemBars, { ...props, ...fields }), (s) =>
    s
      .expectMount(FollowBars({ picked: fields.picked ?? "" }))
      .expectMount(TrackItemDrag({ scale: PX, starts: timing.starts, end: timing.end })),
  );

const nothingEmitted = ({ emitted }: { readonly emitted: ReadonlyArray<unknown> }) => {
  if (emitted.length !== 0) throw new Error(`expected no event, got ${JSON.stringify(emitted)}`);
};

const bar = (name: string) => HtmlLocator.role("button", { name });

describe("ItemBars", () => {
  it.effect("draws a bar per thing where it is on, named by when, and marks the picked one", () =>
    Effect.gen(function* () {
      const s = yield* started({ picked: "item:word:text" });
      // The scene starts 10 s in; the word comes in half a second into the second sentence.
      s.expect(bar("box: on from sentence 1 to sentence 3 at 1.00 s"))
        .toHaveAttribute("aria-pressed", "false")
        .expect(bar("word: on from sentence 2 at 0.50 s to the end"))
        .toHaveAttribute("aria-pressed", "true")
        .expect(Locator.attr("data-bar", "word"))
        .toHaveStyle({ left: `${14.5 * PX}px`, top: "18px" })
        .expect(Locator.attr("data-bar", "dot"))
        .toHaveStyle({ left: `${18 * PX}px`, top: "34px" });
    }),
  );

  it.effect("a click on a bar asks for its thing to be selected", () =>
    Effect.gen(function* () {
      const s = yield* started();
      s.click(bar("dot: on from sentence 3 to the end")).emitted(
        ItemBarsEvents.Picked({ place: "item:dot" }),
      );
    }),
  );

  it.effect("an end let go elsewhere asks for the scene with its move there", () =>
    Effect.gen(function* () {
      const s = yield* started();
      s.mounted(
        TrackItemDrag,
        ItemBarsMessage.DroppedEdge({ id: "word", side: "in", span: 0, seconds: 18.6 }),
      )
        .emitted(
          ItemBarsEvents.RequestedChange({
            scene: 4,
            data: retimeEdge(stage, timing, "word", "in", 0, 18.6),
          }),
        )
        // An end only clicked selects its thing.
        .mounted(TrackItemDrag, ItemBarsMessage.ClickedBar({ id: "box" }))
        .emitted(ItemBarsEvents.Picked({ place: "item:box" }));
    }),
  );

  it.effect("an end let go where it already was asks for nothing", () =>
    Effect.gen(function* () {
      const s = yield* started();
      s.mounted(
        TrackItemDrag,
        ItemBarsMessage.DroppedEdge({ id: "word", side: "out", span: 0, seconds: 22 }),
      ).check(nothingEmitted);
    }),
  );

  it.effect("gives both ends of a swap the key of its move, so they are dragged together", () =>
    Effect.gen(function* () {
      const s = yield* started({ scene: board });
      const end = (id: string, side: string) =>
        Locator.inside(Locator.attr("data-bar", id), Locator.attr("data-side", side));
      s.expect(end("small", "out"))
        .toHaveAttribute("data-key", "1-0")
        .expect(end("big", "in"))
        .toHaveAttribute("data-key", "1-0")
        .expect(end("big", "out"))
        .toHaveAttribute("data-key", "2-1");
    }),
  );
});
