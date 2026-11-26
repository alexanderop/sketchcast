import type { ViewCommand } from "@sketchcast/contracts/state";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

interface Addressed {
  readonly video: string;
  readonly command: ViewCommand;
}

// How the agent reaches the editor that is open in a browser: it says what to show, and every
// editor that has that video open hears it. A command nobody is listening for is dropped.
export class ViewChannel extends Context.Service<
  ViewChannel,
  {
    readonly tell: (video: string, command: ViewCommand) => Effect.Effect<void>;
    readonly watch: (video: string) => Stream.Stream<ViewCommand>;
  }
>()("@sketchcast/server/view/ViewChannel") {}

const make = Effect.gen(function* () {
  const commands = yield* PubSub.unbounded<Addressed>();

  const tell = Effect.fn("ViewChannel.tell")(function* (video: string, command: ViewCommand) {
    yield* PubSub.publish(commands, { video, command });
  });

  const watch = (video: string) =>
    Stream.fromPubSub(commands).pipe(
      Stream.filter((addressed) => addressed.video === video),
      Stream.map((addressed) => addressed.command),
    );

  return ViewChannel.of({ tell, watch });
});

export const layer = Layer.effect(ViewChannel, make);
