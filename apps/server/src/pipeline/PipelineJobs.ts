import { PipelineFailed } from "@sketchcast/contracts/errors";
import { TakeResult } from "@sketchcast/contracts/state";
import { RESULT_MARK } from "@sketchcast/core/job";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ServerConfig from "../config.ts";
import { lastLines } from "../pipeline.ts";

const Outcome = <Value extends Schema.Top>(value: Value) =>
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ ok: Schema.tag(true), value }),
      Schema.Struct({ ok: Schema.tag(false), error: Schema.String }),
    ]),
  );

const Nothing = Outcome(Schema.Null);
const Rendered = Outcome(
  Schema.Struct({ errors: Schema.Array(Schema.String), warnings: Schema.Array(Schema.String) }),
);
const Cut = Outcome(Schema.Array(TakeResult));
const Caption = Outcome(Schema.String);

const decodeNothing = Schema.decodeUnknownEffect(Nothing);
const decodeRendered = Schema.decodeUnknownEffect(Rendered);
const decodeCut = Schema.decodeUnknownEffect(Cut);
const decodeCaption = Schema.decodeUnknownEffect(Caption);
const encodeJob = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

// The slow steps of the pipeline: the voice, a render, a thumbnail, cutting a take. Each runs as
// its own process, because the pipeline is synchronous and a step takes minutes: run inside the
// server it would stop every open editor from hearing back, and their connections would drop.
export class PipelineJobs extends Context.Service<
  PipelineJobs,
  {
    readonly voice: (name: string) => Effect.Effect<void, PipelineFailed>;
    readonly voiceLine: (name: string, line: number) => Effect.Effect<void, PipelineFailed>;
    // HyperFrames' warnings. Its errors fail the job.
    readonly render: (name: string) => Effect.Effect<ReadonlyArray<string>, PipelineFailed>;
    readonly thumbnail: (name: string) => Effect.Effect<void, PipelineFailed>;
    readonly take: (input: {
      readonly name: string;
      readonly part: number;
      readonly sentence?: number;
      // The take's file name inside the video's takes folder.
      readonly take: string;
    }) => Effect.Effect<ReadonlyArray<TakeResult>, PipelineFailed>;
    readonly caption: (file: string) => Effect.Effect<string, PipelineFailed>;
  }
>()("@sketchcast/server/pipeline/PipelineJobs") {}

const make = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const config = yield* ServerConfig.ServerConfig;

  // The line the job printed last, after the marker.
  const run = Effect.fnUntraced(function* (operation: string, job: object) {
    const failed = (detail: string) => new PipelineFailed({ operation, detail });
    const argument = yield* encodeJob(job).pipe(Effect.mapError((error) => failed(error.message)));
    const output = yield* Effect.gen(function* () {
      const handle = yield* spawner.spawn(
        ChildProcess.make("node", ["packages/core/src/job.ts", argument], { cwd: config.root }),
      );
      return yield* handle.all.pipe(Stream.decodeText(), Stream.mkString);
    }).pipe(
      Effect.scoped,
      Effect.mapError((error) => failed(`The step could not be started: ${error.message}`)),
    );
    const marked = output.lastIndexOf(RESULT_MARK);
    if (marked === -1) return yield* failed(lastLines(output));
    return Option.getOrElse(
      Option.fromNullishOr(output.slice(marked + RESULT_MARK.length).split("\n")[0]),
      () => "",
    );
  });

  const settle = <A>(
    operation: string,
    outcome:
      | { readonly ok: true; readonly value: A }
      | { readonly ok: false; readonly error: string },
  ) =>
    outcome.ok
      ? Effect.succeed(outcome.value)
      : Effect.fail(new PipelineFailed({ operation, detail: outcome.error }));

  const unreadable = (operation: string) => (error: Schema.SchemaError) =>
    new PipelineFailed({
      operation,
      detail: `The step answered something unexpected: ${error.message}`,
    });

  const voice = Effect.fn("PipelineJobs.voice")(function* (name: string) {
    const line = yield* run("voice", { op: "voice", name });
    const outcome = yield* decodeNothing(line).pipe(Effect.mapError(unreadable("voice")));
    yield* settle("voice", outcome);
  });

  const voiceLine = Effect.fn("PipelineJobs.voiceLine")(function* (name: string, index: number) {
    const line = yield* run("voice", { op: "voiceLine", name, line: index });
    const outcome = yield* decodeNothing(line).pipe(Effect.mapError(unreadable("voice")));
    yield* settle("voice", outcome);
  });

  const render = Effect.fn("PipelineJobs.render")(function* (name: string) {
    const line = yield* run("render", { op: "render", name });
    const outcome = yield* decodeRendered(line).pipe(Effect.mapError(unreadable("render")));
    const { errors, warnings } = yield* settle("render", outcome);
    if (errors.length > 0) {
      return yield* new PipelineFailed({ operation: "build", detail: errors.join("\n") });
    }
    return warnings;
  });

  const thumbnail = Effect.fn("PipelineJobs.thumbnail")(function* (name: string) {
    const line = yield* run("thumbnail", { op: "thumbnail", name });
    const outcome = yield* decodeNothing(line).pipe(Effect.mapError(unreadable("thumbnail")));
    yield* settle("thumbnail", outcome);
  });

  const take = Effect.fn("PipelineJobs.take")(function* (input: {
    readonly name: string;
    readonly part: number;
    readonly sentence?: number;
    readonly take: string;
  }) {
    const line = yield* run("take", { op: "take", ...input });
    const outcome = yield* decodeCut(line).pipe(Effect.mapError(unreadable("take")));
    return yield* settle("take", outcome);
  });

  const caption = Effect.fn("PipelineJobs.caption")(function* (file: string) {
    const line = yield* run("transcribe", { op: "caption", file });
    const outcome = yield* decodeCaption(line).pipe(Effect.mapError(unreadable("transcribe")));
    return yield* settle("transcribe", outcome);
  });

  return PipelineJobs.of({ voice, voiceLine, render, thumbnail, take, caption });
});

export const layer = Layer.effect(PipelineJobs, make);
