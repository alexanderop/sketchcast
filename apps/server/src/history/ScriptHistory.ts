import { NothingToRestore, type VideoNotFound } from "@sketchcast/contracts/errors";
import type { Author, ScriptEdit } from "@sketchcast/contracts/state";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Stream from "effect/Stream";

import * as VideoLibrary from "../video/VideoLibrary.ts";
import { diffScripts } from "./scriptDiff.logic.ts";

const KEPT = 50;

// A change to a script that landed, with who made it and what it touched.
export interface ScriptChange {
  readonly by: Author;
  readonly edits: ReadonlyArray<ScriptEdit>;
}

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// The edits between two texts of a script. A text that is not JSON yet, as in the middle of a
// write, gives none.
const editsBetween = (before: string, after: string): ReadonlyArray<ScriptEdit> => {
  const [was, now] = [parsed(before), parsed(after)];
  return was === undefined || now === undefined ? [] : diffScripts(was, now);
};

// Who took a snapshot, from its file name: `<stamp>-<author>.json`.
const authorOf = (snapshot: string): Author =>
  snapshot.endsWith("-claude.json") ? "claude" : "you";

// One history for every change to a script, whoever made it: the editor, the chat, or an agent
// in a terminal.
export class ScriptHistory extends Context.Service<
  ScriptHistory,
  {
    // Call before changing the script. Returns the snapshot that `settle` compares against.
    readonly remember: (name: string, by: Author) => Effect.Effect<string, VideoNotFound>;
    // Whether the script differs from the snapshot, and what changed since it. An identical
    // snapshot is dropped again. What was not announced yet is announced as the snapshot's
    // author's.
    readonly settle: (
      name: string,
      snapshot: string,
    ) => Effect.Effect<
      { readonly changed: boolean; readonly edits: ReadonlyArray<ScriptEdit> },
      VideoNotFound
    >;
    // Looks at the script on disk and announces what changed since the last announcement, as
    // `by`'s. Used while an agent writes the file itself.
    readonly notice: (name: string, by: Author) => Effect.Effect<void, VideoNotFound>;
    // Notices every write to the script, as `by`'s, until it is interrupted.
    readonly follow: (name: string, by: Author) => Effect.Effect<void>;
    // Every change announced for a video from now on.
    readonly changes: (name: string) => Stream.Stream<ScriptChange>;
    readonly steps: (
      name: string,
    ) => Effect.Effect<{ readonly undo: number; readonly redo: number }, VideoNotFound>;
    // Each answers with what it changed, and announces it as `by`'s.
    readonly undo: (
      name: string,
      by: Author,
    ) => Effect.Effect<ReadonlyArray<ScriptEdit>, VideoNotFound | NothingToRestore>;
    readonly redo: (
      name: string,
      by: Author,
    ) => Effect.Effect<ReadonlyArray<ScriptEdit>, VideoNotFound | NothingToRestore>;
    // Puts one snapshot from `remember` back, however many were taken after it, as an undo would.
    readonly revert: (
      name: string,
      snapshot: string,
      by: Author,
    ) => Effect.Effect<ReadonlyArray<ScriptEdit>, VideoNotFound | NothingToRestore>;
  }
