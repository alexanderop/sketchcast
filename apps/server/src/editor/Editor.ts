import type {
  EditNotApplied,
  LineNotFound,
  NothingToRestore,
  PipelineFailed,
  ScriptUnreadable,
  VideoNameRejected,
  VideoNotFound,
} from "@sketchcast/contracts/errors";
import type {
  Author,
  ChatEvent,
  Peaks,
  Program,
  ProgramFormat,
  TakeOutcome,
  UploadOutcome,
  FoundVideo,
  ScriptEdit,
  VideoState,
  VideoSummary,
  ViewCommand,
} from "@sketchcast/contracts/state";
import type { Video, VideoFormat } from "@sketchcast/contracts/video";
import { findVideos } from "@sketchcast/core/reference";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import type { ChatRequest } from "../chat/agentBrief.logic.ts";
import * as AgentChat from "../chat/AgentChat.ts";
import * as ScriptHistory from "../history/ScriptHistory.ts";
import { editsBetween } from "../history/scriptDiff.logic.ts";
import * as ImageMaker from "../image/ImageMaker.ts";
import * as MediaLibrary from "../media/MediaLibrary.ts";
import { runPipeline } from "../pipeline.ts";
import * as Renderer from "../render/Renderer.ts";
import * as VideoLibrary from "../video/VideoLibrary.ts";
import * as ViewChannel from "../view/ViewChannel.ts";
import * as VideoStateReader from "../video/VideoStateReader.ts";
import * as VoiceBooth from "../voice/VoiceBooth.ts";

type LibraryError = VideoNotFound | ScriptUnreadable;

// An undo or a redo: the video after it, and what it changed.
export interface Restored {
  readonly state: VideoState;
  readonly edits: ReadonlyArray<ScriptEdit>;
}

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
      readonly manual?: boolean;
      readonly format?: VideoFormat;
    }) => Effect.Effect<VideoState, VideoNameRejected | LibraryError>;
    readonly getVideo: (name: string) => Effect.Effect<VideoState, LibraryError>;
    readonly saveScript: (
      name: string,
      video: Video,
    ) => Effect.Effect<
      { readonly problems: ReadonlyArray<string>; readonly state: VideoState },
      LibraryError
    >;
    // The agent's way to change the script: `revise` turns the text on disk into the new one,
    // which must decode. One change of the history, so no undo or save lands in the middle.
    readonly reviseScript: (
      name: string,
      by: Author,
      revise: (text: string) => Effect.Effect<string, EditNotApplied>,
    ) => Effect.Effect<ReadonlyArray<ScriptEdit>, LibraryError | EditNotApplied>;
    readonly scriptVersion: (name: string) => Effect.Effect<number, VideoNotFound>;
    // `by` is who asked: the owner's undo is never shown as the agent's change.
    readonly undoEdit: (
      name: string,
      by: Author,
    ) => Effect.Effect<Restored, LibraryError | NothingToRestore>;
    readonly redoEdit: (
      name: string,
      by: Author,
    ) => Effect.Effect<Restored, LibraryError | NothingToRestore>;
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
      readonly sentence?: number;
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

  // Most actions change something on disk and answer with the video's state after it.
  const thenState =
    <Args extends ReadonlyArray<unknown>, A, E>(
      span: string,
      act: (name: string, ...args: Args) => Effect.Effect<A, E>,
    ) =>
    (name: string, ...args: Args) =>
      Effect.andThen(act(name, ...args), states.read(name)).pipe(Effect.withSpan(span));

  const createVideo = Effect.fn("Editor.createVideo")(function* (input: {
    readonly name: string;
    readonly title: string;
    readonly manual?: boolean;
    readonly format?: VideoFormat;
  }) {
    return yield* states.read(yield* library.create(input));
  });

  const saveScript = Effect.fn("Editor.saveScript")(function* (name: string, video: Video) {
    const problems = yield* history.change(name, "you", library.save(name, video));
    return { problems, state: yield* states.read(name) };
  });

  const reviseScript = Effect.fn("Editor.reviseScript")(function* (
    name: string,
    by: Author,
    revise: (text: string) => Effect.Effect<string, EditNotApplied>,
  ) {
    const { before, after } = yield* history.change(name, by, library.rewrite(name, revise));
    return editsBetween(before, after);
  });

  const recordTake = Effect.fn("Editor.recordTake")(function* (input: {
    readonly name: string;
    readonly part: number;
    readonly sentence?: number;
    readonly audio: Uint8Array;
    readonly contentType: string;
  }) {
    const results = yield* voice.recordTake(input);
    return { results, state: yield* states.read(input.name) };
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

  const restore = (span: string, act: typeof history.undo) =>
    Effect.fn(span)(function* (name: string, by: Author) {
      const edits = yield* act(name, by);
      return { state: yield* states.read(name), edits };
    });

  // What the agent asks to show, and every change to the script with who made it.
  const watchView = (name: string) =>
    Stream.unwrap(
      Effect.as(
        library.dirOf(name),
        Stream.merge(
          view.watch(name),
          history
            .changes(name)
            .pipe(Stream.map(({ by, edits }): ViewCommand => ({ type: "edited", by, edits }))),
        ),
      ),
    );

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
    reviseScript,
    scriptVersion: library.version,
    undoEdit: restore("Editor.undoEdit", history.undo),
    redoEdit: restore("Editor.redoEdit", history.redo),
    buildProgram: renderer.program,
    generateVoice: thenState("Editor.generateVoice", voice.generate),
    voicePeaks: voice.peaks,
    chooseVoice: thenState("Editor.chooseVoice", voice.choose),
    removeRecording: thenState("Editor.removeRecording", voice.removeRecording),
    recordTake,
    undoTake: thenState("Editor.undoTake", voice.undoTake),
    discardPartRecording: thenState("Editor.discardPartRecording", voice.discardPart),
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
