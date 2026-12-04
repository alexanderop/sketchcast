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

  const removeRecording = Effect.fn("VoiceBooth.removeRecording")(function* (
    name: string,
    index: number,
  ) {
    const { dir, line } = yield* lineAt(name, index);
    if (line.previousTake) {
      yield* fs
        .writeFileString(path.join(dir, "recorded", line.sayHash + ".detached"), "")
        .pipe(Effect.orDie);
    }
    yield* Effect.forEach(filesOf(dir, line), (file) => fs.remove(file, { force: true })).pipe(
      Effect.orDie,
    );
  });

  const recordTake = Effect.fn("VoiceBooth.recordTake")(function* (input: {
    readonly name: string;
    readonly part: number;
    readonly sentence?: number;
    readonly audio: Uint8Array;
    readonly contentType: string;
  }) {
    const { dir, lines } = yield* open(input.name);
    const partLines = lines.filter((line) => line.part === input.part);
    const now = yield* Clock.currentTimeMillis;
    const takeName = `part-${input.part + 1}-${now}.${takeExtension(input.contentType)}`;
    const take = path.join(dir, "takes", takeName);
    const undo = undoFolder(dir, input.part);
    yield* Effect.gen(function* () {
      yield* fs.makeDirectory(path.join(dir, "takes"), { recursive: true });
      yield* fs.writeFile(take, input.audio);
      // What the part sounded like before this take, so the take can be thrown away.
      yield* fs.remove(undo, { recursive: true, force: true });
      yield* fs.makeDirectory(undo, { recursive: true });
      yield* Effect.forEach(
        partLines.flatMap((line) => filesOf(dir, line)),
        (file) =>
          Effect.gen(function* () {
            if (yield* fs.exists(file))
              yield* fs.copyFile(file, path.join(undo, path.basename(file)));
          }),
      );
    }).pipe(Effect.orDie);
    return yield* jobs.take({
      name: input.name,
      part: input.part,
      ...(input.sentence === undefined ? {} : { sentence: input.sentence }),
      take: takeName,
    });
  });

  const undoTake = Effect.fn("VoiceBooth.undoTake")(function* (name: string, part: number) {
    const { dir, lines } = yield* open(name);
    const undo = undoFolder(dir, part);
    yield* Effect.gen(function* () {
      yield* Effect.forEach(
        lines.filter((line) => line.part === part).flatMap((line) => filesOf(dir, line)),
        (file) =>
          Effect.gen(function* () {
            const kept = path.join(undo, path.basename(file));
            yield* fs.remove(file, { force: true });
            if (yield* fs.exists(kept)) yield* fs.copyFile(kept, file);
          }),
      );
      yield* fs.remove(undo, { recursive: true, force: true });
    }).pipe(Effect.orDie);
  });

  const discardPart = Effect.fn("VoiceBooth.discardPart")(function* (name: string, part: number) {
    const { dir, lines } = yield* open(name);
    yield* Effect.forEach(
      lines.filter((line) => line.part === part).flatMap((line) => filesOf(dir, line)),
      (file) => fs.remove(file, { force: true }),
    ).pipe(Effect.orDie);
  });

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
