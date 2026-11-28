// What a file dropped on the editor does: it becomes the selected scene's screenshot or
// recording, or it is refused and the editor says why.

// The types the server keeps as a screenshot or as a recording (apps/server/src/media).
export const SHOT_TYPES = "image/png,image/jpeg,image/webp";
export const CLIP_TYPES = "video/webm,video/mp4,video/quicktime";

// The server holds an upload in memory while it writes it, so a file has a ceiling.
export const MAX_BYTES = 1024 * 1024 * 1024;

// While a file is dragged the browser tells its type only; its size is known at the drop.
export interface DroppedFile {
  readonly type: string;
  readonly size?: number;
}

export type Drop =
  | { readonly _tag: "Use" }
  // The selected scene takes no file at all.
  | { readonly _tag: "WrongScene"; readonly sceneType?: string }
  // The scene takes a file, but not this kind.
  | { readonly _tag: "WrongType"; readonly wants: "shot" | "clip" }
  | { readonly _tag: "TooLarge" };

const takes = (types: string, type: string) => types.split(",").includes(type.toLowerCase());

/** What dropping this file does with the scene that is selected. */
export const dropOf = (file: DroppedFile, sceneType: string | undefined): Drop => {
  if (sceneType !== "shot" && sceneType !== "clip")
    return sceneType ? { _tag: "WrongScene", sceneType } : { _tag: "WrongScene" };
  if (!takes(sceneType === "shot" ? SHOT_TYPES : CLIP_TYPES, file.type))
    return { _tag: "WrongType", wants: sceneType };
  if ((file.size ?? 0) > MAX_BYTES) return { _tag: "TooLarge" };
  return { _tag: "Use" };
};

const WANTS = {
  shot: "A screenshot scene takes a PNG, JPG or WebP picture",
  clip: "A recording scene takes a WebM, MP4 or MOV video",
} as const;

/**
 * Why the media panel cannot keep a file, or nothing when it can. It takes what a screenshot or a
 * recording scene takes, whatever scene is selected: the server puts each in its folder.
 */
export const libraryRefusalOf = (file: DroppedFile): string | undefined => {
  if (!takes(SHOT_TYPES, file.type) && !takes(CLIP_TYPES, file.type))
    return "The media panel takes PNG, JPG or WebP pictures and WebM, MP4 or MOV recordings";
  return (file.size ?? 0) > MAX_BYTES ? reasonOf({ _tag: "TooLarge" }) : undefined;
};

/** Why a file was refused, for the note that says so. */
export const reasonOf = (drop: Drop): string => {
  switch (drop._tag) {
    case "WrongType":
      return WANTS[drop.wants];
    case "TooLarge":
      return "The file is over 1 GB";
    default:
      return "";
  }
};

/** What the monitor says while a file is dragged over the editor. `scene` counts from 1. */
export const overlayOf = (drop: Drop, scene: number): string => {
  switch (drop._tag) {
    case "Use":
      return `Drop to use it in scene ${scene}`;
    case "WrongScene":
      return drop.sceneType
        ? `Scene ${scene} is a ${drop.sceneType} scene: select a screenshot or a clip scene first`
        : "Select a screenshot or a clip scene first";
    default:
      return reasonOf(drop);
  }
};
