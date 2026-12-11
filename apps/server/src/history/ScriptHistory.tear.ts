// A tear model test of ScriptHistory: saves, followed chat turns, undo and redo against the real
// service on a real folder, in seeded orders, up to three at a time, with every change announced
// logged. `pnpm --filter @sketchcast/server test:tear` runs it; the TLA+ model in
// .claude/skills/verify-script-history checks a copy of this code, this test the code itself.
import { assert, choice, host, test, type Choice } from "@anomaly/tear/mbt";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as ManagedRuntime from "effect/ManagedRuntime";
import * as Path from "effect/Path";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import { ScriptHistory, layer, type ScriptChange } from "./ScriptHistory.ts";

const NAME = "v";
// The agent's first write lands about 30 ms into a turn. An undo or redo started in the same step
// waits one of these first, so some start right before it, some right after.
const UNDO_WAITS = [0, 28, 30, 31, 32, 33, 34, 36];

type Act =
  | { readonly op: "save"; readonly title: string }
  | { readonly op: "chat"; readonly titles: ReadonlyArray<string> }
  | { readonly op: "undo"; readonly wait: number }
  | { readonly op: "redo"; readonly wait: number };
type Reply = { readonly ok: "done" | "nothing" } | { readonly died: string };
interface Snap {
  readonly script: string;
  readonly past: ReadonlyArray<string>;
  readonly future: ReadonlyArray<string>;
  // Titles the agent wrote that no change announced, or that were first announced as yours.
  readonly unannounced: ReadonlyArray<string>;
  readonly misattributed: ReadonlyArray<string>;
}
// What a trial saw: every title the agent wrote, and every change announced, in order.
interface Log {
  readonly agent: Array<string>;
  readonly changes: Array<ScriptChange>;
}

const servicesOn = (root: string) =>
  layer.pipe(
    Layer.provideMerge(VideoLibrary.layer),
    Layer.provide(ServerConfig.layerRoot(root)),
    Layer.provideMerge(NodeServices.layer),
  );

// The smallest script that decodes, as library.create writes it, under a title.
const scriptWith = (title: string) =>
  `${JSON.stringify(
    {
      title,
      parts: [{ name: "P", scenes: [{ type: "statement", text: "x", say: "One line." }] }],
    },
    null,
    2,
  )}\n`;

// What one writer does to the script, in the order the code does it.
const run = Effect.fn("ScriptHistoryTear.run")(function* (act: Act, log: Log) {
  const history = yield* ScriptHistory;
  const library = yield* VideoLibrary.VideoLibrary;
  const fs = yield* FileSystem.FileSystem;
  if (act.op === "undo" || act.op === "redo") {
    // Waits until about when the agent's first write lands, so the two can meet.
    yield* Effect.sleep(`${act.wait} millis`);
    yield* history[act.op](NAME, "you");
    return;
  }
  const file = yield* library.scriptFile(NAME);
  if (act.op === "save") {
    // Editor.saveScript: library.save inside history.change. The script's content is not checked
    // here, so the write is the save's own: beside the script, then renamed over it.
    const saved = Effect.andThen(
      fs.writeFileString(`${file}.saving`, scriptWith(act.title)),
      fs.rename(`${file}.saving`, file),
    );
    yield* history.change(NAME, "you", saved);
    return;
  }
  // AgentChat's turn: remember as claude, follow the script, the agent writes it, settle. The
  // agent runs the check between writes, so the watcher's debounce passes before the next one.
  const snapshot = yield* history.remember(NAME, "claude");
  yield* Effect.scoped(
    Effect.gen(function* () {
      yield* Effect.forkScoped(history.follow(NAME, "claude"));
      yield* Effect.sleep("30 millis");
      for (const title of act.titles) {
        log.agent.push(title);
        // edit_script / write_script: Editor.reviseScript, a change under the history's lock.
        const text = scriptWith(title);
        yield* history.change(
          NAME,
          "claude",
          library.rewrite(NAME, () => Effect.succeed(text)),
        );
        yield* Effect.sleep("200 millis");
      }
      yield* history.settle(NAME, snapshot);
    }),
  );
});

const replyOf = (exit: Exit.Exit<unknown, { readonly _tag: string }>): Reply => {
  if (Exit.isSuccess(exit)) return { ok: "done" };
  const failure = Cause.findErrorOption(exit.cause);
  if (failure._tag === "Some" && failure.value._tag === "NothingToRestore") {
    return { ok: "nothing" };
  }
  return { died: Cause.pretty(exit.cause).split("\n")[0] ?? "unknown" };
};