>()("@sketchcast/server/history/ScriptHistory") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const library = yield* VideoLibrary.VideoLibrary;
  const announced = yield* PubSub.unbounded<{ readonly video: string } & ScriptChange>();
  // Per video, the script as it was last announced: the next change is told from it.
  const baselines = new Map<string, string>();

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
    yield* Effect.forEach([...taken, path.basename(file)].slice(0, -KEPT), (old) =>
      fs.remove(path.join(dir, old)),
    );
    return file;
  }, Effect.orDie);

  const pop = Effect.fnUntraced(function* (dir: string, script: string, last: string) {
    yield* fs.copyFile(path.join(dir, last), script);
    yield* fs.remove(path.join(dir, last));
  }, Effect.orDie);

  const read = (file: string) => fs.readFileString(file).pipe(Effect.orDie);

  // Tells what changed since the last announcement. A script that cannot be read yet is left for
  // the next look.
  const announce = Effect.fnUntraced(function* (name: string, by: Author, now: string) {
    const before = baselines.get(name);
    if (before === undefined || parsed(now) === undefined) {
      if (parsed(now) !== undefined) baselines.set(name, now);
      return;
    }
    if (before === now) return;
    baselines.set(name, now);
    const edits = editsBetween(before, now);
    if (edits.length > 0) yield* PubSub.publish(announced, { video: name, by, edits });
  });

  const remember = Effect.fn("ScriptHistory.remember")(function* (name: string, by: Author) {
    const { script, past, future } = yield* folders(name);
    yield* fs.remove(future, { recursive: true, force: true }).pipe(Effect.orDie);
    const snapshot = yield* push(past, script, by);
    baselines.set(name, yield* read(script));
    return snapshot;
  });

  const settle = Effect.fn("ScriptHistory.settle")(function* (name: string, snapshot: string) {
    const { script } = yield* folders(name);
    const [before, after] = yield* Effect.all([read(snapshot), read(script)]);
    yield* announce(name, authorOf(snapshot), after);
    if (before !== after) return { changed: true, edits: editsBetween(before, after) };
    yield* fs.remove(snapshot).pipe(Effect.orDie);
    return { changed: false, edits: [] };
  });

  const notice = Effect.fn("ScriptHistory.notice")(function* (name: string, by: Author) {
    const { script } = yield* folders(name);
    yield* announce(name, by, yield* read(script));
  });

  const follow = Effect.fn("ScriptHistory.follow")(
    function* (name: string, by: Author) {
      const { script } = yield* folders(name);
      yield* fs.watch(path.dirname(script)).pipe(
        Stream.filter((event) => path.basename(event.path) === "script.json"),
        // An editor writes in a few steps: the change is looked at once they are done.
        Stream.debounce("120 millis"),
        Stream.runForEach(() => notice(name, by)),
      );
    },
    (effect) => Effect.ignore(effect),
  );

  const changes = (name: string) =>
    Stream.fromPubSub(announced).pipe(
      Stream.filter((change) => change.video === name),
      Stream.map(({ by, edits }): ScriptChange => ({ by, edits })),
    );

  const steps = Effect.fn("ScriptHistory.steps")(function* (name: string) {
    const { past, future } = yield* folders(name);
    const [undo, redo] = yield* Effect.all([snapshots(past), snapshots(future)]);
    return { undo: undo.length, redo: redo.length };
  });

  // Copies `from/last` over the script, keeping the script it replaces in `to`.
  const putBack = Effect.fnUntraced(function* (
    name: string,
    by: Author,
    [from, to, label]: readonly [string, string, string],
    last: string,
  ) {
    const { script } = yield* folders(name);
    const before = yield* read(script);
    // The undo is told from the script as it is now, whoever wrote it last.
    baselines.set(name, before);
    yield* push(to, script, label);
    yield* pop(from, script, last);
    const after = yield* read(script);
    yield* announce(name, by, after);
    return editsBetween(before, after);
  });

  const restore = (direction: "undo" | "redo") =>
    Effect.fn(`ScriptHistory.${direction}`)(function* (name: string, by: Author) {
      const { past, future } = yield* folders(name);
      const way =
        direction === "undo" ? ([past, future, "redo"] as const) : ([future, past, "you"] as const);
      const last = (yield* snapshots(way[0])).at(-1);
      if (last === undefined) return yield* new NothingToRestore({ direction });
      return yield* putBack(name, by, way, last);
    });

  const revert = Effect.fn("ScriptHistory.revert")(function* (
    name: string,
    snapshot: string,
    by: Author,
  ) {
    const { past, future } = yield* folders(name);
    const last = path.basename(snapshot);
    if (path.dirname(snapshot) !== past || !(yield* snapshots(past)).includes(last)) {
      return yield* new NothingToRestore({ direction: "undo" });
    }
    return yield* putBack(name, by, [past, future, "redo"], last);
  });

  return ScriptHistory.of({
    remember,
    settle,
    notice,
    follow,
    changes,
    steps,
    undo: restore("undo"),
    redo: restore("redo"),
    revert,
  });
});

export const layer = Layer.effect(ScriptHistory, make);
