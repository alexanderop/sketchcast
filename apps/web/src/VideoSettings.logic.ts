import { isTargetSeconds } from "@sketchcast/core/limits";

import type { DraftVideo } from "./domain/Draft.ts";

export interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly maxHeight: number;
}

const GAP = 6;
const EDGE = 8;
const WIDTH = 360;
const MIN_WIDTH = 260;

// The settings open under the gear, with their right edge on the gear's right edge, so they cover
// the column the gear sits in and not the monitor beside it. They stay inside the window: narrower
// when the window is narrow, scrolling when it is short.
export function placeBelow(
  gear: { readonly bottom: number; readonly right: number },
  window: { readonly width: number; readonly height: number },
): Box {
  const width = Math.min(WIDTH, Math.max(MIN_WIDTH, gear.right - EDGE), window.width - 2 * EDGE);
  const top = gear.bottom + GAP;
  const left = Math.min(Math.max(EDGE, gear.right - width), window.width - EDGE - width);
  return { top, left, width, maxHeight: Math.max(120, window.height - top - EDGE) };
}

type ThumbnailOf = NonNullable<DraftVideo["thumbnail"]>;

// The thumbnail after one of its fields changed. Empty words remove the thumbnail, and the other
// fields wait until there are words; an empty kicker or picture drops that field.
export const thumbnailWith = (
  thumbnail: ThumbnailOf | undefined,
  field: "text" | "kicker" | "image",
  value: string,
): ThumbnailOf | undefined => {
  if (field === "text") return value.trim() ? { ...thumbnail, text: value } : undefined;
  if (thumbnail === undefined) return undefined;
  const { [field]: _dropped, ...rest } = thumbnail;
  return value ? { ...rest, [field]: value } : rest;
};

// The pronounce table with one word set, or removed with `undefined`.
export const pronounceWith = (
  pronounce: Readonly<Record<string, string>> | undefined,
  word: string,
  spelling: string | undefined,
): Readonly<Record<string, string>> => {
  const { [word]: _dropped, ...rest } = pronounce ?? {};
  return spelling === undefined ? rest : { ...rest, [word]: spelling };
};

export const targetFrom = (value: string): number | undefined => {
  const seconds = Number(value);
  return isTargetSeconds(seconds) ? seconds : undefined;
};
