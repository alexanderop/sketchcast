// The media panel: the video's files as cards, which of them the selected scene can take, what
// a click or a drop of one does to it, and how a picture dropped on a whiteboard is sized.
import { LIMITS } from "@sketchcast/core/limits";

import { addBlock, blocksOf, setBlockField, setItemField } from "./BlocksForm.logic.ts";
import type { SceneData } from "./domain/Draft.ts";
import { addItem, thingsOf } from "./Place.logic.ts";
import { addCut, cutsOf, setCutFile } from "./SceneForm.logic.ts";

export type MediaKind = "picture" | "recording";

export interface MediaFile {
  // The path inside the video's folder, as the script names it: `shots/release.png`.
  readonly path: string;
  readonly name: string;
  readonly kind: MediaKind;
}

export interface MediaGroup {
  readonly kind: MediaKind;
  readonly title: string;
  readonly files: ReadonlyArray<MediaFile>;
}

// What the browser measured of a file once its thumbnail loaded.
export interface MediaSize {
  readonly width: number;
  readonly height: number;
  readonly seconds?: number | undefined;
}

const fileIn = (folder: string, kind: MediaKind) => (name: string) => ({
  path: `${folder}/${name}`,
  name,
  kind,
});

/** The files of a video in the panel's two groups: screenshots and illustrations, then recordings. */
export const groupsOf = (files: {
  readonly shots: ReadonlyArray<string>;
  readonly images: ReadonlyArray<string>;
  readonly clips: ReadonlyArray<string>;
}): ReadonlyArray<MediaGroup> => [
  {
    kind: "picture",
    title: "Pictures",
    files: [
      ...files.shots.map(fileIn("shots", "picture")),
      ...files.images.map(fileIn("images", "picture")),
    ],
  },
  { kind: "recording", title: "Recordings", files: files.clips.map(fileIn("clips", "recording")) },
];

/** The address a thumbnail loads from. The server serves any picture or recording of the video. */
export const urlOf = (video: string, path: string) => `/media/${video}/file/${path}`;

const holds = (value: unknown, path: string): boolean => {
  if (value === path) return true;
  if (Array.isArray(value)) return value.some((each) => holds(each, path));
  if (typeof value === "object" && value !== null)
    return Object.values(value).some((each) => holds(each, path));
  return false;
};

/** Whether the scene shows the file anywhere: its own picture, an item, a block or a cut. */
export const usedIn = (scene: SceneData | undefined, path: string) =>
  scene !== undefined && holds(scene, path);

/** Why a click on the file cannot change the selected scene, or nothing when it can. */
export const blockedOf = (scene: SceneData | undefined, file: MediaFile): string | undefined => {
  if (scene === undefined) return "Select a scene first.";
  const picture = file.kind === "picture";
  switch (scene.type) {
    case "canvas":
      if (!picture) return "A whiteboard shows pictures, not recordings.";
      return thingsOf(scene).length >= LIMITS.canvasItems
        ? `A whiteboard holds ${LIMITS.canvasItems} items at most.`
        : undefined;
    case "shot":
      return picture ? undefined : "A screenshot scene shows a picture, not a recording.";
    case "clip":
      return picture ? "A recording scene plays a recording, not a picture." : undefined;
    case "cuts":
      return cutsOf(scene).length >= LIMITS.cuts
        ? `A cuts scene holds ${LIMITS.cuts} pictures at most.`
        : undefined;
    case "blocks":
      if (!picture) return "A blocks scene shows pictures, not recordings.";
      return blocksOf(scene).length >= LIMITS.blocks
        ? `A blocks scene holds ${LIMITS.blocks} blocks at most.`
        : undefined;
    default:
      return `A ${scene.type} scene shows no file. Select a whiteboard, a screenshot, a recording, a cuts or a blocks scene.`;
  }
};

/** The one line at the top of the panel: what a click does with the selected scene. */
export const takesOf = (scene: SceneData | undefined): string => {
  switch (scene?.type) {
    case undefined:
      return "Select a scene first.";
    case "canvas":
      return "Click a picture to put it in the middle of the whiteboard, or drag it onto the picture.";
    case "shot":
      return "Click a picture to show it in this screenshot scene.";
    case "clip":
      return "Click a recording to play it in this scene.";
    case "cuts":
      return "Click a picture or a recording to add it to the cuts.";
    case "blocks":
      return "Click a picture to add it as an image block.";
    default:
      return blockedOf(scene, { path: "", name: "", kind: "picture" }) ?? "";
  }
};

