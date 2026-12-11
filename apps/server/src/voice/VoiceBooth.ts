import {
  LineNotFound,
  type PipelineFailed,
  type ScriptUnreadable,
  type VideoNotFound,
} from "@sketchcast/contracts/errors";
import type { Peaks, TakeResult } from "@sketchcast/contracts/state";
import { linesOf, type Line } from "@sketchcast/core/speech";
import { chooseVoice, voiceOf } from "@sketchcast/core/voice";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Semaphore from "effect/Semaphore";

import * as MediaProbe from "../media/MediaProbe.ts";
import { runPipeline } from "../pipeline.ts";
import * as PipelineJobs from "../pipeline/PipelineJobs.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";

type LibraryError = VideoNotFound | ScriptUnreadable;

// The container of a take, from what the browser's recorder says it produced.
const takeExtension = (contentType: string) =>
  contentType.includes("mp4") ? "mp4" : contentType.includes("wav") ? "wav" : "webm";

// The voice of a video: the AI draft, the owner's recordings, and the takes they are cut from.
export class VoiceBooth extends Context.Service<
  VoiceBooth,
  {
    // Makes the AI draft for every sentence that has none.
    readonly generate: (name: string) => Effect.Effect<void, LibraryError | PipelineFailed>;
    readonly peaks: (name: string) => Effect.Effect<ReadonlyArray<Peaks>, LibraryError>;
    readonly choose: (
      name: string,
      line: number,
      source: "ai" | "recorded",
    ) => Effect.Effect<void, LibraryError | LineNotFound | PipelineFailed>;
    readonly removeRecording: (
      name: string,
      line: number,
    ) => Effect.Effect<void, LibraryError | LineNotFound>;
    // One take of a whole part: it is saved, each sentence is found in it, and it is cut up.
    readonly recordTake: (input: {
      readonly name: string;
      readonly part: number;
      readonly sentence?: number;
      readonly audio: Uint8Array;
      readonly contentType: string;
    }) => Effect.Effect<ReadonlyArray<TakeResult>, LibraryError | PipelineFailed>;
    // Throws away the last take of a part and brings back what was there before it.
    readonly undoTake: (name: string, part: number) => Effect.Effect<void, LibraryError>;
    readonly discardPart: (name: string, part: number) => Effect.Effect<void, LibraryError>;
  }
