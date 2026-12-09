import type { ScriptUnreadable, VideoNotFound } from "@sketchcast/contracts/errors";
import type { VideoState, VideoSummary } from "@sketchcast/contracts/state";
import { advise } from "@sketchcast/core/advice";
import { folderFiles } from "@sketchcast/core/files.node";
import { checkVideo } from "@sketchcast/core/rules";
import { readReference } from "@sketchcast/core/reference";
import { linesOf } from "@sketchcast/core/speech";
import { paceOf } from "@sketchcast/core/theme";
import { plan } from "@sketchcast/core/timeline";
import { scenesOf } from "@sketchcast/core/types";
import { voiceOf } from "@sketchcast/core/voice";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ScriptHistory from "../history/ScriptHistory.ts";
import * as MediaProbe from "../media/MediaProbe.ts";
import * as VideoLibrary from "./VideoLibrary.ts";
import {
  estimateSeconds,
  isStale,
  recordedParts,
  roundTo,
  takesPerPart,
} from "./videoState.logic.ts";

const isPicture = (file: string) => /\.(png|jpe?g|webp)$/i.test(file);

const RenderPlan = Schema.fromJsonString(Schema.Array(Schema.Number));
const decodeRenderPlan = Schema.decodeUnknownEffect(RenderPlan);

// Everything the editor shows for one video.
export class VideoStateReader extends Context.Service<
  VideoStateReader,
  {
    readonly read: (name: string) => Effect.Effect<VideoState, VideoNotFound | ScriptUnreadable>;
    // Every video in short, for the library. It measures no audio, so it stays quick.
    readonly summaries: Effect.Effect<ReadonlyArray<VideoSummary>>;
  }
