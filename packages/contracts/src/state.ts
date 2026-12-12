import * as Schema from "effect/Schema";

import { Video, VideoStyle } from "./video.ts";

export const VoiceSource = Schema.Literals(["recorded", "ai", "none"]);
export type VoiceSource = typeof VoiceSource.Type;

export const SpokenWord = Schema.Struct({ word: Schema.String, at: Schema.Number });
export interface SpokenWord extends Schema.Schema.Type<typeof SpokenWord> {}

export const LineState = Schema.Struct({
  index: Schema.Number,
  part: Schema.Number,
  scene: Schema.Number,
  say: Schema.String,
  source: VoiceSource,
  seconds: Schema.Number,
  // Seconds into the video where this sentence starts.
  start: Schema.Number,
  hasAi: Schema.Boolean,
  hasRecorded: Schema.Boolean,
  recordedText: Schema.optionalKey(Schema.String),
  // When each word of the clip that plays is spoken, in seconds from the start of the clip.
  // Missing until Whisper has heard the clip.
  words: Schema.optionalKey(Schema.Array(SpokenWord)),
});
export interface LineState extends Schema.Schema.Type<typeof LineState> {}

export const SceneState = Schema.Struct({
  type: Schema.String,
  start: Schema.Number,
  seconds: Schema.Number,
});
export interface SceneState extends Schema.Schema.Type<typeof SceneState> {}

export const RenderedFile = Schema.Struct({
  path: Schema.String,
  megabytes: Schema.Number,
  seconds: Schema.Number,
});
export interface RenderedFile extends Schema.Schema.Type<typeof RenderedFile> {}

export const VideoState = Schema.Struct({
  name: Schema.String,
  video: Video,
  problems: Schema.Array(Schema.String),
  advice: Schema.Array(Schema.String),
  clips: Schema.Array(Schema.String),
  shots: Schema.Array(Schema.String),
  // The pictures in `images/`, such as the illustrations `make_image` draws.
  images: Schema.Array(Schema.String),
  lines: Schema.Array(LineState),
  scenes: Schema.Array(SceneState),
  total: Schema.Number,
  // The preview is stale when the script or a voice clip is newer than the last render.
  stale: Schema.Boolean,
  stills: Schema.Number,
  file: Schema.optionalKey(RenderedFile),
  // Per part: how many takes exist, and whether the last one can be undone.
  takes: Schema.Array(Schema.Number),
  undo: Schema.Array(Schema.Boolean),
  history: Schema.Struct({ undo: Schema.Number, redo: Schema.Number }),
  // Modification time of script.json, so a client notices an edit made elsewhere.
  version: Schema.Number,
  // Scene start times of the last render.
  starts: Schema.Array(Schema.Number),
  rendered: Schema.Number,
});
export interface VideoState extends Schema.Schema.Type<typeof VideoState> {}

export const Peaks = Schema.Struct({
  ai: Schema.optionalKey(Schema.Array(Schema.Number)),
  recorded: Schema.optionalKey(Schema.Array(Schema.Number)),
});
export interface Peaks extends Schema.Schema.Type<typeof Peaks> {}

export const ProgramClip = Schema.Struct({
  kind: Schema.Literals(["voice", "sound", "music"]),
  src: Schema.String,
  start: Schema.Number,
  length: Schema.Number,
  volume: Schema.Number,
  rate: Schema.Number,
  line: Schema.optionalKey(Schema.Number),
  cues: Schema.optionalKey(Schema.Array(SpokenWord)),
});
export interface ProgramClip extends Schema.Schema.Type<typeof ProgramClip> {}

export const Program = Schema.Struct({
  html: Schema.String,
  total: Schema.Number,
  scenes: Schema.Array(
    Schema.Struct({ start: Schema.Number, duration: Schema.Number, type: Schema.String }),
  ),
  clips: Schema.Array(ProgramClip),
  // A Short with the camera in it: its title moves to the top edge and its captions sit lower.
  split: Schema.optionalKey(Schema.Boolean),
});
export interface Program extends Schema.Schema.Type<typeof Program> {}

export const ProgramFormat = Schema.Literals(["wide", "tall"]);
export type ProgramFormat = typeof ProgramFormat.Type;

export const TakeResult = Schema.Struct({
  say: Schema.String,
  found: Schema.Boolean,
  seconds: Schema.optionalKey(Schema.Number),
});
export interface TakeResult extends Schema.Schema.Type<typeof TakeResult> {}

export const TakeOutcome = Schema.Struct({
  results: Schema.Array(TakeResult),
  state: VideoState,
});
export interface TakeOutcome extends Schema.Schema.Type<typeof TakeOutcome> {}

