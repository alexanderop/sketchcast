import { ScriptUnreadable, VideoNameRejected, VideoNotFound } from "@sketchcast/contracts/errors";
import { Video, type VideoFormat } from "@sketchcast/contracts/video";
import { folderFiles } from "@sketchcast/core/files.node";
import { checkVideo } from "@sketchcast/core/rules";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerConfig from "../config.ts";

const ScriptFile = Schema.fromJsonString(Video, { space: 2 });
const decodeScript = Schema.decodeUnknownEffect(ScriptFile);
const encodeScript = Schema.encodeEffect(ScriptFile);

const slugOf = (wanted: string) =>
  wanted
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export class VideoLibrary extends Context.Service<
  VideoLibrary,
  {
    readonly list: Effect.Effect<ReadonlyArray<string>>;
    // The folder of an existing video. A name that is not in the library never becomes a path.
    readonly dirOf: (name: string) => Effect.Effect<string, VideoNotFound>;
    readonly scriptFile: (name: string) => Effect.Effect<string, VideoNotFound>;
    readonly load: (name: string) => Effect.Effect<Video, VideoNotFound | ScriptUnreadable>;
    // Writes the script unless it breaks a rule, and returns the problems.
    readonly save: (
      name: string,
      video: Video,
    ) => Effect.Effect<ReadonlyArray<string>, VideoNotFound>;
    readonly create: (input: {
      readonly name: string;
      readonly title: string;
      readonly manual?: boolean;
      readonly format?: VideoFormat;
    }) => Effect.Effect<string, VideoNameRejected>;
    readonly version: (name: string) => Effect.Effect<number, VideoNotFound>;
  }
>()("@sketchcast/server/video/VideoLibrary") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const videos = config.videos;

  const list = Effect.gen(function* () {
    const names = yield* fs.readDirectory(videos);
    const withScript = yield* Effect.filter(names, (name) =>
      fs.exists(path.join(videos, name, "script.json")),
    );
    return withScript.toSorted();
  }).pipe(Effect.orDie);

  const dirOf = Effect.fn("VideoLibrary.dirOf")(function* (name: string) {
    const names = yield* list;
    if (!names.includes(name)) return yield* new VideoNotFound({ video: name });
    return path.join(videos, name);
  });

  const scriptFile = (name: string) =>
    Effect.map(dirOf(name), (dir) => path.join(dir, "script.json"));

  const load = Effect.fn("VideoLibrary.load")(function* (name: string) {
    const file = yield* scriptFile(name);
    const text = yield* fs.readFileString(file).pipe(Effect.orDie);
    return yield* decodeScript(text).pipe(
      Effect.mapError((error) => new ScriptUnreadable({ video: name, detail: error.message })),
    );
  });

  const write = (file: string, video: Video) =>
    encodeScript(video).pipe(
      Effect.flatMap((text) => fs.writeFileString(file, `${text}\n`)),
      Effect.orDie,
    );

  const save = Effect.fn("VideoLibrary.save")(function* (name: string, video: Video) {
    const dir = yield* dirOf(name);
    const problems = checkVideo(video, folderFiles(dir), video.manual === true);
    if (problems.length === 0) yield* write(path.join(dir, "script.json"), video);
    return problems;
  });

  const create = Effect.fn("VideoLibrary.create")(function* (input: {
    readonly name: string;
    readonly title: string;
    readonly manual?: boolean;
    readonly format?: VideoFormat;
  }) {
    const slug = slugOf(input.name);
    if (!slug) return yield* new VideoNameRejected({ reason: "empty", video: input.name });
    if ((yield* list).includes(slug)) {
      return yield* new VideoNameRejected({ reason: "taken", video: slug });
    }
    const dir = path.join(videos, slug);
    yield* fs.makeDirectory(path.join(dir, "shots"), { recursive: true }).pipe(Effect.orDie);
    // One placeholder scene is the smallest script the check accepts.
    yield* write(path.join(dir, "script.json"), {
      title: input.title.trim() || slug,
      ...(input.manual ? { manual: true } : {}),
      ...(input.format ? { format: input.format } : {}),
      parts: input.manual
        ? [{ name: "Part 1", scenes: [] }]
        : [
            {
              name: "The problem",
              scenes: [
                {
                  type: "statement",
                  text: "A new video.",
                  say: "This is a placeholder until the script is written.",
                },
              ],
            },
          ],
    });
    return slug;
  });

  const version = Effect.fn("VideoLibrary.version")(function* (name: string) {
    const info = yield* fs.stat(yield* scriptFile(name)).pipe(Effect.orDie);
    return Option.match(info.mtime, { onNone: () => 0, onSome: (time) => time.getTime() });
  });

  return VideoLibrary.of({ list, dirOf, scriptFile, load, save, create, version });
});

export const layer = Layer.effect(VideoLibrary, make);
