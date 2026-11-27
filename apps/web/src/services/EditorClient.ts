// The editor's one connection to the server, as a plain Effect service. Components never call it:
// their `Command.Service` and `Query.Service` classes capture it in `toLayer`, so a test fakes the
// Command or this service, never the socket.
import {
  ChatEvent,
  ChatModel,
  Peaks,
  Program,
  ProgramFormat,
  RunLevel,
  TakeOutcome,
  UploadOutcome,
  FoundVideo,
  VideoState,
  VideoSummary,
  ViewCommand,
} from "@sketchcast/contracts/state";
import { EditorRpcGroup, RPC_PATH } from "@sketchcast/contracts/rpc";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { FetchHttpClient, HttpBody, HttpClient, HttpClientRequest } from "effect/http";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as Socket from "effect/socket/Socket";

import { checkDraft, type DraftVideo } from "../domain/Draft.ts";
import { messageOf } from "./EditorClient.logic.ts";

// Every failure of a call, whatever caused it, with words that can be shown as they are.
export class EditorError extends Schema.TaggedError<EditorError>()("EditorError", {
  message: Schema.String,
}) {}

export interface ChatRequest {
  readonly prompt: string;
  readonly session?: string | undefined;
  readonly model: ChatModel;
  readonly level: RunLevel;
}

export interface EditorClientShape {
  readonly listVideos: Effect.Effect<ReadonlyArray<string>, EditorError>;
  // Videos on YouTube that match an idea.
  readonly findReferences: (idea: string) => Effect.Effect<ReadonlyArray<FoundVideo>, EditorError>;
  // Every video in short, for the library.
  readonly listSummaries: Effect.Effect<ReadonlyArray<VideoSummary>, EditorError>;
  readonly createVideo: (name: string, title: string) => Effect.Effect<VideoState, EditorError>;
  readonly getVideo: (name: string) => Effect.Effect<VideoState, EditorError>;
  // The draft is checked against the script's schema first; a draft that fails never leaves.
  readonly saveScript: (
    name: string,
    draft: DraftVideo,
  ) => Effect.Effect<
    { readonly problems: ReadonlyArray<string>; readonly state: VideoState },
    EditorError
  >;
  readonly scriptVersion: (name: string) => Effect.Effect<number, EditorError>;
  readonly undoEdit: (name: string) => Effect.Effect<VideoState, EditorError>;
  readonly redoEdit: (name: string) => Effect.Effect<VideoState, EditorError>;
  // Without a draft the saved script is built.
  readonly buildProgram: (
    name: string,
    options: { readonly draft?: DraftVideo | undefined; readonly format: ProgramFormat },
  ) => Effect.Effect<Program, EditorError>;
  readonly generateVoice: (name: string) => Effect.Effect<VideoState, EditorError>;
  readonly voicePeaks: (name: string) => Effect.Effect<ReadonlyArray<Peaks>, EditorError>;
  readonly chooseVoice: (
    name: string,
    line: number,
    source: "ai" | "recorded",
  ) => Effect.Effect<VideoState, EditorError>;
  readonly removeRecording: (name: string, line: number) => Effect.Effect<VideoState, EditorError>;
  readonly undoTake: (name: string, part: number) => Effect.Effect<VideoState, EditorError>;
  readonly discardPartRecording: (
    name: string,
    part: number,
  ) => Effect.Effect<VideoState, EditorError>;
  readonly makeThumbnail: (name: string) => Effect.Effect<{ readonly file: string }, EditorError>;
  readonly makeShort: (
    name: string,
    part?: number | undefined,
  ) => Effect.Effect<{ readonly file: string }, EditorError>;
  readonly renderVideo: (
    name: string,
  ) => Effect.Effect<
    { readonly warnings: ReadonlyArray<string>; readonly state: VideoState },
    EditorError
  >;
  // Takes and dropped files are binary, so they go over plain HTTP and not through the socket.
  readonly uploadTake: (
    name: string,
    part: number,
    audio: Blob,
  ) => Effect.Effect<TakeOutcome, EditorError>;
  readonly uploadMedia: (name: string, file: File) => Effect.Effect<UploadOutcome, EditorError>;
  // Everything the agent reports for one request. Interrupting the stream stops the agent.
  readonly chat: (name: string, request: ChatRequest) => Stream.Stream<ChatEvent, EditorError>;
  // Everything the agent asks the editor that has this video open to show, while it is held.
  readonly watchView: (name: string) => Stream.Stream<ViewCommand, EditorError>;
}

