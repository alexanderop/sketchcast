import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { Story, TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { CounterMessage, DelayReset, EffectCounter } from "./EffectCounter.ts";

const addOne = HtmlLocator.role("button", { name: "+1" });
const reset = HtmlLocator.role("button", { name: "Reset in 1 second" });
const count = HtmlLocator.role("status", { name: "Count" });

it.effect("resets one second after the click", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(EffectCounter, {});
    yield* play.click(addOne);
    yield* play.click(reset);
    yield* TestClock.adjust("999 millis");
    yield* play.expect(count).toHaveText("1");
    yield* TestClock.adjust("1 millis");
    yield* play.expect(count).toHaveText("0");
  }).pipe(Effect.provide(TestHost.layer())),
);

it.effect("requests the Command and resets on completion", () =>
  Effect.gen(function* () {
    const story = yield* Story.make(EffectCounter, {});
    story
      .given({ count: 1, resetting: false })
      .send(CounterMessage.ClickedResetAfterDelay())
      .expectExact(DelayReset);
    assert.deepStrictEqual(story.model, { count: 1, resetting: true });

    story.resolve(DelayReset, CounterMessage.CompletedDelayReset());
    assert.deepStrictEqual(story.model, { count: 0, resetting: false });
  }),
);
