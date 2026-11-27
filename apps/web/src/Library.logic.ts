// What the library shows for each video, worked out from its summary: the one step that is open,
// its length and date as text, and which videos a filter and a search keep.
import type { VideoSummary } from "./domain/State.ts";

export type StepKind = "problems" | "voice" | "record" | "render" | "done";

export interface NextStep {
  readonly kind: StepKind;
  readonly label: string;
}

/** The step a video waits for. It is the path of the editor's header, cut to what is open. */
export const stepOf = (video: VideoSummary): NextStep => {
  if (video.problems > 0)
    return {
      kind: "problems",
      label: `${video.problems} problem${video.problems === 1 ? "" : "s"}`,
    };
  if (!video.voiced) return { kind: "voice", label: "Make the voice" };
  if (video.recordedParts < video.parts)
    return { kind: "record", label: `Record ${video.recordedParts}/${video.parts}` };
  if (!video.rendered) return { kind: "render", label: "Render" };
  if (video.stale) return { kind: "render", label: "Render again" };
  return { kind: "done", label: "Rendered" };
};

/** A recap is told in the explainer style, and is its own kind in the library. */
export const kindOf = (video: VideoSummary) =>
  video.recap ? "Recap" : `${video.style[0]!.toUpperCase()}${video.style.slice(1)}`;

export const lengthOf = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The day a video was last edited, such as "27 Nov". A video never written has none. */
export const dayOf = (editedAt: number) => {
  if (editedAt <= 0) return "";
  const date = new Date(editedAt);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
};

export const FILTERS = [
  { id: "all", label: "All" },
  { id: "record", label: "To record" },
  { id: "render", label: "To render" },
  { id: "problems", label: "Has problems" },
  { id: "explainer", label: "Explainer" },
  { id: "tutorial", label: "Tutorial" },
  { id: "report", label: "Report" },
] as const;
export type FilterId = (typeof FILTERS)[number]["id"];

const keeps = (video: VideoSummary, filter: FilterId) => {
  switch (filter) {
    case "all":
      return true;
    case "record":
    case "render":
    case "problems":
      return stepOf(video).kind === filter;
    default:
      return video.style === filter;
  }
};

/** How many videos each filter keeps, for the numbers beside them. */
export const countsOf = (videos: ReadonlyArray<VideoSummary>): Record<FilterId, number> => {
  const counts = Object.fromEntries(FILTERS.map((filter) => [filter.id, 0])) as Record<
    FilterId,
    number
  >;
  for (const video of videos)
    for (const filter of FILTERS) if (keeps(video, filter.id)) counts[filter.id] += 1;
  return counts;
};

/** The videos a filter and a search keep, the one edited last first. */
export const shownOf = (
  videos: ReadonlyArray<VideoSummary>,
  filter: FilterId,
  search: string,
): ReadonlyArray<VideoSummary> => {
  const wanted = search.trim().toLowerCase();
  return videos
    .filter(
      (video) =>
        keeps(video, filter) &&
        (wanted === "" ||
          video.title.toLowerCase().includes(wanted) ||
          video.name.toLowerCase().includes(wanted)),
    )
    .toSorted((a, b) => b.editedAt - a.editedAt || a.name.localeCompare(b.name));
};

/** The five steps of a video's path, for the bar on the card to continue with. */
export const pathOf = (video: VideoSummary): ReadonlyArray<"done" | "now" | "todo"> => {
  const order: ReadonlyArray<StepKind> = ["problems", "voice", "record", "render", "done"];
  const at = order.indexOf(stepOf(video).kind);
  // Script, voice, record, render: a problem is an open script.
  return [0, 1, 2, 3].map((step) => (step < at ? "done" : step === at ? "now" : "todo"));
};
