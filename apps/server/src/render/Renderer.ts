import {
  PipelineFailed,
  type ScriptUnreadable,
  type VideoNotFound,
} from "@sketchcast/contracts/errors";
import { buildProgram } from "@sketchcast/core/program";
import type { Program, ProgramFormat } from "@sketchcast/contracts/state";
import type { Video } from "@sketchcast/contracts/video";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ServerConfig from "../config.ts";
import { runPipelinePromise } from "../pipeline.ts";
import * as PipelineJobs from "../pipeline/PipelineJobs.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import { lastLines } from "./renderer.logic.ts";

type RenderError = VideoNotFound | ScriptUnreadable | PipelineFailed;

// Everything that turns a script into pictures: the live program, the stills, the final video.
export class Renderer extends Context.Service<
  Renderer,
  {
    // The whole video as a page the browser plays live. `draft` is the script as it is being edited.
    readonly program: (input: {
      readonly name: string;
      readonly draft?: Video;
      readonly format: ProgramFormat;
    }) => Effect.Effect<Program, RenderError>;
    // Builds, takes the stills and renders the video. Returns HyperFrames' warnings.
    readonly render: (name: string) => Effect.Effect<ReadonlyArray<string>, RenderError>;
    // Returns the thumbnail's path inside the video's folder, with a cache-busting query.
    readonly thumbnail: (name: string) => Effect.Effect<string, RenderError>;
    readonly short: (name: string, part?: number) => Effect.Effect<string, RenderError>;
  }
>()("@sketchcast/server/render/Renderer") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const config = yield* ServerConfig.ServerConfig;
  const library = yield* VideoLibrary.VideoLibrary;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const jobs = yield* PipelineJobs.PipelineJobs;

  const program = Effect.fn("Renderer.program")(function* (input: {
    readonly name: string;
    readonly draft?: Video;
    readonly format: ProgramFormat;
  }) {
    yield* library.dirOf(input.name);
    const video = input.draft ?? (yield* library.load(input.name));
    return yield* runPipelinePromise("program", () =>
      buildProgram(input.name, video, input.format),
    );
  });

  const render = Effect.fn("Renderer.render")(function* (name: string) {
    yield* library.dirOf(name);
    return yield* jobs.render(name);
  });

  const thumbnail = Effect.fn("Renderer.thumbnail")(function* (name: string) {
    yield* library.dirOf(name);
    yield* jobs.thumbnail(name);
    return `out/thumbnail.png?v=${yield* Clock.currentTimeMillis}`;
  });

  // A Short lays every scene out for a tall picture. It runs as its own process, so it cannot
  // change the shape of the live monitor.
  const short = Effect.fn("Renderer.short")(function* (name: string, part?: number) {
    const dir = yield* library.dirOf(name);
    const file = `${name}-short${part ? `-${part}` : ""}.mp4`;
    const ran = yield* Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make(
          "node",
          ["packages/core/src/cli.ts", name, "short", ...(part ? ["--part", String(part)] : [])],
          { cwd: config.root },
        ),
      );
      const output = yield* handle.all.pipe(Stream.decodeText(), Stream.mkString);
      const code = yield* handle.exitCode;
      return { output, ok: code === ChildProcessSpawner.ExitCode(0) };
    }).pipe(
      Effect.scoped,
      Effect.orElseSucceed(() => ({ output: "The Short could not be started.", ok: false })),
    );
    const made = yield* fs.exists(path.join(dir, "out", file)).pipe(Effect.orDie);
    if (!ran.ok || !made) {
      return yield* new PipelineFailed({ operation: "short", detail: lastLines(ran.output, 4) });
    }
    return `out/${file}?v=${yield* Clock.currentTimeMillis}`;
  });

  return Renderer.of({ program, render, thumbnail, short });
});

export const layer = Layer.effect(Renderer, make);