// An interrupt stays an interrupt, so a Command in `switch` mode can stop a call. Everything else,
// a defect included, becomes one `EditorError`.
const editorErrorOf = (cause: Cause.Cause<unknown>) =>
  Cause.hasInterruptsOnly(cause)
    ? Effect.failCause(cause as Cause.Cause<never>)
    : Effect.fail(new EditorError({ message: messageOf(Cause.squash(cause)) }));

const asEditorError = <A, E, R>(self: Effect.Effect<A, E, R>) =>
  Effect.catchCause(self, editorErrorOf);

const streamAsEditorError = <A, E, R>(self: Stream.Stream<A, E, R>) =>
  Stream.catchCause(self, (cause) => Stream.fromEffect(editorErrorOf(cause)));

const ErrorBody = Schema.Struct({ error: Schema.String });
const decodeErrorBody = Schema.decodeUnknownOption(ErrorBody);
const decodeTakeOutcome = Schema.decodeUnknownEffect(TakeOutcome);
const decodeUploadOutcome = Schema.decodeUnknownEffect(UploadOutcome);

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

const make = Effect.gen(function* () {
  const rpc = yield* RpcClient.make(EditorRpcGroup);
  const http = yield* HttpClient.HttpClient;

  const upload = (path: string, body: Blob, headers: Record<string, string>) =>
    HttpClientRequest.post(path).pipe(
      HttpClientRequest.setHeaders(headers),
      HttpClientRequest.setBody(HttpBody.raw(body, { contentType: body.type || undefined })),
      http.execute,
      Effect.flatMap((response) =>
        Effect.flatMap(response.json, (data) =>
          response.status >= 200 && response.status < 300
            ? Effect.succeed(data)
            : Effect.fail(
                new EditorError({
                  message: Option.match(decodeErrorBody(data), {
                    onNone: () => `Request failed (${response.status})`,
                    onSome: ({ error }) => error,
                  }),
                }),
              ),
        ),
      ),
    );

  return EditorClient.of({
    listVideos: asEditorError(rpc.listVideos()).pipe(Effect.withSpan("EditorClient.listVideos")),
    findReferences: Effect.fn("EditorClient.findReferences")((idea: string) =>
      asEditorError(rpc.findReferences({ idea })),
    ),
    listSummaries: asEditorError(rpc.listSummaries()).pipe(
      Effect.withSpan("EditorClient.listSummaries"),
    ),
    createVideo: Effect.fn("EditorClient.createVideo")((name: string, title: string) =>
      asEditorError(rpc.createVideo({ name, title })),
    ),
    getVideo: Effect.fn("EditorClient.getVideo")((name: string) =>
      asEditorError(rpc.getVideo({ name })),
    ),
    saveScript: Effect.fn("EditorClient.saveScript")((name: string, draft: DraftVideo) =>
      asEditorError(Effect.flatMap(checkDraft(draft), (video) => rpc.saveScript({ name, video }))),
    ),
    scriptVersion: Effect.fn("EditorClient.scriptVersion")((name: string) =>
      asEditorError(Effect.map(rpc.scriptVersion({ name }), ({ version }) => version)),
    ),
    undoEdit: Effect.fn("EditorClient.undoEdit")((name: string) =>
      asEditorError(rpc.undoEdit({ name })),
    ),
    redoEdit: Effect.fn("EditorClient.redoEdit")((name: string) =>
      asEditorError(rpc.redoEdit({ name })),
    ),
    buildProgram: Effect.fn("EditorClient.buildProgram")(
      (
        name: string,
        options: { readonly draft?: DraftVideo | undefined; readonly format: ProgramFormat },
      ) =>
        asEditorError(
          Effect.flatMap(
            options.draft === undefined ? Effect.succeed(undefined) : checkDraft(options.draft),
            (video) =>
              rpc.buildProgram({
                name,
                format: options.format,
                ...(video === undefined ? {} : { draft: video }),
              }),
          ),
        ),
    ),
    generateVoice: Effect.fn("EditorClient.generateVoice")((name: string) =>
      asEditorError(rpc.generateVoice({ name })),
    ),
    voicePeaks: Effect.fn("EditorClient.voicePeaks")((name: string) =>
      asEditorError(rpc.voicePeaks({ name })),
    ),
    chooseVoice: Effect.fn("EditorClient.chooseVoice")(
      (name: string, line: number, source: "ai" | "recorded") =>
        asEditorError(rpc.chooseVoice({ name, line, source })),
    ),
    removeRecording: Effect.fn("EditorClient.removeRecording")((name: string, line: number) =>
      asEditorError(rpc.removeRecording({ name, line })),
    ),
    undoTake: Effect.fn("EditorClient.undoTake")((name: string, part: number) =>
      asEditorError(rpc.undoTake({ name, part })),
    ),
    discardPartRecording: Effect.fn("EditorClient.discardPartRecording")(
      (name: string, part: number) => asEditorError(rpc.discardPartRecording({ name, part })),
    ),
    makeThumbnail: Effect.fn("EditorClient.makeThumbnail")((name: string) =>
      asEditorError(rpc.makeThumbnail({ name })),
    ),
    makeShort: Effect.fn("EditorClient.makeShort")((name: string, part?: number) =>
      asEditorError(rpc.makeShort({ name, ...(part === undefined ? {} : { part }) })),
    ),
    renderVideo: Effect.fn("EditorClient.renderVideo")((name: string) =>
      asEditorError(rpc.renderVideo({ name })),
    ),
    uploadTake: Effect.fn("EditorClient.uploadTake")((name: string, part: number, audio: Blob) =>
      asEditorError(
        Effect.flatMap(
          upload(
            `/api/videos/${encodeURIComponent(name)}/takes/${part}`,
            audio.type === "" ? new Blob([audio], { type: "audio/webm" }) : audio,
            {},
          ),
          decodeTakeOutcome,
        ),
      ),
    ),
    uploadMedia: Effect.fn("EditorClient.uploadMedia")((name: string, file: File) =>
      asEditorError(
        Effect.flatMap(
          upload(`/api/videos/${encodeURIComponent(name)}/media`, file, {
            "x-filename": file.name,
          }),
          decodeUploadOutcome,
        ),
      ),
    ),
    chat: (name, request) =>
      streamAsEditorError(
        rpc.chat({
          name,
          prompt: request.prompt,
          model: request.model,
          level: request.level,
          ...(request.session === undefined ? {} : { session: request.session }),
        }),
      ),
    watchView: (name) => streamAsEditorError(rpc.watchView({ name })),
  });
});

