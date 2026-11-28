import { FileDrop as KitFileDrop, FileDropEvents as KitFileDropEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { MAX_BYTES } from "./drop.logic.ts";
import { board, card, files, full, shot } from "./Media.cases.ts";
import { applyFile, placePicture, takesOf } from "./Media.logic.ts";
import { CarryMedia, Media, MediaEvents } from "./Media.ts";

const button = (name: string) => HtmlLocator.role("button", { name });
const file = (name: string, type: string, size?: number) => {
  const made = new File(["x"], name, { type });
  if (size !== undefined) Object.defineProperty(made, "size", { value: size });
  return made;
};

describe("Media", () => {
  it.effect("shows the pictures and the recordings, and marks what the scene uses", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Media, { ...files, scene: board });
      s.expectMount(CarryMedia())
        .expect(Locator.text("Pictures"))
        .toExist()
        .expect(Locator.text("Recordings"))
        .toExist()
        .expect(Locator.attr("src", "/media/showcase/file/shots/release.png"))
        .toExist()
        .expect(Locator.attr("src", "/media/showcase/file/clips/demo.webm#t=0.5"))
        .toExist()
        .expect(button("logo-a.png"))
        .toHaveAttribute("class", "card used")
        .expect(Locator.text("in use"))
        .toExist()
        .expect(button("release.png"))
        .toHaveAttributes({ draggable: "true", "data-drag": "picture" })
        .expect(button("demo.webm"))
        .toHaveAttribute("aria-disabled", "true");
    }),
  );

  it.effect("puts a clicked picture in the middle of a whiteboard and asks to select it", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Media, { ...files, scene: board });
      const placed = placePicture(board, "shots/release.png", 16 / 9)!;
      s.expectMount(CarryMedia())
        .click(button("release.png"))
        .emitted(
          MediaEvents.RequestedChange({ scene: placed.scene }),
          MediaEvents.RequestedPick({ place: `item:${placed.id}` }),
        );
    }),
  );

  it.effect("gives a screenshot scene the picture clicked", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Media, { ...files, scene: shot });
      const docs = files.shots[1]!;
      s.expectMount(CarryMedia())
        .click(button(docs))
        .emitted(
          MediaEvents.RequestedChange({
            scene: applyFile(shot, { path: `shots/${docs}`, name: docs, kind: "picture" }, 1)!
              .scene,
          }),
        );
    }),
  );

  it.effect("says why a card cannot be used, and a click on it changes nothing", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Media, { ...files, scene: card });
      s.expectMount(CarryMedia())
        .expect(Locator.text(takesOf(card)))
        .toExist()
        .expect(button("release.png"))
        .toHaveAttribute("aria-disabled", "true")
        .click(button("release.png"))
        .expectNone();
    }),
  );

  it.effect("does not let a picture be dragged onto a full whiteboard", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Media, { ...files, scene: full });
      s.expectMount(CarryMedia())
        .expect(button("release.png"))
        .toHaveAttribute("aria-disabled", "true")
        .click(button("release.png"))
        .expectNone();
    }),
  );

  it.effect("hands the files to keep to its owner, and says why one is refused", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(Media, { ...files, scene: board });
      const png = file("new.png", "image/png");
      const huge = file("huge.webm", "video/webm", MAX_BYTES + 1);
      s.expectMount(CarryMedia())
        .childEmit(KitFileDrop, KitFileDropEvents.Picked({ files: [png, huge] }))
        .emitted(
          MediaEvents.RequestedUpload({ file: png }),
          MediaEvents.Rejected({ reason: "The file is over 1 GB" }),
        )
        .childEmit(
          KitFileDrop,
          KitFileDropEvents.Rejected({
            files: [file("song.mp3", "audio/mpeg")],
            reason: "invalid-type",
          }),
        )
        .emitted(
          MediaEvents.Rejected({
            reason:
              "The media panel takes PNG, JPG or WebP pictures and WebM, MP4 or MOV recordings",
          }),
        );
    }),
  );
});
