import { PipelineFailed, type VideoNotFound } from "@sketchcast/contracts/errors";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as VideoLibrary from "../video/VideoLibrary.ts";
import { imageFileOf, OUTPUT_FILE, promptFor } from "./imagePrompt.logic.ts";

// Illustrations for a video, drawn by Codex's image tool on the owner's own subscription. One
// picture takes about a minute.
export class ImageMaker extends Context.Service<
  ImageMaker,
  {
    // Returns the picture's path inside the video's folder, like `images/sudoku-gap.png`.
    readonly make: (input: {
      readonly video: string;
      readonly name: string;
      readonly subject: string;
    }) => Effect.Effect<string, VideoNotFound | PipelineFailed>;
  }
>()("@sketchcast/server/image/ImageMaker") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const library = yield* VideoLibrary.VideoLibrary;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const model = yield* Config.String("SKETCHCAST_IMAGE_MODEL").pipe(
    Config.withDefault("gpt-6.2-sol"),
  );

  const failed = (detail: string) => new PipelineFailed({ operation: "image", detail });

  const makeImage = Effect.fn("ImageMaker.make")(function* (input: {
    readonly video: string;
    readonly name: string;
    readonly subject: string;
  }) {
    const dir = yield* library.dirOf(input.video);
    const file = imageFileOf(input.name);
    return yield* Effect.gen(function* () {
      // Codex works in a folder of its own, so it can write nothing but the picture.
      const work = yield* fs.makeTempDirectoryScoped({ prefix: "sketchcast-image-" });
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          "codex",
          [
            "exec",
            "--skip-git-repo-check",
            "--ephemeral",
            "-m",
            model,
            "-c",
            'model_reasoning_effort="medium"',
            "-s",
            "workspace-write",
            "-C",
            work,
            promptFor(input.subject),
          ],
          // Codex waits for more input when its stdin is left open.
          { cwd: work, stdin: "ignore" },
        ),
      );
      const log = yield* handle.all.pipe(Stream.decodeText(), Stream.mkString);
      const made = path.join(work, OUTPUT_FILE);
      if (!(yield* fs.exists(made))) {
        return yield* failed(
          `Codex made no picture.\n${log.trim().split("\n").slice(-4).join("\n")}`,
        );
      }
      yield* fs.makeDirectory(path.join(dir, "images"), { recursive: true });
      yield* fs.copyFile(made, path.join(dir, "images", file));
      return `images/${file}`;
    }).pipe(
      Effect.scoped,
      Effect.catchTags({
        PlatformError: (error) =>
          Effect.fail(failed(`The picture could not be made: ${error.message}`)),
      }),
    );
  });

  return ImageMaker.of({ make: makeImage });
});

export const layer = Layer.effect(ImageMaker, make);