const notFaked = (method: string) =>
  Effect.die(
    `EditorClient.${method} is not faked in this test. Pass it to EditorClient.layerTest.`,
  );

const unfaked: EditorClientShape = {
  listVideos: notFaked("listVideos"),
  findReferences: () => notFaked("findReferences"),
  // A test that does not show the library needs no summaries.
  listSummaries: Effect.succeed([]),
  createVideo: () => notFaked("createVideo"),
  getVideo: () => notFaked("getVideo"),
  saveScript: () => notFaked("saveScript"),
  scriptVersion: () => notFaked("scriptVersion"),
  undoEdit: () => notFaked("undoEdit"),
  redoEdit: () => notFaked("redoEdit"),
  buildProgram: () => notFaked("buildProgram"),
  generateVoice: () => notFaked("generateVoice"),
  voicePeaks: () => notFaked("voicePeaks"),
  chooseVoice: () => notFaked("chooseVoice"),
  removeRecording: () => notFaked("removeRecording"),
  undoTake: () => notFaked("undoTake"),
  discardPartRecording: () => notFaked("discardPartRecording"),
  makeThumbnail: () => notFaked("makeThumbnail"),
  makeShort: () => notFaked("makeShort"),
  renderVideo: () => notFaked("renderVideo"),
  uploadTake: () => notFaked("uploadTake"),
  uploadMedia: () => notFaked("uploadMedia"),
  chat: () => Stream.fromEffect(notFaked("chat")),
  watchView: () => Stream.fromEffect(notFaked("watchView")),
};

export class EditorClient extends Context.Service<EditorClient, EditorClientShape>()(
  "@sketchcast/web/services/EditorClient",
) {
  // The browser's connection: the WebSocket for RPC and fetch for uploads. Entry modules and
  // components that own the connection's lifetime provide it.
  static readonly layerBrowser = Layer.effect(EditorClient, make).pipe(
    Layer.provide(layerProtocol),
    Layer.provide(FetchHttpClient.layer),
  );

  // A fake for tests: the methods given answer, any other one dies naming itself.
  static readonly layerTest = (methods: Partial<EditorClientShape>) =>
    Layer.succeed(EditorClient, EditorClient.of({ ...unfaked, ...methods }));
}
