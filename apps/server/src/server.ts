// @effect-diagnostics nodeBuiltinImport:off -- NodeHttpServer.layer takes Node's own server factory.
import * as NodeHttp from "node:http";

import * as NodeHttpServer from "@effect/platform-node/NodeHttpServer";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { EditorRpcGroup, RPC_PATH } from "@sketchcast/contracts/rpc";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import * as HttpRouter from "effect/http/HttpRouter";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as RpcServer from "effect/rpc/RpcServer";

import * as AgentChat from "./chat/AgentChat.ts";
import * as ClaudeCli from "./chat/ClaudeCli.ts";
import * as ServerConfig from "./config.ts";
import * as Editor from "./editor/Editor.ts";
import * as ScriptHistory from "./history/ScriptHistory.ts";
import * as Http from "./http.ts";
import * as ImageMaker from "./image/ImageMaker.ts";
import * as EditorTools from "./mcp/EditorTools.ts";
import { MCP_PATH } from "./mcp/editorTools.logic.ts";
import * as MediaLibrary from "./media/MediaLibrary.ts";
import * as MediaProbe from "./media/MediaProbe.ts";
import * as PipelineJobs from "./pipeline/PipelineJobs.ts";
import * as Renderer from "./render/Renderer.ts";
import * as Rpc from "./rpc.ts";
import * as VideoLibrary from "./video/VideoLibrary.ts";
import * as VideoStateReader from "./video/VideoStateReader.ts";
import * as ViewChannel from "./view/ViewChannel.ts";
import * as VoiceBooth from "./voice/VoiceBooth.ts";

// Everything the editor can do, without a transport, a platform or the agent's CLI: tests provide
// those themselves.
export const layerEditorCore = Editor.layer.pipe(
  Layer.provideMerge(MediaLibrary.layer),
  Layer.provide([AgentChat.layer, Renderer.layer, VoiceBooth.layer]),
  Layer.provide(VideoStateReader.layer),
  Layer.provide(ImageMaker.layer),
  Layer.provide([ScriptHistory.layer, MediaProbe.layer, ViewChannel.layer, PipelineJobs.layer]),
  Layer.provide(VideoLibrary.layer),
);

const layerRpc = RpcServer.layerHttp({
  group: EditorRpcGroup,
  path: RPC_PATH,
  protocol: "websocket",
}).pipe(Layer.provide(Rpc.layer), Layer.provide(RpcSerialization.layerJson));

const layerMcp = McpServer.layerHttp({
  name: "sketchcast",
  version: "1.0.0",
  instructions:
    "Tools of the sketchcast editor: what it knows about a video, its undo history, what the owner's editor shows, and the slow work (voice, render, thumbnail, Short).",
  path: MCP_PATH,
  protocols: [McpProtocol.v2025_06_18],
  registrations: McpServer.toolkit(EditorTools.EditorToolkit).pipe(
    Layer.provide(EditorTools.layerHandlers),
  ),
});

const layerHttpServer = Layer.unwrap(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    return NodeHttpServer.layer(NodeHttp.createServer, { port: config.port, host: config.host });
  }),
);

const layerAnnounce = Layer.effectDiscard(
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    yield* Effect.logInfo(`sketchcast editor API on http://localhost:${config.port}`);
  }),
);

export const layer = HttpRouter.serve(Layer.mergeAll(Http.layerRoutes, layerRpc, layerMcp)).pipe(
  Layer.provide(layerEditorCore),
  Layer.provide(ClaudeCli.layer),
  Layer.provideMerge(layerAnnounce),
  Layer.provide(layerHttpServer),
  Layer.provide(NodeServices.layer),
  Layer.provide(ServerConfig.layer),
);
