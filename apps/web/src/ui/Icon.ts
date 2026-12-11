// The editor's icons: one 16 px grid, one stroke width, drawn in the colour of the text around
// them. A filled part (the play triangle, the pupil of the eye) is a path of its own. The icon is
// a picture only: the button that holds it keeps its words in `aria-label` and its tip.
import type { Html } from "@effect/ui/html";

import "./Icon.css";

// Each part is a path; `fill` marks the ones drawn solid.
type Part = string | { readonly fill: string };

const ICONS = {
  select: ["M3.5 2.5V12.5L6.2 9.9L8.2 14L10 13.2L8 9.2H11.8Z"],
  rect: ["M2.5 4H13.5V12H2.5Z"],
  ellipse: ["M2 8a6 4.5 0 1 0 12 0a6 4.5 0 1 0 -12 0Z"],
  line: ["M3 13L13 3"],
  arrow: ["M3 13L13 3M7 3H13V9"],
  pen: ["M10.5 2.5L13.5 5.5L5.5 13.5H2.5V10.5ZM9 4L12 7"],
  text: ["M3 3.5H13M8 3.5V13M6 13H10"],
  code: ["M5.5 4L2 8L5.5 12M10.5 4L14 8L10.5 12"],
  image: [
    "M2.5 3.5H13.5V12.5H2.5ZM2.5 10.5L6 7L9 10L10.5 8.5L13.5 11.5",
    { fill: "M11 5a1 1 0 1 0 0 2a1 1 0 1 0 0 -2Z" },
  ],
  first: ["M3.5 3V13", { fill: "M13 3.5L6 8L13 12.5Z" }],
  last: ["M12.5 3V13", { fill: "M3 3.5L10 8L3 12.5Z" }],
  frameBack: ["M10 3.5L5.5 8L10 12.5"],
  frameForward: ["M6 3.5L10.5 8L6 12.5"],
  play: [{ fill: "M4.5 2.8L13 8L4.5 13.2Z" }],
  pause: [{ fill: "M4 3H6.5V13H4ZM9.5 3H12V13H9.5Z" }],
  replay: ["M2 2v5h5", "M2 7a6 6 0 1 1 1 5"],
  loop: ["M11 1l3 3-3 3M14 4H5a3 3 0 0 0-3 3M5 15l-3-3 3-3M2 12h9a3 3 0 0 0 3-3"],
  undo: ["M6 3.5L2.5 7L6 10.5M2.5 7H10a3.5 3.5 0 0 1 0 7H8"],
  redo: ["M10 3.5L13.5 7L10 10.5M13.5 7H6a3.5 3.5 0 0 0 0 7H8"],
  up: ["M8 13V3M3.5 7.5L8 3L12.5 7.5"],
  down: ["M8 3V13M3.5 8.5L8 13L12.5 8.5"],
  duplicate: ["M5.5 5.5H13.5V13.5H5.5ZM10.5 5.5V2.5H2.5V10.5H5.5"],
  close: ["M4 4L12 12M12 4L4 12"],
  back: ["M13 8H3M7 4L3 8L7 12"],
  eye: [
    "M1.5 8C3 5 5.3 3.5 8 3.5S13 5 14.5 8C13 11 10.7 12.5 8 12.5S3 11 1.5 8Z",
    { fill: "M8 6a2 2 0 1 1 0 4a2 2 0 1 1 0 -4Z" },
  ],
  gear: [
    "M12.78 6.55L14.52 6.97L14.52 9.03L12.78 9.45L12.41 10.36L13.34 11.88L11.88 13.34L10.36 12.41L9.45 12.78L9.03 14.52L6.97 14.52L6.55 12.78L5.64 12.41L4.12 13.34L2.66 11.88L3.59 10.36L3.22 9.45L1.48 9.03L1.48 6.97L3.22 6.55L3.59 5.64L2.66 4.12L4.12 2.66L5.64 3.59L6.55 3.22L6.97 1.48L9.03 1.48L9.45 3.22L10.36 3.59L11.88 2.66L13.34 4.12L12.41 5.64ZM8 6a2 2 0 1 0 0 4a2 2 0 1 0 0 -4Z",
  ],
} satisfies Record<string, ReadonlyArray<Part>>;

export type IconName = keyof typeof ICONS;

export const Icon = <M>(h: Html.H<M>, name: IconName) =>
  h.svg
    .class("ui-icon")
    .attrs({ viewBox: "0 0 16 16", "aria-hidden": "true", "data-icon": name })
    .children(
      (ICONS[name] as ReadonlyArray<Part>).map((part) =>
        typeof part === "string"
          ? h.path.attrs({ d: part })
          : h.path.class("fill").attrs({ d: part.fill }),
      ),
    );
