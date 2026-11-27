// The addresses of the editor. The open video is the path and the selected scene is in the
// search, so a reload or a link lands where you were.
import { Route } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const AppRoute = Route.union({
  Home: Route.make("/"),
  Video: Route.make("/v/:name", {
    params: { name: Schema.String },
    search: {
      // Counted from 1, as the outline numbers its scenes. A value that does not decode is scene 1.
      scene: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)).pipe(
        Schema.withDecodingDefaultKey(Effect.succeed(1)),
      ),
    },
  }),
  // An address the editor does not know opens it as the plain one does.
  NotFound: Route.make("/*"),
});
export type AppRoute = typeof AppRoute.Type;
