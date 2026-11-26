import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import * as ServerConfig from "../config.ts";
import { eventsOfLine, firstReportOf, type AgentEvent } from "./claudeOutput.logic.ts";

const NOT_INSTALLED =
  "Could not start the `claude` command. Install Claude Code and sign in, then try again.";

// The Claude Code CLI on this machine, which runs on the owner's own subscription.
export class ClaudeCli extends Context.Service<
  ClaudeCli,
  {
    // Runs `claude` with these arguments in the repository and reports what it does. The process
    // is stopped when the stream is.
    readonly run: (args: ReadonlyArray<string>) => Stream.Stream<AgentEvent>;
  }
>()("@sketchcast/server/chat/ClaudeCli") {}

const make = Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const config = yield* ServerConfig.ServerConfig;

  const run = (args: ReadonlyArray<string>): Stream.Stream<AgentEvent> =>
    Stream.unwrap(
      Effect.gen(function* () {
        const spawned = yield* spawner
          .spawn(ChildProcess.make("claude", args, { cwd: config.root, stdin: "ignore" }))
          .pipe(Effect.option);
        if (Option.isNone(spawned)) {
          return Stream.make<[AgentEvent]>({ type: "error", text: NOT_INSTALLED });
        }
        const handle = spawned.value;
        const errors = yield* Ref.make("");
        const toolIds = new Set<string>();
        yield* handle.stderr.pipe(
          Stream.decodeText(),
          Stream.runForEach((chunk) => Ref.update(errors, (seen) => seen + chunk)),
          Effect.ignore,
          Effect.forkScoped,
        );
        const reported = handle.stdout.pipe(
          Stream.decodeText(),
          Stream.splitLines,
          Stream.flatMap((line) =>
            Stream.fromIterable(
              eventsOfLine(config.root, line).flatMap((event) => firstReportOf(toolIds, event)),
            ),
          ),
        );
        const failure = Stream.unwrap(
          Effect.gen(function* () {
            const code = yield* handle.exitCode;
            const said = (yield* Ref.get(errors)).trim();
            return code !== ChildProcessSpawner.ExitCode(0) && said
              ? Stream.make<[AgentEvent]>({ type: "error", text: said.slice(-400) })
              : Stream.empty;
          }),
        );
        return Stream.concat(reported, failure).pipe(
          Stream.catchCause((cause) =>
            Stream.make<[AgentEvent]>({ type: "error", text: Cause.pretty(cause).slice(-400) }),
          ),
        );
      }),
    );

  return ClaudeCli.of({ run });
});

export const layer = Layer.effect(ClaudeCli, make);