>()("@sketchcast/server/video/VideoStateReader") {}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const library = yield* VideoLibrary.VideoLibrary;
  const history = yield* ScriptHistory.ScriptHistory;
  const probe = yield* MediaProbe.MediaProbe;

  const filesIn = (dir: string) =>
    fs.exists(dir).pipe(
      Effect.flatMap((exists) => (exists ? fs.readDirectory(dir) : Effect.succeed([]))),
      Effect.orDie,
    );

  const read = Effect.fn("VideoStateReader.read")(function* (name: string) {
    const dir = yield* library.dirOf(name);
    const video = yield* library.load(name);
    const script = linesOf(video);
    const voices = script.map((line) => voiceOf(dir, line));
    // A sentence without a voice gets the length it will roughly have, so the timeline is never blank.
    const lengths = yield* Effect.forEach(voices, (voice, index) =>
      voice.source === "none"
        ? Effect.succeed(estimateSeconds(script[index]?.say ?? ""))
        : probe.seconds(voice.file),
    );
    const plans = script.length
      ? plan(
          script,
          voices.map((voice, index) => ({ file: voice.file, length: lengths[index] ?? 0 })),
          paceOf(video),
        )
      : [];
    const beats = plans.flatMap((scene) =>
      scene.beats.map((beat) => roundTo(scene.start + beat.at, 2)),
    );
    const spoken = yield* Effect.forEach(
      voices,
      (voice) => (voice.source === "none" ? Effect.succeed([]) : probe.words(voice.file)),
      { concurrency: "unbounded" },
    );
    const lines = script.map((line, index) => ({
      index,
      part: line.part,
      scene: line.scene,
      say: line.say,
      source: voices[index]?.source ?? "none",
      seconds: roundTo(lengths[index] ?? 0, 1),
      start: beats[index] ?? 0,
      hasAi: voices[index]?.ai !== undefined,
      hasRecorded: voices[index]?.recorded !== undefined,
      ...(line.previousTake &&
      voices[index]?.recorded === path.join(dir, "recorded", line.previousTake.hash + ".mp3")
        ? { recordedText: line.previousTake.text }
        : {}),
      ...(spoken[index]?.length ? { words: spoken[index] } : {}),
    }));
    const scenes = scenesOf(video).map((scene, index) => ({
      type: scene.type,
      start: plans[index]?.start ?? 0,
      seconds: plans[index]?.duration ?? 0,
    }));
    const last = plans.at(-1);

    const rendered = path.join(dir, "out", `${name}.mp4`);
    const renderedAt = yield* probe.modifiedAt(rendered);
    const [voiceFiles, recordedFiles, takes, clips, shots, images, stills] = yield* Effect.all([
      filesIn(path.join(dir, "voice")),
      filesIn(path.join(dir, "recorded")),
      filesIn(path.join(dir, "takes")),
      filesIn(path.join(dir, "clips")),
      filesIn(path.join(dir, "shots")),
      filesIn(path.join(dir, "images")),
      filesIn(path.join(dir, "out", "stills")),
    ]);
    // Beside each clip lies a file of facts about it, written whenever they are first needed.
    // It changes nothing in the video, so only the clips count.
    const clip = (file: string) => file.endsWith(".mp3");
    const sources = [
      path.join(dir, "script.json"),
      path.join(dir, "voice.json"),
      ...voiceFiles.filter(clip).map((file) => path.join(dir, "voice", file)),
      ...recordedFiles
        .filter((file) => clip(file) || file.endsWith(".detached"))
        .map((file) => path.join(dir, "recorded", file)),
    ];
    const sourceTimes = yield* Effect.forEach(sources, probe.modifiedAt, {
      concurrency: "unbounded",
    });

    const file =
      renderedAt > 0
        ? {
            path: rendered,
            megabytes: roundTo((yield* probe.bytes(rendered)) / 1_048_576, 1),
            seconds: Math.round(yield* probe.seconds(rendered)),
          }
        : undefined;

    const planFile = path.join(dir, "out", "plan.json");
    const starts = (yield* fs.exists(planFile).pipe(Effect.orDie))
      ? yield* fs.readFileString(planFile).pipe(Effect.flatMap(decodeRenderPlan), Effect.orDie)
      : [];

    const state: VideoState = {
      name,
      video,
      problems: checkVideo(video, folderFiles(dir)),
      advice: advise(video, readReference(dir)),
      clips: clips.filter((clip) => /\.(webm|mp4|mov)$/i.test(clip)).toSorted(),
      shots: shots.filter(isPicture).toSorted(),
      images: images.filter(isPicture).toSorted(),
      lines,
      scenes,
      total: last ? last.start + last.duration : 0,
      stale: isStale(renderedAt, sourceTimes),
      // The folder also holds `cuts/`, the extra frames of scenes with several pictures.
      stills: stills.filter((file) => file.endsWith(".png")).length,
      ...(file ? { file } : {}),
      takes: takesPerPart(video.parts.length, takes),
      undo: video.parts.map((_, part) => takes.includes(`.undo-${part + 1}`)),
      history: yield* history.steps(name),
      version: yield* library.version(name),
      starts,
      rendered: renderedAt,
    };
    return state;
  });

  const summarize = Effect.fn("VideoStateReader.summarize")(function* (name: string) {
    const dir = yield* library.dirOf(name);
    const renderedAt = yield* probe.modifiedAt(path.join(dir, "out", `${name}.mp4`));
    const editedAt = yield* probe.modifiedAt(path.join(dir, "script.json"));
    const still = yield* fs.exists(path.join(dir, "out", "stills", "01.png")).pipe(Effect.orDie);
    const base = {
      name,
      rendered: renderedAt > 0,
      stale: isStale(renderedAt, [editedAt]),
      editedAt,
      still,
    };
    const loaded = yield* Effect.result(library.load(name));
    // A script that cannot be read still has a card, so it can be opened and fixed.
    if (loaded._tag === "Failure") {
      return {
        ...base,
        title: name,
        style: "explainer" as const,
        recap: false,
        scenes: 0,
        seconds: 0,
        problems: 1,
        voiced: false,
        parts: 0,
        recordedParts: 0,
      };
    }
    const video = loaded.success;
    const script = linesOf(video);
    const voices = script.map((line) => voiceOf(dir, line));
    return {
      ...base,
      title: video.title,
      style: video.style ?? ("explainer" as const),
      recap: video.source !== undefined,
      scenes: scenesOf(video).length,
      seconds: Math.round(script.reduce((sum, line) => sum + estimateSeconds(line.say), 0)),
      problems: checkVideo(video, folderFiles(dir)).length,
      voiced: script.length > 0 && voices.every((voice) => voice.source !== "none"),
      parts: video.parts.length,
      recordedParts: recordedParts(
        video.parts.length,
        script.map((line, index) => ({
          part: line.part,
          recorded: voices[index]?.source === "recorded",
        })),
      ),
    };
  });

  const summaries = Effect.flatMap(library.list, (names) =>
    Effect.forEach(names, (name) => Effect.orDie(summarize(name)), { concurrency: 8 }),
  );

  return VideoStateReader.of({ read, summaries });
});

export const layer = Layer.effect(VideoStateReader, make);
