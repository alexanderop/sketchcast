import { Story } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { Tour, TourEvents, TourMessage, type TourStep } from "./Tour.ts";

const step = (id: string): TourStep => ({
  id,
  target: id,
  title: id,
  body: `The ${id}.`,
  side: "bottom",
  align: "center",
});
const steps = [step("one"), step("two"), step("three")];

const KEYS = '@effect/ui/html/document:"keydown","capture"';

describe("Tour", () => {
  it.effect("goes forward and back, and Done on the last step asks to close it as seen", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Tour, { steps, open: true });
      s.send(TourMessage.ClickedNext()).send(TourMessage.ClickedNext());
      assert.strictEqual(s.model.index, 2);
      s.send(TourMessage.ClickedBack());
      assert.strictEqual(s.model.index, 1);
      s.send(TourMessage.ClickedNext())
        .send(TourMessage.ClickedNext())
        .emitted(TourEvents.RequestedClose({ finished: true }));
      assert.strictEqual(s.model.index, 2);
    }),
  );

  it.effect("stays on the first step on Back", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Tour, { steps, open: true });
      s.send(TourMessage.ClickedBack());
      assert.strictEqual(s.model.index, 0);
    }),
  );

  it.effect("asks to close it unseen on Skip and on Escape", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Tour, { steps, open: true });
      s.send(TourMessage.ClickedSkip())
        .emitted(TourEvents.RequestedClose({ finished: false }))
        .send(TourMessage.PressedKey({ key: "Escape" }))
        .emitted(TourEvents.RequestedClose({ finished: false }));
    }),
  );

  it.effect("moves by the arrow keys and Enter", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Tour, { steps, open: true });
      s.send(TourMessage.PressedKey({ key: "ArrowRight" })).send(
        TourMessage.PressedKey({ key: "Enter" }),
      );
      assert.strictEqual(s.model.index, 2);
      s.send(TourMessage.PressedKey({ key: "ArrowLeft" }));
      assert.strictEqual(s.model.index, 1);
    }),
  );

  it.effect("listens for keys while open, and starts over once closed", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Tour, { steps, open: true });
      assert.deepStrictEqual(s.subscriptions, [KEYS]);
      s.send(TourMessage.ClickedNext()).props({ steps, open: false });
      assert.deepStrictEqual(s.subscriptions, ["closed"]);
      s.subscription("closed", TourMessage.ClosedTour()).props({ steps, open: true });
      assert.strictEqual(s.model.index, 0);
    }),
  );

  it.effect("keeps to the last step when the owner takes steps away", () =>
    Effect.gen(function* () {
      const s = yield* Story.make(Tour, { steps, open: true });
      s.send(TourMessage.ClickedNext())
        .send(TourMessage.ClickedNext())
        .props({ steps: steps.slice(0, 2), open: true })
        .send(TourMessage.ClickedBack());
      assert.strictEqual(s.model.index, 0);
    }),
  );
});
