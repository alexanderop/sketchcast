import * as Schema from "effect/Schema";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";

import {
  LineNotFound,
  NothingToRestore,
  PipelineFailed,
  ScriptUnreadable,
  VideoError,
  VideoNameRejected,
  VideoNotFound,
} from "./errors.ts";
import {
  FoundVideo,
  ChatEvent,
  ChatModel,
  Peaks,
  Program,
  ProgramFormat,
  RunLevel,
  ViewCommand,
  VideoState,
  VoiceSource,
  VideoSummary,
} from "./state.ts";
import { Video, VideoFormat } from "./video.ts";

export const RPC_PATH = "/rpc";

const Named = { name: Schema.String };
const VideoOrPipelineError = Schema.Union([VideoNotFound, ScriptUnreadable, PipelineFailed]);

export const ListVideos = Rpc.make("listVideos", {
  success: Schema.Array(Schema.String),
});

export const ListSummaries = Rpc.make("listSummaries", {
  success: Schema.Array(VideoSummary),
});

export const FindReferences = Rpc.make("findReferences", {
  payload: { idea: Schema.String },
  success: Schema.Array(FoundVideo),
  error: PipelineFailed,
});

export const CreateVideo = Rpc.make("createVideo", {
  payload: {
    name: Schema.String,
    title: Schema.String,
    manual: Schema.optionalKey(Schema.Boolean),
    format: Schema.optionalKey(VideoFormat),
  },
  success: VideoState,
  error: Schema.Union([VideoNameRejected, ScriptUnreadable, VideoNotFound]),
});

export const GetVideo = Rpc.make("getVideo", {
  payload: Named,
  success: VideoState,
  error: VideoError,
});

export const SaveScript = Rpc.make("saveScript", {
  payload: { ...Named, video: Video },
  // A script that breaks a rule is not written; `problems` says why.
  success: Schema.Struct({ problems: Schema.Array(Schema.String), state: VideoState }),
  error: VideoError,
});

export const ScriptVersion = Rpc.make("scriptVersion", {
  payload: Named,
  success: Schema.Struct({ version: Schema.Number }),
  error: VideoError,
});

export const UndoEdit = Rpc.make("undoEdit", {
  payload: Named,
  success: VideoState,
  error: Schema.Union([VideoNotFound, ScriptUnreadable, NothingToRestore]),
});

export const RedoEdit = Rpc.make("redoEdit", {
  payload: Named,
  success: VideoState,
  error: Schema.Union([VideoNotFound, ScriptUnreadable, NothingToRestore]),
});

export const BuildProgram = Rpc.make("buildProgram", {
  // `draft` is the script as it is being edited; without it the saved script is used.
  payload: { ...Named, draft: Schema.optionalKey(Video), format: ProgramFormat },
  success: Program,
  error: VideoOrPipelineError,
});

export const GenerateVoice = Rpc.make("generateVoice", {
  payload: Named,
  success: VideoState,
  error: VideoOrPipelineError,
});

export const VoicePeaks = Rpc.make("voicePeaks", {
  payload: Named,
  success: Schema.Array(Peaks),
  error: VideoOrPipelineError,
});

export const ChooseVoice = Rpc.make("chooseVoice", {
  payload: { ...Named, line: Schema.Number, source: VoiceSource.pick(["ai", "recorded"]) },
  success: VideoState,
  error: Schema.Union([VideoNotFound, ScriptUnreadable, PipelineFailed, LineNotFound]),
});

export const RemoveRecording = Rpc.make("removeRecording", {
  payload: { ...Named, line: Schema.Number },
  success: VideoState,
  error: Schema.Union([VideoNotFound, ScriptUnreadable, LineNotFound]),
});

export const UndoTake = Rpc.make("undoTake", {
  payload: { ...Named, part: Schema.Number },
  success: VideoState,
  error: VideoError,
});

export const DiscardPartRecording = Rpc.make("discardPartRecording", {
  payload: { ...Named, part: Schema.Number },
  success: VideoState,
  error: VideoError,
});

export const MakeThumbnail = Rpc.make("makeThumbnail", {
  payload: Named,
  success: Schema.Struct({ file: Schema.String }),
  error: VideoOrPipelineError,
});

export const MakeShort = Rpc.make("makeShort", {
  payload: { ...Named, part: Schema.optionalKey(Schema.Number) },
  success: Schema.Struct({ file: Schema.String }),
  error: VideoOrPipelineError,
});

export const RenderVideo = Rpc.make("renderVideo", {
  payload: Named,
  success: Schema.Struct({ warnings: Schema.Array(Schema.String), state: VideoState }),
  error: VideoOrPipelineError,
});

export const Chat = Rpc.make("chat", {
  payload: {
    ...Named,
    prompt: Schema.String,
    session: Schema.optionalKey(Schema.String),
    model: ChatModel,
    level: RunLevel,
  },
  success: ChatEvent,
  error: VideoError,
  stream: true,
});

// Everything the agent asks the editor that has this video open to show, for as long as the
// stream is held.
export const WatchView = Rpc.make("watchView", {
  payload: Named,
  success: ViewCommand,
  error: VideoError,
  stream: true,
});

export const EditorRpcGroup = RpcGroup.make(
  ListVideos,
  ListSummaries,
  FindReferences,
  CreateVideo,
  GetVideo,
  SaveScript,
  ScriptVersion,
  UndoEdit,
  RedoEdit,
  BuildProgram,
  GenerateVoice,
  VoicePeaks,
  ChooseVoice,
  RemoveRecording,
  UndoTake,
  DiscardPartRecording,
  MakeThumbnail,
  MakeShort,
  RenderVideo,
  Chat,
  WatchView,
);
