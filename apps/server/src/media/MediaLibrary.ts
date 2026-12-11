import type { ScriptUnreadable, VideoNotFound } from "@sketchcast/contracts/errors";
import { linesOf } from "@sketchcast/core/speech";
import { voiceOf } from "@sketchcast/core/voice";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ServerConfig from "../config.ts";
import * as PipelineJobs from "../pipeline/PipelineJobs.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import { isVideoMedia, safeName, uploadFolderOf } from "./media.logic.ts";

export interface MediaFile {
  readonly path: string;
  readonly downloadAs?: string;
}

// What a media URL asks for, after the route has split it up.
export type MediaRequest =
  | { readonly kind: "asset"; readonly folder: "sfx" | "fonts"; readonly file: string }
  | { readonly kind: "shot"; readonly video: string; readonly file: string }
  | { readonly kind: "file"; readonly video: string; readonly segments: ReadonlyArray<string> }
  | {
      readonly kind: "clip";
      readonly video: string;
      readonly source: "ai" | "recorded";
      readonly hash: string;
    }
  | { readonly kind: "rendered"; readonly video: string; readonly download: boolean }
  | { readonly kind: "still"; readonly video: string; readonly scene: string }
  | {
      readonly kind: "voice";
      readonly video: string;
      readonly line: number;
      readonly source: Option.Option<"ai" | "recorded">;
    };

// The files of a video that the editor plays, shows and adds to.
export class MediaLibrary extends Context.Service<
  MediaLibrary,
  {
    // The file a request names, if the request stays inside the folder it may read.
    readonly locate: (
      request: MediaRequest,
    ) => Effect.Effect<Option.Option<MediaFile>, VideoNotFound | ScriptUnreadable>;
    // Stores a picture, a recording or a music file dropped into the editor.
    readonly add: (input: {
      readonly video: string;
      readonly fileName: string;
      readonly bytes: Uint8Array;
    }) => Effect.Effect<
      { readonly image: string; readonly said?: string },
      VideoNotFound | ScriptUnreadable
    >;
  }
>()("@sketchcast/server/media/MediaLibrary") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const library = yield* VideoLibrary.VideoLibrary;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const jobs = yield* PipelineJobs.PipelineJobs;

  const some = (file: string, downloadAs?: string): Option.Option<MediaFile> =>
    Option.some(downloadAs === undefined ? { path: file } : { path: file, downloadAs });

  const locate = Effect.fn("MediaLibrary.locate")(function* (request: MediaRequest) {
    if (request.kind === "asset") {
      return some(path.join(config.root, "assets", request.folder, safeName(request.file)));
    }
    const dir = yield* library.dirOf(request.video);
    switch (request.kind) {
      case "shot":
        return some(path.join(dir, "shots", safeName(request.file)));
      case "file":
        return path.resolveWithin(dir, path.join(...request.segments)).pipe(
          Option.filter(isVideoMedia),
          Option.map((file) => ({ path: file })),
        );
      case "clip":
        return some(
          path.join(
            dir,
            request.source === "recorded" ? "recorded" : "voice",
            `${request.hash.replace(/\W/g, "")}.mp3`,
          ),
        );
      case "rendered": {
        const file = path.join(dir, "out", `${request.video}.mp4`);
        if (!request.download) return some(file);
        const video = yield* library.load(request.video);
        return some(file, `${video.title.replace(/[^\w .-]/g, "")}.mp4`);
      }
      case "still":
        return some(
          path.join(dir, "out", "stills", `${safeName(request.scene).padStart(2, "0")}.png`),
        );
      case "voice": {
        const line = linesOf(yield* library.load(request.video))[request.line];
        if (line === undefined) return Option.none();
        const voice = voiceOf(dir, line);
        // Without a source you hear the version the video uses.
        const wanted = Option.match(request.source, {
          onNone: () => voice.file,
          onSome: (source) => (source === "ai" ? voice.ai : voice.recorded),
        });
        return wanted === undefined ? Option.none() : some(wanted);
      }
    }
  });

  // A recording made in the browser has no length in its header. Rewriting the container adds it.
  const addLength = Effect.fnUntraced(function* (file: string) {
    const fixed = path.join(path.dirname(file), `.fixed-${path.basename(file)}`);
    const code = yield* spawner
      .exitCode(
        ChildProcess.make("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-c", "copy", fixed]),
      )
      .pipe(Effect.option);
    if (Option.isSome(code) && code.value === ChildProcessSpawner.ExitCode(0)) {
      yield* fs.rename(fixed, file);
    } else {
      yield* fs.remove(fixed, { force: true });
    }
  }, Effect.orDie);

  // The first free name of "clip.webm", "clip-2.webm", "clip-3.webm"... with the bytes in it.
  // Creating the file fails when the name is taken, so two uploads never share a file and a new
  // upload never replaces one a scene uses.
  const claim = Effect.fnUntraced(function* (folder: string, wanted: string, bytes: Uint8Array) {
    const dot = wanted.lastIndexOf(".");
    const [stem, extension] = dot > 0 ? [wanted.slice(0, dot), wanted.slice(dot)] : [wanted, ""];
    for (let n = 1; ; n++) {
      const name = n === 1 ? wanted : `${stem}-${n}${extension}`;
      const created = yield* fs.writeFile(path.join(folder, name), bytes, { flag: "wx" }).pipe(
        Effect.as(true),
        Effect.catchReason("PlatformError", "AlreadyExists", () => Effect.succeed(false)),
      );
      if (created) return name;
    }
  }, Effect.orDie);

  const add = Effect.fn("MediaLibrary.add")(function* (input: {
    readonly video: string;
    readonly fileName: string;
    readonly bytes: Uint8Array;
  }) {
    const dir = yield* library.dirOf(input.video);
    // No hidden names: ".fixed-" files are addLength's own.
    const wanted = input.fileName.replace(/[^\w.-]/g, "-").replace(/^\.+/, "") || "file";
    const folder = uploadFolderOf(wanted);
    yield* fs.makeDirectory(path.join(dir, folder), { recursive: true }).pipe(Effect.orDie);
    const name = yield* claim(path.join(dir, folder), wanted, input.bytes);
    const file = path.join(dir, folder, name);
    if (folder === "clips" && name.endsWith(".webm")) yield* addLength(file);
    // Footage filmed in the editor is listened to once, so its caption starts as what was said.
    const said =
      folder === "clips" && name.startsWith("camera-") && !(yield* library.load(input.video)).manual
        ? yield* jobs.caption(file).pipe(Effect.orElseSucceed(() => ""))
        : "";
    return { image: `${folder}/${name}`, ...(said ? { said } : {}) };
  });

  return MediaLibrary.of({ locate, add });
});

export const layer = Layer.effect(MediaLibrary, make);
