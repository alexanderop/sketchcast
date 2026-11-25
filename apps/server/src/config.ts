import { ROOT, VIDEOS } from "@sketchcast/core/pipeline";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

export class ServerConfig extends Context.Service<
  ServerConfig,
  {
    // The repository root: assets/ and voice/ live under it, and the agent works in it.
    readonly root: string;
    // The folder that holds one folder per video.
    readonly videos: string;
    readonly host: string;
    readonly port: number;
  }
>()("@sketchcast/server/config/ServerConfig") {}

const make = Effect.gen(function* () {
  const port = yield* Config.Int("SKETCHCAST_PORT").pipe(Config.withDefault(4184));
  // Only this machine may connect: the chat starts an agent that edits files.
  return ServerConfig.of({ root: ROOT, videos: VIDEOS, host: "127.0.0.1", port });
});

export const layer = Layer.effect(ServerConfig, make);

// A library under `root`, for tests.
export const layerRoot = (root: string) =>
  Layer.succeed(
    ServerConfig,
    ServerConfig.of({ root, videos: `${root}/videos`, host: "127.0.0.1", port: 0 }),
  );
