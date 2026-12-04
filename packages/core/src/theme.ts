// The look of every video. Change it here, not in a scene.
export const theme = {
  width: 1920 as number,
  height: 1080 as number,
  fps: 30,
  ground: "#13171d",
  ink: "#f4f5f7",
  accent: "#ff6bed",
  box: "#2c3034",
  good: "#57c26a",
  bad: "#f0556a",
  // The colours a diagram gives its kinds of items, in the order it runs through them.
  tones: ["#6cb6ff", "#ff6bed", "#57c26a", "#f2c14e", "#c79bff", "#ff9f6b"],
  quiet: "#98a2ae",
  codeTheme: "dracula",
  codeFont: '"JetBrains Mono", monospace',
  loudFont: '"Nunito", sans-serif',
  handFont: '"Excalifont", cursive',
};

/**
 * The shape of the picture. "wide" is 16:9 for YouTube, "tall" is 9:16 for Shorts.
 * Every scene reads its sizes from the theme while it is built, so the same script is laid out for both.
 */
export function setFormat(format: "wide" | "tall") {
  theme.width = format === "tall" ? 1080 : 1920;
  theme.height = format === "tall" ? 1920 : 1080;
}
let line: Promise<unknown> = Promise.resolve();
/**
 * Builds something in one shape. Builds take turns, because the shape is shared:
 * the editor may ask for the wide monitor while a tall Short is being built.
 */
export function withFormat<T>(format: "wide" | "tall", work: () => Promise<T>): Promise<T> {
  const turn = line.then(async () => {
    setFormat(format);
    try {
      return await work();
    } finally {
      setFormat("wide");
    }
  });
  line = turn.catch(() => {});
  return turn;
}
/**
 * Builds something in a picture of another height, like the upper half of a Short that shows
 * the camera below. The scene inside lays itself out for the room it really has.
 */
export async function withHeight<T>(height: number, work: () => Promise<T>): Promise<T> {
  const before = theme.height;
  theme.height = height;
  try {
    return await work();
  } finally {
    theme.height = before;
  }
}
export const tall = () => theme.height > theme.width;
/** A width that fits the picture: the wide layout's value, or the tall picture minus its margins. */
export const within = (px: number) => Math.min(px, theme.width - 120);
/** The left margin of left-aligned content. */
export const margin = (px: number) => (tall() ? 60 : px);

// Seconds of quiet before the voice starts in a scene, between two sentences, and after the last one.
export const LEAD = 0.3;
export const GAP = 0.35;
export const TAIL = 0.7;

export interface Pace {
  lead: number;
  gap: number;
  tail: number;
}

/** The pauses of a video. A report leaves almost none: the next picture is already there. */
export const paceOf = (video: { readonly style?: string | undefined }): Pace =>
  video.style === "report"
    ? { lead: 0.12, gap: 0.15, tail: 0.2 }
    : { lead: LEAD, gap: GAP, tail: TAIL };