>()("@sketchcast/server/voice/VoiceBooth") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const library = yield* VideoLibrary.VideoLibrary;
  const probe = yield* MediaProbe.MediaProbe;
  const jobs = yield* PipelineJobs.PipelineJobs;

  const open = Effect.fnUntraced(function* (name: string) {
    const dir = yield* library.dirOf(name);
    const video = yield* library.load(name);
    return { dir, video, lines: linesOf(video) };
  });

  const lineAt = Effect.fnUntraced(function* (name: string, index: number) {
    const opened = yield* open(name);
    const line = opened.lines[index];
    if (line === undefined) return yield* new LineNotFound({ video: name, line: index });
    return { ...opened, line };
  });

  // The voice of a sentence and, when the take filmed one, its camera picture.
  const filesOf = (dir: string, line: Line) =>
    ["mp3", "mp4"].map((kind) => path.join(dir, "recorded", `${line.sayHash}.${kind}`));
  const undoFolder = (dir: string, part: number) => path.join(dir, "takes", `.undo-${part + 1}`);
  // Per video, one change to its recordings at a time: two takes, or a take and an undo, at once
  // save the wrong part to undo, copy into a folder the other removed, or mix their files.
  const locks = new Map<string, Semaphore.Semaphore>();
  const alone = (name: string) => {
    const lock = locks.get(name) ?? Semaphore.makeUnsafe(1);
    locks.set(name, lock);
    return Semaphore.withPermit(lock);
  };

  const generate = Effect.fn("VoiceBooth.generate")(function* (name: string) {
    yield* library.dirOf(name);
    yield* jobs.voice(name);
  });

  const peaks = Effect.fn("VoiceBooth.peaks")(function* (name: string) {
    const { dir, lines } = yield* open(name);
    return yield* Effect.forEach(lines, (line) => {
      const voice = voiceOf(dir, line);
      return Effect.all({
        ai: voice.ai === undefined ? Effect.undefined : probe.peaks(voice.ai),
        recorded: voice.recorded === undefined ? Effect.undefined : probe.peaks(voice.recorded),
      }).pipe(
        Effect.map(({ ai, recorded }): Peaks => ({
          ...(ai ? { ai } : {}),
          ...(recorded ? { recorded } : {}),
        })),
      );
    });
  });

  const choose = Effect.fn("VoiceBooth.choose")(function* (
    name: string,
    index: number,
    source: "ai" | "recorded",
  ) {
    const { dir, line } = yield* lineAt(name, index);
    // A sentence recorded before its draft existed gets the draft made now.
    if (source === "ai" && voiceOf(dir, line).ai === undefined) yield* jobs.voiceLine(name, index);
    yield* runPipeline("voice", () => chooseVoice(dir, line, source));
  });

  const removeRecording = Effect.fn("VoiceBooth.removeRecording")(
    function* (name: string, index: number) {
      const { dir, line } = yield* lineAt(name, index);
      if (line.previousTake) {
        yield* fs
          .writeFileString(path.join(dir, "recorded", line.sayHash + ".detached"), "")
          .pipe(Effect.orDie);
      }
      yield* Effect.forEach(filesOf(dir, line), (file) => fs.remove(file, { force: true })).pipe(
        Effect.orDie,
      );
    },
    (effect, name) => alone(name)(effect),
  );

  // A take's name. Two takes in the same millisecond get two files.
  const takeNameFor = Effect.fnUntraced(function* (takes: string, part: number, type: string) {
    const now = yield* Clock.currentTimeMillis;
    for (let n = 0; ; n++) {
      const name = `part-${part + 1}-${now}${n === 0 ? "" : `-${n}`}.${takeExtension(type)}`;
      if (!(yield* fs.exists(path.join(takes, name)))) return name;
    }
  });

  const recordTake = Effect.fn("VoiceBooth.recordTake")(
    function* (input: {
      readonly name: string;
      readonly part: number;
      readonly sentence?: number;
      readonly audio: Uint8Array;
      readonly contentType: string;
    }) {
      const { dir, lines } = yield* open(input.name);
      const partLines = lines.filter((line) => line.part === input.part);
      const takes = path.join(dir, "takes");
      const undo = undoFolder(dir, input.part);
      const takeName = yield* Effect.gen(function* () {
        yield* fs.makeDirectory(takes, { recursive: true });
        const name = yield* takeNameFor(takes, input.part, input.contentType);
        yield* fs.writeFile(path.join(takes, name), input.audio);
        // What the part sounded like before this take, so the take can be thrown away. Made
        // beside the undo folder and renamed over it: a take stopped halfway leaves it whole.
        const next = `${undo}.saving`;
        yield* fs.remove(next, { recursive: true, force: true });
        yield* fs.makeDirectory(next, { recursive: true });
        yield* Effect.forEach(
          partLines.flatMap((line) => filesOf(dir, line)),
          (file) =>
            Effect.gen(function* () {
              if (yield* fs.exists(file))
                yield* fs.copyFile(file, path.join(next, path.basename(file)));
            }),
        );
        yield* fs.remove(undo, { recursive: true, force: true });
        yield* fs.rename(next, undo);
        return name;
      }).pipe(Effect.orDie);
      return yield* jobs.take({
        name: input.name,
        part: input.part,
        ...(input.sentence === undefined ? {} : { sentence: input.sentence }),
        take: takeName,
      });
    },
    (effect, input) => alone(input.name)(effect),
  );

  const undoTake = Effect.fn("VoiceBooth.undoTake")(
    function* (name: string, part: number) {
      const { dir, lines } = yield* open(name);
      const undo = undoFolder(dir, part);
      yield* Effect.gen(function* () {
        // No take to undo: the part keeps what it has.
        if (!(yield* fs.exists(undo))) return;
        yield* Effect.forEach(
          lines.filter((line) => line.part === part).flatMap((line) => filesOf(dir, line)),
          (file) =>
            Effect.gen(function* () {
              const kept = path.join(undo, path.basename(file));
              if (!(yield* fs.exists(kept))) return yield* fs.remove(file, { force: true });
              // Copied beside and renamed over: the part never plays half a file.
              yield* fs.copyFile(kept, `${file}.restoring`);
              yield* fs.rename(`${file}.restoring`, file);
            }),
        );
        yield* fs.remove(undo, { recursive: true, force: true });
      }).pipe(Effect.orDie);
    },
    (effect, name) => alone(name)(effect),
  );

  const discardPart = Effect.fn("VoiceBooth.discardPart")(
    function* (name: string, part: number) {
      const { dir, lines } = yield* open(name);
      yield* Effect.forEach(
        lines.filter((line) => line.part === part).flatMap((line) => filesOf(dir, line)),
        (file) => fs.remove(file, { force: true }),
      ).pipe(Effect.orDie);
    },
    (effect, name) => alone(name)(effect),
  );

  return VoiceBooth.of({
    generate,
    peaks,
    choose,
    removeRecording,
    recordTake,
    undoTake,
    discardPart,
  });
});

export const layer = Layer.effect(VoiceBooth, make);
