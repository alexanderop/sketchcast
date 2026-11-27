import { Query } from "@effect/ui";

// The list of videos. A Command that creates or removes a video lists it in `invalidates`, and
// every query that carries it fetches again.
export const VideosTag = Query.Tag("videos");
