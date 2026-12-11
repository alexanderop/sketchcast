// A short tour of the editor: one card per panel, in the order a video is made. Each step points
// at an element that carries `data-tour="<target>"`, so a class name can change without breaking it.

export interface TourStep {
  readonly id: string;
  // The value of the `data-tour` attribute on the element the step points at.
  readonly target: string;
  readonly title: string;
  readonly body: string;
  // Where the card sits next to its target, so it never covers it.
  readonly side: "top" | "right" | "bottom" | "left";
  readonly align: "start" | "center" | "end";
}

export const TOUR_STEPS: ReadonlyArray<TourStep> = [
  {
    id: "script",
    target: "script",
    title: "The script",
    body: "A video is parts, and a part is scenes. Click a scene to edit it, right-click for more.",
    side: "right",
    align: "center",
  },
  {
    id: "picture",
    target: "picture",
    title: "The picture",
    body: "It plays the video live. Click anything on it to edit that field.",
    side: "right",
    align: "center",
  },
  {
    id: "edit",
    target: "edit",
    title: "Edit, or ask",
    body: "Open Inspector for detailed edits, media, transitions or a question for Claude.",
    side: "bottom",
    align: "center",
  },
  {
    id: "timeline",
    target: "timeline",
    title: "Voice and timing",
    body: "Green marks your recording. Double-click a scene for all tracks, or choose Scrubber to give the picture more room.",
    side: "top",
    align: "center",
  },
  {
    id: "steps",
    target: "steps",
    title: "From draft to MP4",
    body: "Record your voice or export the video. Open the three-dot menu for AI voice, review and rendering.",
    side: "bottom",
    align: "center",
  },
  {
    id: "keys",
    target: "keys",
    title: "Everything by keyboard",
    body: "⌘K finds any scene or command. “?” lists the keys.",
    side: "bottom",
    align: "start",
  },
];

/** The element a step points at. */
export const selectorOf = (step: TourStep) => `[data-tour="${step.target}"]`;

export interface TourMoment {
  readonly seen: boolean;
  // A video is open: the panels the tour points at are on screen.
  readonly hasVideo: boolean;
  // A dialog, the teleprompter, or a brainstorm or a draft that waits for a decision.
  readonly needsAttention: boolean;
}

/** Whether the tour starts by itself now: once, on a video, when nothing else asks for you. */
export const shouldStartTour = ({ seen, hasVideo, needsAttention }: TourMoment): boolean =>
  !seen && hasVideo && !needsAttention;
