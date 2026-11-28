import { describe, expect, it } from "vite-plus/test";

import { blocksOf } from "./BlocksForm.logic.ts";
import type { SceneData } from "./domain/Draft.ts";
import { board, card, full, shot } from "./Media.cases.ts";
import {
  applyFile,
  blockedOf,
  carriedOf,
  detailOf,
  groupsOf,
  pictureOf,
  placePicture,
  ratioOf,
  shortName,
  sizeOf,
  takesOf,
  usedIn,
  type MediaFile,
} from "./Media.logic.ts";
import { thingsOf } from "./Place.logic.ts";
import { cutsOf } from "./SceneForm.logic.ts";

const picture: MediaFile = { path: "shots/docs.png", name: "docs.png", kind: "picture" };
const logo: MediaFile = { path: "images/logo-a.png", name: "logo-a.png", kind: "picture" };
const recording: MediaFile = { path: "clips/demo.webm", name: "demo.webm", kind: "recording" };
const clip: SceneData = { type: "clip", video: "clips/old.webm", from: 2, say: "It runs." };
const cuts: SceneData = { type: "cuts", cuts: [{ image: "shots/a.png" }], say: "Fast." };
const blocks: SceneData = {
  type: "blocks",
  blocks: [{ id: "code", block: "code", code: "const a = 1" }],
  steps: [{ say: "One." }],
};

describe("the files of the media panel", () => {
  it("groups screenshots and illustrations as pictures, and the clips as recordings", () => {
    const [pictures, recordings] = groupsOf({
      shots: ["release.png"],
      images: ["logo.png"],
      clips: ["demo.webm"],
    });
    expect(pictures?.files.map((file) => file.path)).toEqual([
      "shots/release.png",
      "images/logo.png",
    ]);
    expect(recordings?.files).toEqual([recording]);
  });

  it("marks a file the scene shows anywhere", () => {
    expect(usedIn(board, "images/logo-a.png")).toBe(true);
    expect(usedIn(board, "shots/release.png")).toBe(false);
    expect(usedIn(shot, "shots/release.png")).toBe(true);
    expect(usedIn(undefined, "shots/release.png")).toBe(false);
  });

  it("shortens a long name in the middle, so its type still shows", () => {
    expect(shortName("release.png")).toBe("release.png");
    const short = shortName("a-very-long-screenshot-name-of-the-docs.png");
    expect(short).toBe("a-very-…docs.png");
    expect(short.endsWith("docs.png")).toBe(true);
  });

  it("says a picture's pixels and a recording's length once they are measured", () => {
    expect(sizeOf(undefined, "picture")).toBe("");
    expect(sizeOf({ width: 1600, height: 900 }, "picture")).toBe("1600 × 900");
    expect(sizeOf({ width: 1280, height: 720, seconds: 72.4 }, "recording")).toBe("1:12");
    expect(detailOf({ width: 1280, height: 720, seconds: 72.4 })).toBe("1280 × 720, 1:12");
    expect(detailOf(undefined)).toBe("");
  });

  it("carries a dragged picture as text and reads it back", () => {
    expect(pictureOf(carriedOf("shots/a.png", 2))).toEqual({ path: "shots/a.png", ratio: 2 });
    expect(pictureOf("not json")).toBeUndefined();
    expect(pictureOf(JSON.stringify({ ratio: 1 }))).toBeUndefined();
  });
});

describe("what the selected scene can take", () => {
  it("says why a file cannot go into the scene", () => {
    expect(blockedOf(board, picture)).toBeUndefined();
    expect(blockedOf(board, recording)).toContain("not recordings");
    expect(blockedOf(full, picture)).toContain("12 items");
    expect(blockedOf(shot, recording)).toContain("not a recording");
    expect(blockedOf(clip, picture)).toContain("not a picture");
    expect(blockedOf(clip, recording)).toBeUndefined();
    expect(blockedOf(cuts, recording)).toBeUndefined();
    expect(blockedOf(blocks, recording)).toContain("not recordings");
    expect(blockedOf(card, picture)).toContain("statement scene shows no file");
    expect(blockedOf(undefined, picture)).toBe("Select a scene first.");
  });

  it("says in one line what a click does", () => {
    expect(takesOf(board)).toContain("middle of the whiteboard");
    expect(takesOf(card)).toContain("statement scene shows no file");
    expect(takesOf(undefined)).toBe("Select a scene first.");
  });
});

