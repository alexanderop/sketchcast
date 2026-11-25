import { PipelineFailed } from "@sketchcast/contracts/errors";
import * as Effect from "effect/Effect";

const detailOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

// The pipeline in @sketchcast/core is synchronous and throws; this is its one way into Effect.
export const runPipeline = <A>(operation: string, run: () => A) =>
  Effect.try({
    try: run,
    catch: (cause) => new PipelineFailed({ operation, detail: detailOf(cause) }),
  });

export const runPipelinePromise = <A>(operation: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new PipelineFailed({ operation, detail: detailOf(cause) }),
  });
