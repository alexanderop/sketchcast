// Where a Short puts its title and its captions, and the safe boxes of a picture. The page that is
// rendered (`build.ts`), the program monitor (`program.ts`) and the editor's guides over the
// picture all read these numbers, so the guides show what the render does.
import { ACTION_SAFE_PERCENT, TITLE_SAFE_PERCENT } from "@hyperframes/core/safe-areas";

const SHORT = { width: 1080, height: 1920 };

// The title of the part, on top. With the camera in the Short it moves to the top edge, smaller.
const TITLE = { side: 80, top: 170, size: 60, lineHeight: 1.1 };
const TITLE_SPLIT = { top: 44, size: 44 };
// The sentence as a caption, its top as a share of the height. With the camera it sits lower.
const CAPTION = { side: 90, top: 0.74, size: 58, lineHeight: 1.2 };
const CAPTION_SPLIT = { top: 0.85 };
// What the guides mark as a title's and a caption's room: two lines of the one, three of the other.
const TITLE_LINES = 2;
const CAPTION_LINES = 3;

/** The CSS of the title and the captions of a Short, for a picture `height` pixels tall. */
export const shortOverlayCss = (height: number, look: { loudFont: string; accent: string }) =>
  `#short-title { position: absolute; left: ${TITLE.side}px; right: ${TITLE.side}px; top: ${TITLE.top}px; z-index: 5; text-align: center; font-family: ${look.loudFont}; font-weight: 900; font-size: ${TITLE.size}px; line-height: ${TITLE.lineHeight}; color: ${look.accent}; pointer-events: none; }
      .caption { position: absolute; left: ${CAPTION.side}px; right: ${CAPTION.side}px; top: ${Math.round(height * CAPTION.top)}px; z-index: 5; text-align: center; font-family: ${look.loudFont}; font-weight: 900; font-size: ${CAPTION.size}px; line-height: ${CAPTION.lineHeight}; color: #fff; -webkit-text-stroke: 12px #000; paint-order: stroke fill; pointer-events: none; }`;

/**
 * With the camera in a Short (in its lower half, or filling it), the title moves to the top edge,
 * out of the scene's way, and the captions sit low over the camera, below the face.
 */
export const splitOverlayCss = (height: number) =>
  `#short-title { top: ${TITLE_SPLIT.top}px !important; font-size: ${TITLE_SPLIT.size}px !important; } .caption { top: ${Math.round(height * CAPTION_SPLIT.top)}px !important; }`;

/** A box as shares of the picture, from 0 to 1. */
export interface Zone {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const inset = (percent: number): Zone => {
  const edge = (100 - percent) / 200;
  return { x: edge, y: edge, w: 1 - 2 * edge, h: 1 - 2 * edge };
};

/** The action-safe and the title-safe box, as shares of any picture. */
export const SAFE_BOXES = {
  action: inset(ACTION_SAFE_PERCENT),
  title: inset(TITLE_SAFE_PERCENT),
} as const;

/** Where the title and the captions of a Short sit, as shares of the tall picture. */
export const shortZones = (split: boolean): { readonly title: Zone; readonly caption: Zone } => {
  const titleSize = split ? TITLE_SPLIT.size : TITLE.size;
  const titleTop = split ? TITLE_SPLIT.top : TITLE.top;
  const captionTop = Math.round(SHORT.height * (split ? CAPTION_SPLIT.top : CAPTION.top));
  const captionHeight = CAPTION.size * CAPTION.lineHeight * CAPTION_LINES;
  return {
    title: {
      x: TITLE.side / SHORT.width,
      y: titleTop / SHORT.height,
      w: 1 - (2 * TITLE.side) / SHORT.width,
      h: (titleSize * TITLE.lineHeight * TITLE_LINES) / SHORT.height,
    },
    caption: {
      x: CAPTION.side / SHORT.width,
      y: captionTop / SHORT.height,
      w: 1 - (2 * CAPTION.side) / SHORT.width,
      h: Math.min(captionHeight, SHORT.height - captionTop) / SHORT.height,
    },
  };
};
