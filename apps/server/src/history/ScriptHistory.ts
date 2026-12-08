import { NothingToRestore, type VideoNotFound } from "@sketchcast/contracts/errors";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as VideoLibrary from "../video/VideoLibrary.ts";

const KEPT = 50;

const parseJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

const sameScript = (before: string, after: string) =>
  before === after ||
  Option.getOrElse(Option.zipWith(parseJson(before), parseJson(after), Equal.equals), () => false);

export type Author = "you" | "claude";

// One history for every change to a script, whoever made it: the editor, the chat, or an agent
// in a terminal.
export class ScriptHistory extends Context.Service<
  ScriptHistory,
  {
    // Call before changing the script. Returns the snapshot that `settle` compares against.
    readonly remember: (name: string, by: Author) => Effect.Effect<string, VideoNotFound>;
    // Whether the script differs from the snapshot. An identical snapshot is dropped again.
    readonly settle: (name: string, snapshot: string) => Effect.Effect<boolean, VideoNotFound>;
    readonly steps: (
      name: string,
    ) => Effect.Effect<{ readonly undo: number; readonly redo: number }, VideoNotFound>;
    readonly undo: (name: string) => Effect.Effect<void, VideoNotFound | NothingToRestore>;
    readonly redo: (name: string) => Effect.Effect<void, VideoNotFound | NothingToRestore>;
  }
>()("@sketchcast/server/history/ScriptHistory") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const library = yield* VideoLibrary.VideoLibrary;

  const folders = (name: string) =>
    Effect.map(library.dirOf(name), (dir) => ({
      script: path.join(dir, "script.json"),
      past: path.join(dir, ".history"),
      future: path.join(dir, ".redo"),
    }));

  const snapshots = (dir: string) =>
    fs.exists(dir).pipe(
      Effect.flatMap((exists) => (exists ? fs.readDirectory(dir) : Effect.succeed([]))),
      Effect.map((files) => files.filter((file) => file.endsWith(".json")).toSorted()),
      Effect.orDie,
    );

  const push = Effect.fnUntraced(function* (dir: string, script: string, label: string) {
    yield* fs.makeDirectory(dir, { recursive: true });
    const taken = yield* snapshots(dir);
    // Two snapshots in one millisecond must still sort in the order they were taken.
    const now = yield* Clock.currentTimeMillis;
    const stamp = Math.max(now, Number.parseInt(taken.at(-1) ?? "0", 10) + 1);
    const file = path.join(dir, `${stamp}-${label}.json`);
    yield* fs.copyFile(script, file);
    return file;
  }, Effect.orDie);

  const trim = Effect.fnUntraced(function* (dir: string) {
    const taken = yield* snapshots(dir);
    yield* Effect.forEach(taken.slice(0, -KEPT), (old) => fs.remove(path.join(dir, old)));
  }, Effect.orDie);

  const pop = Effect.fnUntraced(function* (dir: string, script: string, last: string) {
    yield* fs.copyFile(path.join(dir, last), script);
    yield* fs.remove(path.join(dir, last));
  }, Effect.orDie);

  const remember = Effect.fn("ScriptHistory.remember")(function* (name: string, by: Author) {
    const { script, past } = yield* folders(name);
    return yield* push(past, script, by);
  });

  const settle = Effect.fn("ScriptHistory.settle")(function* (name: string, snapshot: string) {
    const { script, past, future } = yield* folders(name);
    const [before, after] = yield* Effect.all([
      fs.readFileString(snapshot),
      fs.readFileString(script),
    ]).pipe(Effect.orDie);
    if (sameScript(before, after)) {
      yield* fs.remove(snapshot).pipe(Effect.orDie);
      return false;
    }
    yield* fs.remove(future, { recursive: true, force: true }).pipe(Effect.orDie);
    yield* trim(past);
    return true;
  });

  const steps = Effect.fn("ScriptHistory.steps")(function* (name: string) {
    const { past, future } = yield* folders(name);
    const [undo, redo] = yield* Effect.all([snapshots(past), snapshots(future)]);
    return { undo: undo.length, redo: redo.length };
  });

  const restore = (direction: "undo" | "redo") =>
    Effect.fn(`ScriptHistory.${direction}`)(function* (name: string) {
      const { script, past, future } = yield* folders(name);
      const [from, to] = direction === "undo" ? [past, future] : [future, past];
      const last = (yield* snapshots(from)).at(-1);
      if (last === undefined) return yield* new NothingToRestore({ direction });
      yield* push(to, script, direction === "undo" ? "redo" : "you");
      yield* trim(to);
      yield* pop(from, script, last);
    });

  return ScriptHistory.of({
    remember,
    settle,
    steps,
    undo: restore("undo"),
    redo: restore("redo"),
  });
});

export const layer = Layer.effect(ScriptHistory, make);