// A fresh library with one video, in the trial's own folder.
const libraryIn = Effect.fn("ScriptHistoryTear.libraryIn")(function* (dataDir: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectory({ directory: dataDir, prefix: "library-" });
  const video = path.join(root, "videos", NAME);
  yield* fs.makeDirectory(video, { recursive: true });
  yield* fs.writeFileString(path.join(video, "script.json"), scriptWith("start"));
  return { root, video };
});

// The script and both snapshot folders. Snapshot names lose their clock stamp, so a replay sees
// the same snapshot.
const titleOf = (title: string) => JSON.stringify(title);
const observed = Effect.fn("ScriptHistoryTear.observed")(function* (video: string, log: Log) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const listed = (dir: string) =>
    fs.readDirectory(path.join(video, dir)).pipe(
      Effect.map((files) => files.toSorted().map((file) => file.replace(/^\d+-/, ""))),
      Effect.orElseSucceed((): ReadonlyArray<string> => []),
    );
  // The change that first showed each title the agent wrote.
  const firstShown = (title: string) =>
    log.changes.find((change) => change.edits.some((edit) => edit.after === titleOf(title)));
  return {
    script: yield* fs.readFileString(path.join(video, "script.json")),
    past: yield* listed(".history"),
    future: yield* listed(".redo"),
    unannounced: log.agent.filter((title) => firstShown(title) === undefined),
    misattributed: log.agent.filter((title) => firstShown(title)?.by === "you"),
  } satisfies Snap;
});

// Every change the history announces, into the trial's log.
const collect = Effect.fn("ScriptHistoryTear.collect")(function* (log: Log) {
  const history = yield* ScriptHistory;
  yield* history
    .changes(NAME)
    .pipe(Stream.runForEach((change) => Effect.sync(() => log.changes.push(change))));
});

const history = host({
  open: async (ctx) => {
    const { root, video } = await Effect.runPromise(
      libraryIn(ctx.dataDir).pipe(Effect.provide(NodeServices.layer)),
    );
    const runtime = ManagedRuntime.make(servicesOn(root));
    const log: Log = { agent: [], changes: [] };
    runtime.runFork(collect(log));
    await runtime.runPromise(Effect.sleep("20 millis"));
    return { video, runtime, log };
  },
  act: async (app, action: Act): Promise<Reply> =>
    replyOf(await app.runtime.runPromiseExit(run(action, app.log))),
  // Editor.commands.ts queues saves one at a time and undo/redo one at a time, but a save, an
  // undo and a chat turn can run at once. A round keeps that: each queue in order, queues together.
  round: async (app, actions: Act[]) => {
    const queueOf = (a: Act) => (a.op === "undo" || a.op === "redo" ? "restore" : a.op);
    const replies: Reply[] = Array.from({ length: actions.length });
    const queues = Map.groupBy(actions.keys(), (i) => queueOf(actions[i]!));
    await Promise.all(
      [...queues.values()].map(async (indexes) => {
        for (const i of indexes) {
          replies[i] = replyOf(await app.runtime.runPromiseExit(run(actions[i]!, app.log)));
        }
      }),
    );
    return replies;
  },
  observe: (app): Promise<Snap> =>
    app.runtime.runPromise(Effect.andThen(Effect.sleep("10 millis"), observed(app.video, app.log))),
  close: (app) => app.runtime.dispose(),
});

export default test<Act, { saves: number }, { history: typeof history }>({
  id: "script-history",
  description:
    "Saves, chat turns that the history follows, undo and redo on one script, up to three at a time.",
  maxSteps: 10,
  concurrency: 3,
  hosts: { history },
  state: () => ({ saves: 0 }),
  choices(w): Choice<Act>[] {
    const title = `t${w.state.saves}`;
    return [
      choice<Act>({ op: "save", title }, 4),
      choice<Act>({ op: "chat", titles: [`c${w.state.saves}a`, `c${w.state.saves}b`] }, 6),
      ...UNDO_WAITS.map((wait) => choice<Act>({ op: "undo", wait })),
      ...UNDO_WAITS.map((wait) => choice<Act>({ op: "redo", wait })),
    ];
  },
  act(w, action) {
    if (action.op === "save" || action.op === "chat") w.state.saves += 1;
    w.hosts.history.send(action);
  },
  reply(_w, sent, reply) {
    const r = reply as Reply;
    assert("ok" in r, "no-request-dies", `${sent.action.op}: ${"died" in r ? r.died : ""}`);
  },
  check(w) {
    const { script, unannounced, misattributed } = w.snapshots.history;
    assert(unannounced.length === 0, "agent-writes-announced", unannounced.join(", "));
    assert(misattributed.length === 0, "agent-writes-told-as-claudes", misattributed.join(", "));
    let readable = true;
    try {
      JSON.parse(script);
    } catch {
      readable = false;
    }
    assert(readable, "script-readable", script);
  },
});
