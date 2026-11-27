// The kit's FileDrop runs for real here: a drop goes through its type check, then through ours.
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { TestHost } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { SHOT_TYPES } from "./drop.logic.ts";
import { FileDrop, FileDropEvents } from "./FileDrop.ts";

const shot = {
  scene: "shot",
  accept: SHOT_TYPES,
  label: "Drop a screenshot, or click to pick one",
  types: "PNG, JPG, WebP",
} as const;
const zone = HtmlLocator.role("button", { name: /^Drop a screenshot/ });
const png = new File(["x"], "shot.png", { type: "image/png" });
const file = (name: string, type: string) => new File(["x"], name, { type });

describe("FileDrop with the kit running", () => {
  it.effect("takes a dropped file and refuses one of the wrong kind", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(FileDrop, shot);
      yield* play.drop(zone, { files: [png] });
      const pdf = file("notes.pdf", "application/pdf");
      yield* play.drop(zone, { files: [pdf] });
      assert.deepStrictEqual(play.root.emitted, [
        FileDropEvents.Chose({ file: png }),
        FileDropEvents.Rejected({ reason: "A screenshot scene takes a PNG, JPG or WebP picture" }),
      ]);
    }).pipe(Effect.provide(TestHost.layer())),
  );
});
