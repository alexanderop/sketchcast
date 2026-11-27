import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { DropOverlay, DropOverlayEvents, DropOverlayMessage } from "./DropOverlay.ts";

const png = new File(["png"], "release.png", { type: "image/png" });
const text = new File(["hello"], "notes.txt", { type: "text/plain" });
const status = HtmlLocator.role("status");
const entered = (type: string) => DropOverlayMessage.EnteredWindow({ type });

describe("DropOverlay", () => {
  it.effect("shows only while a file is dragged over the window", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DropOverlay, { sceneType: "shot", scene: 3 });
      assert.deepStrictEqual(s.subscriptions, ["WatchDrags"]);
      s.expect(status)
        .toBeAbsent()
        .subscription("WatchDrags", entered("image/png"))
        .expect(status)
        .toHaveText("Drop to use it in scene 3")
        // Crossing into a child element enters before it leaves the parent.
        .subscription("WatchDrags", entered("image/png"))
        .subscription("WatchDrags", DropOverlayMessage.LeftWindow())
        .expect(status)
        .toExist()
        .subscription("WatchDrags", DropOverlayMessage.LeftWindow())
        .expect(status)
        .toBeAbsent();
    }),
  );

  it.effect("goes away when the file is let go anywhere", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DropOverlay, { sceneType: "shot", scene: 3 });
      s.subscription("WatchDrags", entered("image/png"))
        .subscription("WatchDrags", entered("image/png"))
        .subscription("WatchDrags", DropOverlayMessage.EndedDrag())
        .expect(status)
        .toBeAbsent();
    }),
  );

  it.effect("says where a dragged picture goes, and hands it over on the drop", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DropOverlay, { sceneType: "shot", scene: 3 });
      s.subscription("WatchDrags", entered("image/png"))
        .drop(status, { files: [png] })
        .emitted(DropOverlayEvents.Chose({ file: png }))
        .expect(status)
        .toBeAbsent();
    }),
  );

  it.effect("refuses a file the scene cannot show", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DropOverlay, { sceneType: "shot", scene: 3 });
      s.subscription("WatchDrags", entered("text/plain"))
        .expect(status)
        .toHaveText("A screenshot scene takes a PNG, JPG or WebP picture")
        .expect(status)
        .toHaveAttribute("class", "quiet")
        .drop(status, { files: [text] })
        .emitted(
          DropOverlayEvents.Rejected({
            reason: "A screenshot scene takes a PNG, JPG or WebP picture",
          }),
        );
    }),
  );

  it.effect("asks for a screenshot or clip scene, and does nothing on the drop", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(DropOverlay, { sceneType: "code", scene: 2 });
      s.subscription("WatchDrags", entered("image/png"))
        .expect(status)
        .toHaveText("Scene 2 is a code scene: select a screenshot or a clip scene first")
        .drop(status, { files: [png] });
      assert.deepStrictEqual(s.current.emitted, []);
      s.expect(Locator.text("Scene 2")).toBeAbsent();
    }),
  );
});
