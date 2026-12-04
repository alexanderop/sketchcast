import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { TestHost } from "@effect/ui/testing";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { Profile, Profiles, SaveProfile } from "./EffectProfile";

it.effect("shows the failed save in the profile editor", () =>
  Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Profile, {});
    yield* play.click(HtmlLocator.role("button", { name: "Save" }));
    yield* play.expect(HtmlLocator.role("status")).toHaveText("Couldn’t save");
  }).pipe(Effect.provide(SaveProfile.layer), Effect.provideService(Profiles, { save: () => Effect.fail(new Error("Unavailable")) }), Effect.provide(TestHost.layer()))
);
