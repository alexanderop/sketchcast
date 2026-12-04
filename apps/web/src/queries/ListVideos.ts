import { Command, Query } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { VideoSummary } from "../domain/State.ts";
import { VideosTag } from "../domain/Tags.ts";
import { EditorClient, EditorError } from "../services/EditorClient.ts";

// The names of the videos in the library. A failure means the server is not there, or not there
// yet: the root shows that instead of an empty library. A Command that changes the library lists
// `VideosTag` in `invalidates`, and this query fetches again.
export class ListVideos extends Query.Service<ListVideos>()("editor/ListVideos", {
  success: Schema.Array(Schema.String),
  error: EditorError,
  // Required. A video made elsewhere, such as by the agent, shows after this or after RefreshVideos.
  staleTime: "1 minute",
  tags: [VideosTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return () => client.listVideos();
    }),
  );
}

// Fetches the list again, for a "Try again" button or after the server came back. It is silent:
// the query's new result re-renders whoever shows it. The root can move it into its own file
// once it exists.
export class RefreshVideos extends Command.Service<RefreshVideos>()("editor/RefreshVideos", {
  invalidates: () => [VideosTag],
}) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.void));
}

// Every video in short: what the library draws its cards from. It shares the tag of the list, so
// whatever changes the library fetches both again.
export class ListSummaries extends Query.Service<ListSummaries>()("editor/ListSummaries", {
  success: Schema.Array(VideoSummary),
  error: EditorError,
  staleTime: "30 seconds",
  tags: [VideosTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return () => client.listSummaries();
    }),
  );
}
