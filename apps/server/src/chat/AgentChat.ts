import type { ScriptUnreadable, VideoNotFound } from "@sketchcast/contracts/errors";
import type { ChatEvent } from "@sketchcast/contracts/state";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as ScriptHistory from "../history/ScriptHistory.ts";
import * as VideoStateReader from "../video/VideoStateReader.ts";
import { MCP_PATH } from "../mcp/editorTools.logic.ts";
import { claudeArgs, type ChatRequest } from "./agentBrief.logic.ts";
import * as ClaudeCli from "./ClaudeCli.ts";

// The chat panel's engine: a request goes to the agent, and what it does comes back as events.
export class AgentChat extends Context.Service<
  AgentChat,
  {
    // Ends with one `end` event that says whether the script changed and carries the new state.
    readonly converse: (
      request: ChatRequest,
    ) => Stream.Stream<ChatEvent, VideoNotFound | ScriptUnreadable>;
  }
>()("@sketchcast/server/chat/AgentChat") {}

const make = Effect.gen(function* () {
  const claude = yield* ClaudeCli.ClaudeCli;
  const history = yield* ScriptHistory.ScriptHistory;
  const states = yield* VideoStateReader.VideoStateReader;
  const config = yield* ServerConfig.ServerConfig;
  const mcpUrl = `http://${config.host}:${config.port}${MCP_PATH}`;

  const end = Effect.fn("AgentChat.end")(function* (name: string, snapshot: string) {
    const { changed, edits } = yield* history.settle(name, snapshot);
    return yield* states.read(name).pipe(
      Effect.map((state): ChatEvent => ({
        type: "end",
        changed,
        ...(changed ? { edits } : {}),
        state,
      })),
      // The agent left a script that cannot be read. Put back the one from before the turn,
      // not the newest snapshot: the owner may have saved during the turn.
      Effect.catchTags({
        ScriptUnreadable: (error) =>
          history.revert(name, snapshot, "claude").pipe(
            // The owner undid past the turn's start meanwhile: that undo already put it back.
            Effect.catchTags({ NothingToRestore: () => Effect.void }),
            Effect.orDie,
            Effect.andThen(states.read(name)),
            Effect.map((state): ChatEvent => ({
              type: "end",
              changed: false,
              reverted: error.message,
              state,
            })),
          ),
      }),
    );
  });

  const converse = (request: ChatRequest) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const snapshot = yield* history.remember(request.name, "claude");
        // The agent also writes the script itself: each write is shown as it lands.
        yield* Effect.forkScoped(history.follow(request.name, "claude"), {
          startImmediately: true,
        });
        const reported: Stream.Stream<ChatEvent> = claude.run(claudeArgs(request, mcpUrl));
        return Stream.concat(reported, Stream.fromEffect(end(request.name, snapshot)));
      }),
    );

  return AgentChat.of({ converse });
});

export const layer = Layer.effect(AgentChat, make);
