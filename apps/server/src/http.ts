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
  const contentType = contentTypeOf(file.path);
  const headers = {
    // Keep SVG artwork inert even when opened directly as a document.
    ...(contentType === "image/svg+xml"
      ? {
          "Content-Security-Policy":
            "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
        }
      : {}),
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    ...(file.downloadAs
      ? { "Content-Disposition": `attachment; filename="${file.downloadAs}"` }
      : {}),
    ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${size}` } : {}),
  };
  return yield* HttpServerResponse.file(file.path, {
    status: range ? 206 : 200,
    contentType,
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
    const sentence = request.headers["x-sentence"];
    if (sentence !== undefined && !/^\d+$/.test(sentence)) return notFound;
    const audio = new Uint8Array(yield* request.arrayBuffer);
    return yield* editor
      .recordTake({
        name,
        part: Number(part),
        ...(sentence === undefined ? {} : { sentence: Number(sentence) }),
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

const layerFinish = HttpRouter.add(
  "GET",
  "/api/videos/:name/finish",
  Effect.gen(function* () {
    const { name = "" } = yield* HttpRouter.params;
    const editor = yield* Editor.Editor;
    const state = yield* editor.getVideo(name);
    if (!state.rendered || state.stale)
      return HttpServerResponse.jsonUnsafe(
        { error: "Render the current script before opening the finishing editor." },
        { status: 409 },
      );
    const program = yield* editor.buildProgram({ name, format: "wide" });
    const footage = state.video.parts
      .flatMap((part) => part.scenes)
      .flatMap((scene, i) => {
        const timing = program.scenes[i];
        if (!timing || scene.type !== "clip" || !scene.sound) return [];
        return [
          {
            kind: "footage",
            src: "/media/" + encodeURIComponent(name) + "/file/" + scene.video,
            start: timing.start,
            length: timing.duration,
            rate: 1,
            volume: 1,
            offset: scene.from ?? 0,
          },
        ];
      });
    return HttpServerResponse.jsonUnsafe({
      title: state.video.title,
      version: state.rendered,
      scenes: program.scenes,
      clips: [...program.clips.filter((clip) => clip.src), ...footage],
      assets: [
        ...state.shots.map((file) => "shots/" + file),
        ...state.images.map((file) => "images/" + file),
        ...state.clips.map((file) => "clips/" + file),
      ],
    });
  }).pipe(Effect.catch((error) => Effect.succeed(failed(error, 422)))),
);
export const layerRoutes = Layer.mergeAll(
  layerFinish,
  layerMediaRoute,
  layerTakeRoute,
  layerUploadRoute,
);
