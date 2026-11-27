import { Case } from "@effect/ui/testing";

import type { VideoSummary } from "./domain/State.ts";
import { Library } from "./Library.ts";

/** A video as the library gets it. Left as it is, it is recorded and rendered. */
export const summaryOf = (name: string, fields: Partial<VideoSummary> = {}): VideoSummary => ({
  name,
  title: `Video ${name}`,
  style: "explainer",
  recap: false,
  scenes: 12,
  seconds: 95,
  problems: 0,
  voiced: true,
  parts: 4,
  recordedParts: 4,
  rendered: true,
  stale: false,
  // 27 November 2026, at noon.
  editedAt: Date.UTC(2026, 10, 27, 12),
  still: false,
  ...fields,
});

export const videos: ReadonlyArray<VideoSummary> = [
  summaryOf("riemann", {
    title: "17 million lines of Lean",
    style: "report",
    seconds: 154,
    parts: 8,
    recordedParts: 0,
    rendered: false,
  }),
  summaryOf("elm", { title: "The Elm architecture in Vue", style: "tutorial", seconds: 252 }),
  summaryOf("rust", {
    title: "Migrating an API to Rust",
    recap: true,
    seconds: 108,
    parts: 5,
    recordedParts: 3,
    editedAt: Date.UTC(2026, 10, 22, 12),
  }),
  summaryOf("vapor", {
    title: "Vapor mode in Vue 3.6",
    problems: 2,
    editedAt: Date.UTC(2026, 10, 20, 12),
  }),
  summaryOf("webmcp", {
    title: "WebMCP: tools for agents",
    voiced: false,
    recordedParts: 0,
    rendered: false,
    editedAt: Date.UTC(2026, 10, 13, 12),
  }),
];

const props = { videos, loading: false, unreachable: false, lastVideo: "riemann" };

export const LibraryCases = Case.make(Library, {
  full: { props },
  "to record": { props, model: { filter: "record", search: "" } },
  searching: { props, model: { filter: "all", search: "vue" } },
  "no match": { props, model: { filter: "all", search: "nothing like this" } },
  empty: { props: { ...props, videos: [], lastVideo: null } },
  loading: { props: { ...props, videos: [], loading: true } },
  unreachable: { props: { ...props, videos: [], unreachable: true } },
});
