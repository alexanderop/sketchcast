import { AtomRegistry, AtomRpc } from "@effect/atom-vue";
import { EditorRpcGroup, RPC_PATH } from "@sketchcast/contracts/rpc";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as Socket from "effect/socket/Socket";

import { CONNECTION_LOST, isConnectionLoss } from "./client.logic";

const socketUrl = () => {
  const url = new URL(RPC_PATH, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
};

// The server restarts when it is updated, and it may start after the page. A request made while
// the socket is down waits for it to come back instead of failing.
const layerProtocol = RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(
  Layer.provide(Socket.layerWebSocket(Effect.sync(socketUrl))),
  Layer.provide(Socket.layerWebSocketConstructorGlobal),
  Layer.provide(RpcSerialization.layerJson),
);

// The editor's one connection to the server. Atoms and commands share it.
export class EditorClient extends AtomRpc.Service<EditorClient>()(
  "@sketchcast/web/rpc/EditorClient",
  { group: EditorRpcGroup, protocol: layerProtocol },
) {}

export const registry = AtomRegistry.make();
registry.mount(EditorClient.runtime);

const failureOf = (cause: Cause.Cause<unknown>) => {
  const error = Cause.squash(cause);
  const failure = error instanceof Error ? error : new Error(String(error));
  return isConnectionLoss(failure.message) ? new Error(CONNECTION_LOST) : failure;
};

// The boundary between Effect and the components: runs a program against the connection and
// settles a promise, rejecting with an `Error` whose message can be shown as it is.
export const runWithClient = async <A, E>(
  program: Effect.Effect<A, E, EditorClient>,
  signal?: AbortSignal,
): Promise<A> => {
  const exit = await Effect.runPromiseExit(
    Effect.flatMap(AtomRegistry.getResult(registry, EditorClient.runtime), (context) =>
      Effect.provide(program, context),
    ),
    signal ? { signal } : undefined,
  );
  if (Exit.isSuccess(exit)) return exit.value;
  // A stop is not a failure. Callers tell the two apart by this name, as they would for fetch.
  if (signal?.aborted) throw new DOMException("Stopped.", "AbortError");
  throw failureOf(exit.cause);
};