describe("a picture on a whiteboard", () => {
  it("lands 0.3 of the board wide, centred where it was dropped, with its own shape", () => {
    const placed = placePicture(board, "shots/docs.png", 16 / 9, { x: 0.5, y: 0.4 });
    const item = thingsOf(placed!.scene).at(-1);
    expect(placed?.id).toBe("image2");
    expect(item).toEqual({
      id: "image2",
      is: "image",
      x: 0.35,
      y: 0.25,
      w: 0.3,
      h: 0.3,
      image: "shots/docs.png",
    });
  });

  it("keeps a square picture square on the wide board, and a tall one within the height", () => {
    const square = thingsOf(placePicture(board, "a.png", 1)!.scene).at(-1)!;
    expect(square["h"]).toBeCloseTo(0.533, 3);
    const tall = thingsOf(placePicture(board, "a.png", 0.25)!.scene).at(-1)!;
    expect(tall["h"]).toBe(0.6);
    expect(tall["w"]).toBeCloseTo(0.084, 3);
  });

  it("stays inside the board when dropped at its edge", () => {
    const item = thingsOf(placePicture(board, "a.png", 16 / 9, { x: 0.99, y: 0.01 })!.scene).at(
      -1,
    )!;
    expect(item["x"]).toBe(0.7);
    expect(item["y"]).toBe(0);
  });

  it("takes 16:9 when nothing was measured, and refuses a full board", () => {
    expect(ratioOf(undefined)).toBeCloseTo(16 / 9);
    expect(ratioOf({ width: 400, height: 200 })).toBe(2);
    expect(placePicture(full, "a.png", 1)).toBeUndefined();
    expect(placePicture(shot, "a.png", 1)).toBeUndefined();
  });
});

describe("a click on a file", () => {
  it("adds a picture to the middle of a whiteboard and selects it", () => {
    const done = applyFile(board, logo, 16 / 9);
    expect(done?.pick).toBe("item:image2");
    expect(thingsOf(done!.scene).at(-1)).toMatchObject({ x: 0.35, y: 0.35, image: logo.path });
  });

  it("gives a screenshot scene its picture and drops the old zoom", () => {
    expect(applyFile(shot, picture, 1)?.scene).toEqual({
      type: "shot",
      image: "shots/docs.png",
      say: "The release.",
    });
    expect(applyFile(shot, { ...picture, path: "shots/release.png" }, 1)).toBeUndefined();
  });

  it("gives a recording scene its recording from the start", () => {
    expect(applyFile(clip, recording, 1)?.scene).toEqual({
      type: "clip",
      video: "clips/demo.webm",
      say: "It runs.",
    });
  });

  it("adds a picture or a recording to the cuts", () => {
    expect(cutsOf(applyFile(cuts, recording, 1)!.scene)).toEqual([
      { image: "shots/a.png" },
      { video: "clips/demo.webm" },
    ]);
  });

  it("adds an image block that shows the picture as it is", () => {
    const added = blocksOf(applyFile(blocks, logo, 1)!.scene);
    expect(added.at(-1)).toEqual({ id: "image", block: "image", image: "images/logo-a.png" });
  });

  it("changes nothing in a scene that cannot take the file", () => {
    expect(applyFile(card, picture, 1)).toBeUndefined();
    expect(applyFile(full, picture, 1)).toBeUndefined();
    expect(applyFile(board, recording, 1)).toBeUndefined();
  });
});
