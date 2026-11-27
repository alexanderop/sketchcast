import { FileDrop as KitFileDrop, FileDropEvents as KitFileDropEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { CLIP_TYPES, MAX_BYTES, SHOT_TYPES } from "./drop.logic.ts";
import { FileDrop, FileDropEvents, type FileDropProps } from "./FileDrop.ts";

const shot: FileDropProps = {
  scene: "shot",
  accept: SHOT_TYPES,
  label: "Drop a screenshot, or click to pick one",
  types: "PNG, JPG, WebP",
};
const clip: FileDropProps = {
  scene: "clip",
  accept: CLIP_TYPES,
  label: "Drop a recording, or click to pick one",
  types: "WebM, MP4, MOV",
};

const file = (name: string, type: string, size?: number) => {
  const made = new File(["x"], name, { type });
  if (size !== undefined) Object.defineProperty(made, "size", { value: size });
  return made;
};
const png = file("shot.png", "image/png");
const zone = HtmlLocator.role("button", { name: /^Drop a screenshot/ });

describe("FileDrop", () => {
  it.effect("says what to drop and which kinds of file it takes", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FileDrop, shot);
      s.expect(zone)
        .toHaveAttributes({ "data-c": "FileDrop", type: "button", disabled: false })
        .expect(Locator.text("PNG, JPG, WebP"))
        .toExist();
    }),
  );

  it.effect("hands a file the scene takes to its owner", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FileDrop, shot);
      s.childEmit(KitFileDrop, KitFileDropEvents.Picked({ files: [png] })).emitted(
        FileDropEvents.Chose({ file: png }),
      );
    }),
  );

  it.effect("refuses a file over the size limit", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FileDrop, clip);
      const big = file("take.webm", "video/webm", MAX_BYTES + 1);
      s.childEmit(KitFileDrop, KitFileDropEvents.Picked({ files: [big] })).emitted(
        FileDropEvents.Rejected({ reason: "The file is over 1 GB" }),
      );
    }),
  );

  it.effect("says which kinds the scene takes when the type is wrong", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FileDrop, clip);
      s.childEmit(
        KitFileDrop,
        KitFileDropEvents.Rejected({ files: [png], reason: "invalid-type" }),
      ).emitted(
        FileDropEvents.Rejected({ reason: "A recording scene takes a WebM, MP4 or MOV video" }),
      );
    }),
  );

  it.effect("asks for one file at a time", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FileDrop, shot);
      s.childEmit(
        KitFileDrop,
        KitFileDropEvents.Rejected({ files: [png, png], reason: "too-many-files" }),
      ).emitted(FileDropEvents.Rejected({ reason: "Drop one file at a time" }));
    }),
  );

  it.effect("waits while a file goes up", () =>
    Effect.gen(function* () {
      const s = yield* HtmlScene.make(FileDrop, { ...shot, busy: true });
      s.expect(HtmlLocator.role("button", { name: "Adding the file…" }))
        .toBeDisabled()
        .expect(Locator.text("PNG, JPG, WebP"))
        .toBeAbsent();
    }),
  );
});