export const UploadOutcome = Schema.Struct({
  // The path inside the video's folder, such as `shots/release.png`.
  image: Schema.String,
  // What was said in footage filmed in the editor.
  said: Schema.optionalKey(Schema.String),
  state: VideoState,
});
export interface UploadOutcome extends Schema.Schema.Type<typeof UploadOutcome> {}

// One video as the library shows it: enough to name it, picture it and say what its next step
// is. It is read without opening the video, so it holds nothing that takes time to measure.
export const VideoSummary = Schema.Struct({
  name: Schema.String,
  title: Schema.String,
  style: VideoStyle,
  // It retells an article: the script names its source.
  recap: Schema.Boolean,
  scenes: Schema.Number,
  // How long it runs, estimated from its sentences.
  seconds: Schema.Number,
  // What the check reports. A script that cannot be read counts as one.
  problems: Schema.Number,
  // Every sentence has a voice, the AI draft or your own.
  voiced: Schema.Boolean,
  parts: Schema.Number,
  // Parts where every sentence is your own recording.
  recordedParts: Schema.Number,
  rendered: Schema.Boolean,
  // The script changed after the last render.
  stale: Schema.Boolean,
  // When the script was last written, in milliseconds since the epoch.
  editedAt: Schema.Number,
  // A frame of its first scene exists, to show as its picture.
  still: Schema.Boolean,
});
export interface VideoSummary extends Schema.Schema.Type<typeof VideoSummary> {}

// A video on YouTube that matches an idea: optional background for a new video.
export const FoundVideo = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  channel: Schema.String,
  seconds: Schema.Number,
  views: Schema.Number,
});
export interface FoundVideo extends Schema.Schema.Type<typeof FoundVideo> {}

export const ChatModel = Schema.Literals(["opus", "sonnet"]);
export type ChatModel = typeof ChatModel.Type;

// What a run of the agent may do. Each level includes the ones before it.
// `look` reads, `edit` also changes the script, `spend` also starts work that takes minutes:
// the AI voice, a render, a thumbnail, a Short.
export const RunLevel = Schema.Literals(["look", "edit", "spend"]);
export type RunLevel = typeof RunLevel.Type;

export const DraftStage = Schema.Literals(["draft", "sources", "voice", "done"]);
export type DraftStage = typeof DraftStage.Type;

// Who changed a script: the owner in the editor, or the agent (the chat, or an MCP tool).
export const Author = Schema.Literals(["you", "claude"]);
export type Author = typeof Author.Type;

// One field a change touched. `scene` counts across all parts from 0, missing for the whole
// video; `path` names an item or a block by its id (`items[a].text`); `mark` is the `data-place`
// or `data-edit` that shows it; `before` and `after` are short JSON, missing when added or removed.
export const ScriptEdit = Schema.Struct({
  scene: Schema.optionalKey(Schema.Number),
  path: Schema.String,
  mark: Schema.optionalKey(Schema.String),
  before: Schema.optionalKey(Schema.String),
  after: Schema.optionalKey(Schema.String),
});
export interface ScriptEdit extends Schema.Schema.Type<typeof ScriptEdit> {}

// What the agent asks the open editor to do or show.
export const ViewCommand = Schema.Union([
  Schema.Struct({ type: Schema.tag("showScene"), scene: Schema.Number }),
  Schema.Struct({ type: Schema.tag("playFrom"), scene: Schema.Number }),
  Schema.Struct({
    type: Schema.tag("stage"),
    stage: DraftStage,
    note: Schema.optionalKey(Schema.String),
  }),
  // The script on disk changed: who changed it, and what.
  Schema.Struct({ type: Schema.tag("edited"), by: Author, edits: Schema.Array(ScriptEdit) }),
]);
export type ViewCommand = typeof ViewCommand.Type;

export const ChatEvent = Schema.Union([
  Schema.Struct({ type: Schema.tag("start"), session: Schema.String, model: Schema.String }),
  Schema.Struct({ type: Schema.tag("text"), text: Schema.String }),
  Schema.Struct({ type: Schema.tag("tool"), text: Schema.String }),
  Schema.Struct({
    type: Schema.tag("done"),
    session: Schema.String,
    cost: Schema.Number,
    failed: Schema.Boolean,
  }),
  Schema.Struct({ type: Schema.tag("error"), text: Schema.String }),
  Schema.Struct({
    type: Schema.tag("end"),
    changed: Schema.Boolean,
    // Set when the agent left an unreadable script and the previous one was restored.
    reverted: Schema.optionalKey(Schema.String),
    // What the run changed in the script, from its start to its end.
    edits: Schema.optionalKey(Schema.Array(ScriptEdit)),
    state: VideoState,
  }),
]);
export type ChatEvent = typeof ChatEvent.Type;
