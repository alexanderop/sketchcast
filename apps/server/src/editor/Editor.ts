import type {
  LineNotFound,
  NothingToRestore,
  PipelineFailed,
  ScriptUnreadable,
  VideoNameRejected,
  VideoNotFound,
} from "@sketchcast/contracts/errors";
import type {
  ChatEvent,
  Peaks,
  Program,
  ProgramFormat,
  TakeOutcome,
  UploadOutcome,
  FoundVideo,
  VideoState,
  VideoSummary,
  ViewCommand,
} from "@sketchcast/contracts/state";
import type { Video } from "@sketchcast/contracts/video";
import { findVideos } from "@sketchcast/core/reference";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import type { ChatRequest } from "../chat/agentBrief.logic.ts";
import * as AgentChat from "../chat/AgentChat.ts";
import * as ScriptHistory from "../history/ScriptHistory.ts";
import * as ImageMaker from "../image/ImageMaker.ts";
import * as MediaLibrary from "../media/MediaLibrary.ts";
import { runPipeline } from "../pipeline.ts";
import * as Renderer from "../render/Renderer.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import * as ViewChannel from "../view/ViewChannel.ts";
import * as VideoStateReader from "../video/VideoStateReader.ts";
import * as VoiceBooth from "../voice/VoiceBooth.ts";

type LibraryError = VideoNotFound | ScriptUnreadable;

// What a person can do in the editor. Every transport (RPC, HTTP uploads) calls these, so each
// action behaves the same wherever it is triggered, and answers with the video's new state.
export class Editor extends Context.Service<
  Editor,
  {
    readonly listVideos: Effect.Effect<ReadonlyArray<string>>;
    readonly listSummaries: Effect.Effect<ReadonlyArray<VideoSummary>>;
    // Videos on YouTube that match an idea, for the owner to pick a model from.
    readonly findReferences: (
      idea: string,
    ) => Effect.Effect<ReadonlyArray<FoundVideo>, PipelineFailed>;
    readonly createVideo: (input: {
      readonly name: string;
      readonly title: string;
    }) => Effect.Effect<VideoState, VideoNameRejected | LibraryError>;
    readonly getVideo: (name: string) => Effect.Effect<VideoState, LibraryError>;
    readonly saveScript: (
      name: string,
      video: Video,
    ) => Effect.Effect<
      { readonly problems: ReadonlyArray<string>; readonly state: VideoState },
      LibraryError
    >;
    readonly scriptVersion: (name: string) => Effect.Effect<number, VideoNotFound>;
    readonly undoEdit: (name: string) => Effect.Effect<VideoState, LibraryError | NothingToRestore>;
    readonly redoEdit: (name: string) => Effect.Effect<VideoState, LibraryError | NothingToRestore>;
    readonly buildProgram: (input: {
      readonly name: string;
      readonly draft?: Video;
      readonly format: ProgramFormat;
    }) => Effect.Effect<Program, LibraryError | PipelineFailed>;
    readonly generateVoice: (
      name: string,
    ) => Effect.Effect<VideoState, LibraryError | PipelineFailed>;
    readonly voicePeaks: (name: string) => Effect.Effect<ReadonlyArray<Peaks>, LibraryError>;
    readonly chooseVoice: (
      name: string,
      line: number,
      source: "ai" | "recorded",
    ) => Effect.Effect<VideoState, LibraryError | LineNotFound | PipelineFailed>;
    readonly removeRecording: (
      name: string,
      line: number,
    ) => Effect.Effect<VideoState, LibraryError | LineNotFound>;
    readonly recordTake: (input: {
      readonly name: string;
      readonly part: number;
      readonly audio: Uint8Array;
      readonly contentType: string;
    }) => Effect.Effect<TakeOutcome, LibraryError | PipelineFailed>;
    readonly undoTake: (name: string, part: number) => Effect.Effect<VideoState, LibraryError>;
    readonly discardPartRecording: (
      name: string,
      part: number,
    ) => Effect.Effect<VideoState, LibraryError>;
    readonly addMedia: (input: {
      readonly video: string;
      readonly fileName: string;
      readonly bytes: Uint8Array;
    }) => Effect.Effect<UploadOutcome, LibraryError>;
    // An illustration drawn for the video. Returns its path inside the video's folder.
    readonly makeImage: (input: {
      readonly video: string;
      readonly name: string;
      readonly subject: string;
    }) => Effect.Effect<string, VideoNotFound | PipelineFailed>;
    readonly makeThumbnail: (name: string) => Effect.Effect<string, LibraryError | PipelineFailed>;
    readonly makeShort: (
      name: string,
      part?: number,
    ) => Effect.Effect<string, LibraryError | PipelineFailed>;
    readonly renderVideo: (
      name: string,
    ) => Effect.Effect<
      { readonly warnings: ReadonlyArray<string>; readonly state: VideoState },
      LibraryError | PipelineFailed
    >;
    readonly chat: (request: ChatRequest) => Stream.Stream<ChatEvent, LibraryError>;
    // Asks every editor that has the video open to show something.
    readonly tellView: (name: string, command: ViewCommand) => Effect.Effect<void, VideoNotFound>;
    readonly watchView: (name: string) => Stream.Stream<ViewCommand, VideoNotFound>;
  }
