// The editor's one connection to the server, as a plain Effect service. Components never call it:
// their `Command.Service` and `Query.Service` classes capture it in `toLayer`, so a test fakes the
// Command or this service, never the socket.
import {
  Program,
  ProgramFormat,
  VideoState,
  TakeOutcome,
  UploadOutcome,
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
import type * as Rpc from "effect/rpc/Rpc";
import * as RpcClient from "effect/rpc/RpcClient";
import type * as RpcGroup from "effect/rpc/RpcGroup";
import * as RpcSchema from "effect/rpc/RpcSchema";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as Socket from "effect/socket/Socket";

import { checkDraft, type DraftVideo } from "../domain/Draft.ts";
import { messageOf } from "./EditorClient.logic.ts";

// Every failure of a call, whatever caused it, with words that can be shown as they are.
export class EditorError extends Schema.TaggedError<EditorError>()("EditorError", {
  message: Schema.String,
}) {}

type Rpcs = RpcGroup.Rpcs<typeof EditorRpcGroup>;

// What a call answers, with every failure turned into one `EditorError`.
type Answer<R> =
  RpcClient.RpcClient.Result<R, never, false, false> extends Stream.Stream<
    infer A,
    infer _E,
    infer _R
  >
    ? Stream.Stream<A, EditorError>
    : RpcClient.RpcClient.Result<R, never, false, false> extends Effect.Effect<
          infer A,
          infer _E,
          infer _R
        >
      ? Effect.Effect<A, EditorError>
      : never;

// Every RPC of the contract, called with its own payload. A new RPC needs no code here.
type Remote = {
  readonly [R in Rpcs as R["_tag"]]: (payload: Rpc.PayloadConstructor<R>) => Answer<R>;
};

// The calls that take something the wire does not: a draft is checked against the script's schema
// first, and a draft that fails never leaves.
type Checked = "saveScript" | "buildProgram";

export interface EditorClientShape extends Omit<Remote, Checked> {
  readonly saveScript: (input: {
    readonly name: string;
    readonly draft: DraftVideo;
  }) => Effect.Effect<
    { readonly problems: ReadonlyArray<string>; readonly state: VideoState },
    EditorError
  >;
  // Without a draft the saved script is built.
  readonly buildProgram: (input: {
    readonly name: string;
    readonly draft?: DraftVideo | undefined;
    readonly format: ProgramFormat;
  }) => Effect.Effect<Program, EditorError>;
  // Takes and dropped files are binary, so they go over plain HTTP and not through the socket.
  readonly uploadTake: (input: {
    readonly name: string;
    readonly part: number;
    readonly audio: Blob;
    readonly sentence?: number | undefined;
  }) => Effect.Effect<TakeOutcome, EditorError>;
  readonly uploadMedia: (input: {
    readonly name: string;
    readonly file: File;
  }) => Effect.Effect<UploadOutcome, EditorError>;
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

// The tags of the contract, and whether each answers with a stream.
const TAGS = Array.from(EditorRpcGroup.requests.values(), (rpc) => ({
  tag: rpc._tag,
  streams: RpcSchema.isStreamSchema(rpc.successSchema),
}));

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

  const send = rpc as unknown as Record<string, (payload: unknown) => unknown>;
  const remote = Object.fromEntries(
    TAGS.map(({ tag, streams }) => [
      tag,
      (payload: unknown) =>
        streams
          ? streamAsEditorError(send[tag]?.(payload) as Stream.Stream<unknown, unknown>)
          : asEditorError(send[tag]?.(payload) as Effect.Effect<unknown, unknown>).pipe(
              Effect.withSpan(`EditorClient.${tag}`),
            ),
    ]),
  ) as unknown as Remote;

  return EditorClient.of({
    ...remote,
    saveScript: Effect.fn("EditorClient.saveScript")(({ name, draft }) =>
      asEditorError(Effect.flatMap(checkDraft(draft), (video) => rpc.saveScript({ name, video }))),
    ),
    buildProgram: Effect.fn("EditorClient.buildProgram")(({ name, draft, format }) =>
      asEditorError(
        Effect.flatMap(
          draft === undefined ? Effect.succeed(undefined) : checkDraft(draft),
          (video) =>
            rpc.buildProgram({ name, format, ...(video === undefined ? {} : { draft: video }) }),
        ),
      ),
    ),
    uploadTake: Effect.fn("EditorClient.uploadTake")(({ name, part, audio, sentence }) =>
      asEditorError(
        Effect.flatMap(
          upload(
            `/api/videos/${encodeURIComponent(name)}/takes/${part}`,
            audio.type === "" ? new Blob([audio], { type: "audio/webm" }) : audio,
            sentence === undefined ? {} : { "x-sentence": String(sentence) },
          ),
          decodeTakeOutcome,
        ),
      ),
    ),
    uploadMedia: Effect.fn("EditorClient.uploadMedia")(({ name, file }) =>
      asEditorError(
        Effect.flatMap(
          upload(`/api/videos/${encodeURIComponent(name)}/media`, file, {
            "x-filename": file.name,
          }),
          decodeUploadOutcome,
        ),
      ),
    ),
  });
});

const notFaked = (method: string) =>
  `EditorClient.${method} is not faked in this test. Pass it to EditorClient.layerTest.`;

// Every method dies naming itself. A test that does not show the library needs no summaries.
const unfaked = {
  ...Object.fromEntries(
    [...TAGS, { tag: "uploadTake", streams: false }, { tag: "uploadMedia", streams: false }].map(
      ({ tag, streams }) => [
        tag,
        () => (streams ? Stream.die(notFaked(tag)) : Effect.die(notFaked(tag))),
      ],
    ),
  ),
  listSummaries: () => Effect.succeed([]),
} as unknown as EditorClientShape;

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