// A whiteboard is as wide as the picture, 16 by 9. A picture lands 0.3 of it wide, and a tall
// one is made narrower so it never takes more than this share of the height.
const BOARD = 16 / 9;
const WIDE = 0.3;
const TALLEST = 0.6;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** The width over the height of what was measured, or the picture's own 16:9 when nothing was. */
export const ratioOf = (size: MediaSize | undefined) =>
  size !== undefined && size.width > 0 && size.height > 0 ? size.width / size.height : BOARD;

/**
 * A whiteboard with the picture added as an image item, centred on `at` (shares of the board)
 * and kept inside it, with the picture's own shape. Nothing when the board has no room for it.
 */
export const placePicture = (
  scene: SceneData,
  path: string,
  ratio: number,
  at: { readonly x: number; readonly y: number } = { x: 0.5, y: 0.5 },
): { readonly scene: SceneData; readonly id: string } | undefined => {
  if (scene.type !== "canvas" || thingsOf(scene).length >= LIMITS.canvasItems) return undefined;
  const shape = Number.isFinite(ratio) && ratio > 0 ? ratio : BOARD;
  let w = WIDE;
  let h = (w * BOARD) / shape;
  if (h > TALLEST) {
    h = TALLEST;
    w = (h * shape) / BOARD;
  }
  const added = addItem(scene, {
    is: "image",
    x: clamp(at.x - w / 2, 0, 1 - w),
    y: clamp(at.y - h / 2, 0, 1 - h),
    w,
    h,
  });
  return added && { scene: setItemField(added.scene, added.id, "image", path), id: added.id };
};

/**
 * The scene after a click on a file, and the thing to select when it added one. Nothing when the
 * scene cannot take the file, or already shows it in its one place.
 */
export const applyFile = (
  scene: SceneData | undefined,
  file: MediaFile,
  ratio: number,
): { readonly scene: SceneData; readonly pick?: string } | undefined => {
  if (scene === undefined || blockedOf(scene, file) !== undefined) return undefined;
  switch (scene.type) {
    case "canvas": {
      const placed = placePicture(scene, file.path, ratio);
      return placed && { scene: placed.scene, pick: `item:${placed.id}` };
    }
    case "shot": {
      if (scene["image"] === file.path) return undefined;
      // The zoom region was drawn on the picture before.
      const { focus: _focus, ...rest } = scene;
      return { scene: { ...rest, type: scene.type, image: file.path } };
    }
    case "clip": {
      if (scene["video"] === file.path) return undefined;
      // Where the old recording started means nothing in the new one.
      const { from: _from, ...rest } = scene;
      return { scene: { ...rest, type: scene.type, video: file.path } };
    }
    case "cuts":
      return { scene: setCutFile(addCut(scene, []), cutsOf(scene).length, file.path) };
    case "blocks": {
      const added = addBlock(scene, "image", []);
      const id = blocksOf(added).at(-1)?.id ?? "";
      // The catalogue's example is a logo; a picture from here is shown as it is.
      const shown = setBlockField(
        setBlockField(added, id, "image", file.path),
        id,
        "logo",
        undefined,
      );
      return { scene: shown };
    }
    default:
      return undefined;
  }
};

/** What a dragged picture card carries to the live page, which hands it back on a drop. */
export const carriedOf = (path: string, ratio: number) => JSON.stringify({ path, ratio });

export const pictureOf = (
  carried: string,
): { readonly path: string; readonly ratio: number } | undefined => {
  try {
    const value: unknown = JSON.parse(carried);
    if (typeof value !== "object" || value === null) return undefined;
    const { path, ratio } = value as { path?: unknown; ratio?: unknown };
    return typeof path === "string" && path !== ""
      ? { path, ratio: typeof ratio === "number" ? ratio : BOARD }
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * A long name with its middle left out, so its start and its type both still show. A card holds
 * about sixteen characters.
 */
export const shortName = (name: string, most = 16): string => {
  if (name.length <= most) return name;
  const tail = Math.min(8, Math.floor(most / 2));
  return `${name.slice(0, most - tail - 1)}…${name.slice(-tail)}`;
};

const clock = (seconds: number) => {
  const whole = Math.round(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** What a card says of its file once it is measured: a picture's pixels, a recording's length. */
export const sizeOf = (size: MediaSize | undefined, kind: MediaKind): string => {
  if (size === undefined) return "";
  // A card is narrow: a recording says its length there, and its pixels in the tooltip.
  if (kind === "recording" && size.seconds !== undefined && Number.isFinite(size.seconds))
    return clock(size.seconds);
  return `${size.width} × ${size.height}`;
};

/** All that is known of a file, for the tooltip of its card. */
export const detailOf = (size: MediaSize | undefined): string => {
  if (size === undefined) return "";
  const pixels = `${size.width} × ${size.height}`;
  return size.seconds !== undefined && Number.isFinite(size.seconds)
    ? `${pixels}, ${clock(size.seconds)}`
    : pixels;
};