>()("@sketchcast/server/editor/Editor") {}

const make = Effect.gen(function* () {
  const library = yield* VideoLibrary.VideoLibrary;
  const states = yield* VideoStateReader.VideoStateReader;
  const history = yield* ScriptHistory.ScriptHistory;
  const voice = yield* VoiceBooth.VoiceBooth;
  const renderer = yield* Renderer.Renderer;
  const media = yield* MediaLibrary.MediaLibrary;
  const agent = yield* AgentChat.AgentChat;
  const view = yield* ViewChannel.ViewChannel;
  const images = yield* ImageMaker.ImageMaker;

  const createVideo = Effect.fn("Editor.createVideo")(function* (input: {
    readonly name: string;
    readonly title: string;
  }) {
    return yield* states.read(yield* library.create(input));
  });

  const saveScript = Effect.fn("Editor.saveScript")(function* (name: string, video: Video) {
    const snapshot = yield* history.remember(name, "you");
    const problems = yield* library.save(name, video);
    yield* history.settle(name, snapshot);
    return { problems, state: yield* states.read(name) };
  });

  const undoEdit = Effect.fn("Editor.undoEdit")(function* (name: string) {
    yield* history.undo(name);
    return yield* states.read(name);
  });

  const redoEdit = Effect.fn("Editor.redoEdit")(function* (name: string) {
    yield* history.redo(name);
    return yield* states.read(name);
  });

  const generateVoice = Effect.fn("Editor.generateVoice")(function* (name: string) {
    yield* voice.generate(name);
    return yield* states.read(name);
  });

  const chooseVoice = Effect.fn("Editor.chooseVoice")(function* (
    name: string,
    line: number,
    source: "ai" | "recorded",
  ) {
    yield* voice.choose(name, line, source);
    return yield* states.read(name);
  });

  const removeRecording = Effect.fn("Editor.removeRecording")(function* (
    name: string,
    line: number,
  ) {
    yield* voice.removeRecording(name, line);
    return yield* states.read(name);
  });

  const recordTake = Effect.fn("Editor.recordTake")(function* (input: {
    readonly name: string;
    readonly part: number;
    readonly audio: Uint8Array;
    readonly contentType: string;
  }) {
    const results = yield* voice.recordTake(input);
    return { results, state: yield* states.read(input.name) };
  });

  const undoTake = Effect.fn("Editor.undoTake")(function* (name: string, part: number) {
    yield* voice.undoTake(name, part);
    return yield* states.read(name);
  });

  const discardPartRecording = Effect.fn("Editor.discardPartRecording")(function* (
    name: string,
    part: number,
  ) {
    yield* voice.discardPart(name, part);
    return yield* states.read(name);
  });

  const addMedia = Effect.fn("Editor.addMedia")(function* (input: {
    readonly video: string;
    readonly fileName: string;
    readonly bytes: Uint8Array;
  }) {
    const added = yield* media.add(input);
    return { ...added, state: yield* states.read(input.video) };
  });

  const renderVideo = Effect.fn("Editor.renderVideo")(function* (name: string) {
    const warnings = yield* renderer.render(name);
    return { warnings, state: yield* states.read(name) };
  });

  const tellView = Effect.fn("Editor.tellView")(function* (name: string, command: ViewCommand) {
    yield* library.dirOf(name);
    yield* view.tell(name, command);
  });

  const watchView = (name: string) =>
    Stream.unwrap(Effect.as(library.dirOf(name), view.watch(name)));

  const findReferences = Effect.fn("Editor.findReferences")((idea: string) =>
    runPipeline("references", () => findVideos(idea)),
  );

  return Editor.of({
    listVideos: library.list,
    listSummaries: states.summaries,
    findReferences,
    createVideo,
    getVideo: states.read,
    saveScript,
    scriptVersion: library.version,
    undoEdit,
    redoEdit,
    buildProgram: renderer.program,
    generateVoice,
    voicePeaks: voice.peaks,
    chooseVoice,
    removeRecording,
    recordTake,
    undoTake,
    discardPartRecording,
    addMedia,
    makeImage: images.make,
    makeThumbnail: renderer.thumbnail,
    makeShort: renderer.short,
    renderVideo,
    chat: agent.converse,
    tellView,
    watchView,
  });
});

export const layer = Layer.effect(Editor, make);
