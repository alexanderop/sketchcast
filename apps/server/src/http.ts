import { TakeOutcome, UploadOutcome } from "@sketchcast/contracts/state";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";

import * as Editor from "./editor/Editor.ts";
import { byteRangeOf, contentTypeOf } from "./media/media.logic.ts";
import * as MediaLibrary from "./media/MediaLibrary.ts";
import { mediaRequestOf } from "./media/mediaRoute.logic.ts";

const notFound = HttpServerResponse.jsonUnsafe({ error: "Not found" }, { status: 404 });
const failed = (error: { readonly message: string }, status: number) =>
  HttpServerResponse.jsonUnsafe({ error: error.message }, { status });

const requestUrl = (request: HttpServerRequest.HttpServerRequest) =>
  new URL(request.url, "http://localhost");

const encodeTakeOutcome = Schema.encodeEffect(TakeOutcome);
const encodeUploadOutcome = Schema.encodeEffect(UploadOutcome);

// Browsers seek in audio and video with Range requests.
const fileResponse = Effect.fn("http.fileResponse")(function* (
  file: MediaLibrary.MediaFile,
  rangeHeader: string | undefined,
) {
  const fs = yield* FileSystem.FileSystem;
  const info = yield* fs.stat(file.path).pipe(Effect.option);
  if (Option.isNone(info)) return notFound;
  const size = Number(info.value.size);
  const range = byteRangeOf(rangeHeader, size);
  const headers = {
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    ...(file.downloadAs
      ? { "Content-Disposition": `attachment; filename="${file.downloadAs}"` }
      : {}),
    ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${size}` } : {}),
  };
  return yield* HttpServerResponse.file(file.path, {
    status: range ? 206 : 200,
    contentType: contentTypeOf(file.path),
    headers,
    ...(range ? { offset: range.start, bytesToRead: range.end - range.start + 1 } : {}),
  }).pipe(Effect.orElseSucceed(() => notFound));
});

const layerMediaRoute = HttpRouter.add(
  "GET",
  "/media/*",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const media = yield* MediaLibrary.MediaLibrary;
    const wanted = mediaRequestOf(requestUrl(request));
    if (Option.isNone(wanted)) return notFound;
    const file = yield* media.locate(wanted.value).pipe(Effect.option);
    return Option.isSome(file) && Option.isSome(file.value)
      ? yield* fileResponse(file.value.value, request.headers.range)
      : notFound;
  }),
);

// One take of a whole part, as the recorder produced it.
const layerTakeRoute = HttpRouter.add(
  "POST",
  "/api/videos/:name/takes/:part",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const editor = yield* Editor.Editor;
    const { name = "", part = "" } = yield* HttpRouter.params;
    if (!/^\d+$/.test(part)) return notFound;
    const audio = new Uint8Array(yield* request.arrayBuffer);
    return yield* editor
      .recordTake({
        name,
        part: Number(part),
        audio,
        contentType: request.headers["content-type"] ?? "",
      })
      .pipe(
        Effect.flatMap(encodeTakeOutcome),
        Effect.map((outcome) => HttpServerResponse.jsonUnsafe(outcome)),
        Effect.catchTags({
          VideoNotFound: (error) => Effect.succeed(failed(error, 404)),
          ScriptUnreadable: (error) => Effect.succeed(failed(error, 422)),
          PipelineFailed: (error) => Effect.succeed(failed(error, 422)),
        }),
      );
  }).pipe(Effect.orDie),
);

// A picture, a recording or a music file dropped into the editor. Its name comes in a header.
const layerUploadRoute = HttpRouter.add(
  "POST",
  "/api/videos/:name/media",
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const editor = yield* Editor.Editor;
    const { name = "" } = yield* HttpRouter.params;
    const bytes = new Uint8Array(yield* request.arrayBuffer);
    return yield* editor
      .addMedia({ video: name, fileName: request.headers["x-filename"] ?? "shot.png", bytes })
      .pipe(
        Effect.flatMap(encodeUploadOutcome),
        Effect.map((outcome) => HttpServerResponse.jsonUnsafe(outcome)),
        Effect.catchTags({
          VideoNotFound: (error) => Effect.succeed(failed(error, 404)),
          ScriptUnreadable: (error) => Effect.succeed(failed(error, 422)),
        }),
      );
  }).pipe(Effect.orDie),
);

export const layerRoutes = Layer.mergeAll(layerMediaRoute, layerTakeRoute, layerUploadRoute);
