import { NothingToRestore, type VideoNotFound } from "@sketchcast/contracts/errors";
import type { Author, ScriptEdit } from "@sketchcast/contracts/state";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as VideoLibrary from "../video/VideoLibrary.ts";
import { editsBetween, parsed } from "./scriptDiff.logic.ts";

const KEPT = 50;

// A change to a script that landed, with who made it and what it touched.
export interface ScriptChange {
  readonly by: Author;
  readonly edits: ReadonlyArray<ScriptEdit>;
}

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
    // remember, `write`, settle, with no other change to the script's history in between: how
    // the editor saves. A write by the author of the open chat turn (`follow`) belongs to the
    // turn's snapshot: it is announced at once and takes no snapshot of its own.
    readonly change: <A, E, R>(
      name: string,
      by: Author,
      write: Effect.Effect<A, E, R>,
    ) => Effect.Effect<A, E | VideoNotFound, R>;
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
  // Per video, one change to its history at a time: two at once remove `.redo` under each other,
  // pop a snapshot the other still reads, or write the script together.
  const locks = new Map<string, Semaphore.Semaphore>();
  // Per video, the author of the open chat turn, whose writes `follow` watches.
  const followers = new Map<string, Author>();
  // Per video, the snapshot the last chat turn took and its text: revert writes it back when an
  // undo took the file meanwhile.
  const turnStarts = new Map<string, { readonly snapshot: string; readonly text: string }>();
  const alone = (name: string) => {
    const lock = locks.get(name) ?? Semaphore.makeUnsafe(1);
    locks.set(name, lock);
    return Semaphore.withPermit(lock);
  };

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

  // A rename lands whole: an agent writing the script at the same time never leaves half of each.
  const pop = Effect.fnUntraced(function* (dir: string, script: string, last: string) {
    yield* fs.rename(path.join(dir, last), `${script}.restoring`);
    yield* fs.rename(`${script}.restoring`, script);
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

  // The next change is told from `now`. What the follower wrote and the watcher has not looked
  // at yet is announced first, as the follower's: else nobody would ever show it.
  const rebase = Effect.fnUntraced(function* (name: string, now: string) {
    const writer = followers.get(name);
    if (writer !== undefined) yield* announce(name, writer, now);
    baselines.set(name, now);
  });

  const take = Effect.fnUntraced(function* (name: string, by: Author) {
    const { script, past, future } = yield* folders(name);
    yield* fs.remove(future, { recursive: true, force: true }).pipe(Effect.orDie);
    const snapshot = yield* push(past, script, by);
    const text = yield* read(script);
    yield* rebase(name, text);
    if (by === "claude") turnStarts.set(name, { snapshot, text });
    return snapshot;
  });

  // An undo during a chat turn may have put the turn's snapshot back already: the turn is then
  // told from the last announcement.
  const compare = Effect.fnUntraced(function* (name: string, snapshot: string) {
    const { script } = yield* folders(name);
    const after = yield* read(script);
    const kept = yield* fs.exists(snapshot).pipe(Effect.orDie);
    const before = kept ? yield* read(snapshot) : (baselines.get(name) ?? after);
    yield* announce(name, authorOf(snapshot), after);
    if (before !== after) return { changed: true, edits: editsBetween(before, after) };
    if (kept) yield* fs.remove(snapshot).pipe(Effect.orDie);
    return { changed: false, edits: [] };
  });

  const remember = Effect.fn("ScriptHistory.remember")((name: string, by: Author) =>
    alone(name)(take(name, by)),
  );

  const settle = Effect.fn("ScriptHistory.settle")((name: string, snapshot: string) =>
    alone(name)(compare(name, snapshot)),
  );

  const change = <A, E, R>(name: string, by: Author, write: Effect.Effect<A, E, R>) =>
    alone(name)(
      Effect.gen(function* () {
        if (followers.get(name) === by) {
          const { script, future } = yield* folders(name);
          const written = yield* write;
          yield* fs.remove(future, { recursive: true, force: true }).pipe(Effect.orDie);
          yield* announce(name, by, yield* read(script));
          return written;
        }
        const snapshot = yield* take(name, by);
        // A write that fails still settles: its unchanged snapshot is dropped again.
        const written = yield* Effect.exit(write);
        yield* compare(name, snapshot);
        return yield* written;
      }),
    ).pipe(Effect.withSpan("ScriptHistory.change"));

  const notice = Effect.fn("ScriptHistory.notice")((name: string, by: Author) =>
    alone(name)(
      Effect.gen(function* () {
        const { script } = yield* folders(name);
        yield* announce(name, by, yield* read(script));
      }),
    ),
  );

  const follow = Effect.fn("ScriptHistory.follow")(
    function* (name: string, by: Author) {
      // First, before any wait: forked with startImmediately, the turn's tools see it at once.
      followers.set(name, by);
      const { script } = yield* folders(name);
      yield* fs.watch(path.dirname(script)).pipe(
        Stream.filter((event) => path.basename(event.path) === "script.json"),
        // An editor writes in a few steps: the change is looked at once they are done.
        Stream.debounce("120 millis"),
        Stream.runForEach(() => notice(name, by)),
      );
    },
    (effect, name) =>
      effect.pipe(Effect.ensuring(Effect.sync(() => followers.delete(name))), Effect.ignore),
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
    yield* rebase(name, before);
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
      return yield* alone(name)(
        Effect.gen(function* () {
          const last = (yield* snapshots(way[0])).at(-1);
          if (last === undefined) return yield* new NothingToRestore({ direction });
          return yield* putBack(name, by, way, last);
        }),
      );
    });

  const revert = Effect.fn("ScriptHistory.revert")(function* (
    name: string,
    snapshot: string,
    by: Author,
  ) {
    const { past, future } = yield* folders(name);
    const last = path.basename(snapshot);
    return yield* alone(name)(
      Effect.gen(function* () {
        if (path.dirname(snapshot) !== past)
          return yield* new NothingToRestore({ direction: "undo" });
        if (!(yield* snapshots(past)).includes(last)) {
          const start = turnStarts.get(name);
          if (start?.snapshot !== snapshot)
            return yield* new NothingToRestore({ direction: "undo" });
          yield* fs.writeFileString(snapshot, start.text).pipe(Effect.orDie);
        }
        return yield* putBack(name, by, [past, future, "redo"], last);
      }),
    );
  });

  return ScriptHistory.of({
    remember,
    settle,
    change,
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
