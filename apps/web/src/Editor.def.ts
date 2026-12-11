// The root of the editor: its props, its Model and every message it handles, as Schemas, and the
// definition the update slices and the view are typed against. `Editor.ts` finishes it.
import { UiSchema } from "@effect/ui";
import type { Component, Router } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import type {
  CheckVersion,
  DownloadRender,
  FindReferences,
  LoadChange,
  PlayClip,
  ReadPeaks,
  RunJob,
  SaveScript,
  UploadMedia,
} from "./Editor.commands.ts";
import type { EditorClient } from "./services/EditorClient.ts";
import { PaletteRun } from "./Palette.logic.ts";
import { DraftVideo, Picked, SceneData } from "./domain/Draft.ts";
import {
  ActionId,
  AgentEdit,
  Flash,
  MadeAs,
  MenuDo,
  Seed,
  ShownNotice,
  VoiceVersion,
} from "./domain/Editor.ts";
import {
  FoundVideo,
  Peaks,
  Program,
  UploadOutcome,
  VideoFormat,
  VideoState,
  VideoStyle,
  ViewCommand,
} from "./domain/State.ts";
import { StepId } from "./domain/Steps.ts";
import { ListSummaries, ListVideos, type RefreshVideos } from "./queries/ListVideos.ts";
import { AppRoute } from "./routes.ts";
import {
  VideoLayout,
  Workspace,
  InitialPreferences,
  type WritePreference,
} from "./services/Preferences.ts";

// The slow jobs, each one request to the server. Part 0 of a Short is the whole video.
export const Job = UiSchema.TaggedEnum({
  Load: { name: Schema.String },
  Voice: {},
  Render: { thenExport: Schema.Boolean },
  Thumbnail: {},
  Short: { part: Schema.Number },
  Discard: { part: Schema.Number },
  Undo: {},
  Redo: {},
  Use: { line: Schema.Number, source: VoiceVersion },
  RemoveTake: { line: Schema.Number },
  Create: {
    manual: Schema.optionalKey(Schema.Boolean),
    format: Schema.optionalKey(VideoFormat),
    name: Schema.String,
    title: Schema.String,
    idea: Schema.String,
  },
});
export type Job = typeof Job.Type;

// What a job answered: the new state, if it made one, the file it wrote, and a render's warnings.
export const JobResult = Schema.Struct({
  state: Schema.optionalKey(VideoState),
  file: Schema.optionalKey(Schema.String),
  warnings: Schema.optionalKey(Schema.Array(Schema.String)),
});
export type JobResult = typeof JobResult.Type;

// Changed: an edit waits for the pause before it is saved. Unsaved: the last save found problems
// or failed, and the draft differs from the file until the next edit is saved.
export const SavePhase = UiSchema.TaggedEnum({ Saved: {}, Changed: {}, Saving: {}, Unsaved: {} });
export type SavePhase = typeof SavePhase.Type;

// Queued: the job waits for the draft to be saved first.
export const Activity = UiSchema.TaggedEnum({
  Idle: {},
  Queued: { job: Job, waited: Schema.Number },
  Running: { job: Job, waited: Schema.Number },
});
export type Activity = typeof Activity.Type;

// Listening outside the monitor: a whole part, sentence after sentence, or one version of a sentence.
export const Audition = UiSchema.TaggedEnum({
  Silent: {},
  Part: { part: Schema.Number, position: Schema.Number },
  Take: { source: VoiceVersion },
});
export type Audition = typeof Audition.Type;

// Where a file you add goes: the selected scene (a screenshot or a clip), the music, or only the
// video's folder, from the media panel.
export const UploadUse = Schema.Literals(["scene", "music", "library"]);
export type UploadUse = typeof UploadUse.Type;

// None, a brainstorm where the agent asks before anything is written (`answered` once it has),
// or a draft that waits for your decision. Remembered per video.
export const DraftPhase = UiSchema.TaggedEnum({
  None: {},
  Brainstorm: { style: VideoStyle, answered: Schema.Boolean },
  Waiting: {},
});
export type DraftPhase = typeof DraftPhase.Type;

const MakingStage = Schema.Literals(["draft", "sources", "voice"]);
export type MakingStage = typeof MakingStage.Type;

// The New video dialog, the requests the editor hands to the chat, and the stage the agent reports.
export const DraftingModel = Schema.Struct({
  // The dialog is open. What you typed stays when it closes without a new video.
  creating: Schema.Boolean,
  idea: Schema.String,
  newName: Schema.String,
  // How the next video teaches. It stays as picked for the videos after it.
  style: VideoStyle,
  // What is made of the next video: the wide video, a Short, or both.
  format: MadeAs,
  startWith: Schema.Literals(["draft", "brainstorm", "manual"]),
  stage: Schema.NullOr(
    Schema.Struct({ stage: MakingStage, note: Schema.optionalKey(Schema.String) }),
  ),
  phase: DraftPhase,
  agentWorking: Schema.Boolean,
  // Videos on YouTube that match the idea, and the one picked as the model for this video.
  references: Schema.Array(FoundVideo),
  finding: Schema.Boolean,
  findFailed: Schema.NullOr(Schema.String),
  reference: Schema.NullOr(Schema.String),
  // The one playing in the dialog.
  watching: Schema.NullOr(Schema.String),
  // The last request handed to the chat. A new id makes the chat send it.
  seed: Schema.NullOr(Seed),
  // The chat does not get the seed yet: it is in a video that has only just opened, and the chat
  // sends a seed only when it changes after the chat is there (`ShowedChat` hands it over).
  seedHeld: Schema.Boolean,
});
export type DraftingModel = typeof DraftingModel.Type;

export const Tab = Schema.Literals(["edit", "transitions", "media", "chat"]);
export type Tab = typeof Tab.Type;

// The tabs of the right panel in their order, and the button of each, which its arrows focus.
export const TABS = ["edit", "transitions", "media", "chat"] as const satisfies ReadonlyArray<Tab>;
export const QuickInput = Html.ref("Editor.quick", "input");
export const TabButton = {
  edit: Html.ref("Editor.tab.edit", "button"),
  transitions: Html.ref("Editor.tab.transitions", "button"),
  media: Html.ref("Editor.tab.media", "button"),
  chat: Html.ref("Editor.tab.chat", "button"),
} as const satisfies Record<Tab, unknown>;

export const EditorProps = Schema.Struct({
  initialPreferences: InitialPreferences,
  // The address the editor opens on. Later ones arrive through the Router's subscription.
  route: AppRoute,
});
export type EditorProps = typeof EditorProps.Type;

export const EditorModel = Schema.Struct({
  // Where the address bar is. The open video and the selected scene are written to it, and a
  // change from outside (Back, a link, a typed address) is followed.
  route: AppRoute,
  // The video that was open when you went to the library. It stays loaded, and only another one
  // takes you from the library back into the editor.
  left: Schema.NullOr(Schema.String),
  // The open video as the server has it, and the script as you are editing it.
  state: Schema.NullOr(VideoState),
  draft: Schema.NullOr(DraftVideo),
  // Saving the draft and the slow jobs. `edits` counts edits, so each one starts the pause again.
  saving: SavePhase,
  edits: Schema.Number,
  problems: Schema.Array(Schema.String),
  activity: Activity,
  // Files being added right now. They run beside the jobs, so they are counted apart.
  uploads: Schema.Number,
  warnings: Schema.Array(Schema.String),
  thumbnail: Schema.String,
  short: Schema.String,
  // A version check, or the load after it, is going. The next check waits for it.
  checking: Schema.Boolean,
  peaks: Schema.Array(Peaks),
  // The video that was open last, to open it again when the list arrives.
  lastVideo: Schema.NullOr(Schema.String),
  audition: Audition,
  drafting: DraftingModel,
  // The phase of each video's draft as it is stored, by video name (`storedPhase`).
  draftPhases: Schema.Record(Schema.String, Schema.String),
  selectedScene: Schema.Number,
  selectedLine: Schema.NullOr(Schema.Number),
  picked: Schema.NullOr(Picked),
  tab: Tab,
  // Playback, owned here: the monitor shows `time` and plays while `playing`.
  time: Schema.Number,
  playing: Schema.Boolean,
  program: Schema.NullOr(Program),
  layouts: Schema.Record(Schema.String, VideoLayout),
  zoom: Schema.Number,
  timelineView: Schema.Literals(["collapsed", "compact", "expanded"]),
  workspace: Workspace,
  openingFrame: Schema.Boolean,
  quickPrompt: Schema.NullOr(Schema.String),
  focusMode: Schema.Boolean,
  hideScript: Schema.Boolean,
  hideInspector: Schema.Boolean,
  preview: Schema.Literals(["off", "once", "loop"]),
  tallView: Schema.Boolean,
  // The part the teleprompter records, while it is open.
  recording: Schema.NullOr(Schema.Number),
  paletteOpen: Schema.Boolean,
  showRendered: Schema.Boolean,
  touring: Schema.Boolean,
  tourSeen: Schema.Boolean,
  shortcutsOpen: Schema.Boolean,
  settingsOpen: Schema.Boolean,
  // Which of the header's tooltips shows, by key.
  tip: Schema.NullOr(Schema.String),
  sceneListWidth: Schema.Number,
  inspectorWidth: Schema.Number,
  compactHeight: Schema.Number,
  timingHeight: Schema.Number,
  undoHint: Schema.String,
  timelineHeight: Schema.Number,
  // Newest last, three at most.
  notices: Schema.Array(ShownNotice),
  nextNotice: Schema.Number,
  // A change the agent made that is being loaded, and the last one outlined on the picture.
  agentEdit: Schema.NullOr(AgentEdit),
  flash: Schema.NullOr(Flash),
});
export type EditorModel = typeof EditorModel.Type;

const Line = { line: Schema.Number };

export const EditorMessage = UiSchema.TaggedEnum({
  // Saving and jobs: Subscriptions and Command results.
  WaitedLongEnough: {},
  SucceededSaveScript: { problems: Schema.Array(Schema.String), state: VideoState },
  FailedSaveScript: { message: Schema.String },
  TickedJob: {},
  SucceededRunJob: { result: JobResult },
  FailedRunJob: { message: Schema.String },
  CompletedDownloadRender: { title: Schema.String, path: Schema.String },
  SucceededUploadMedia: { use: UploadUse, outcome: UploadOutcome },
  FailedUploadMedia: { message: Schema.String },
  // In step with the server and the agent.
  TickedPoll: {},
  SucceededCheckVersion: { name: Schema.String, version: Schema.Number },
  FailedCheckVersion: {},
  SucceededLoadChange: { state: VideoState },
  FailedLoadChange: {},
  ListedVideos: { names: Schema.Array(Schema.String) },
  ChangedVoice: {},
  SucceededReadPeaks: { name: Schema.String, peaks: Schema.Array(Peaks) },
  FailedReadPeaks: {},
  Viewed: { view: ViewCommand },
  // The address changed: on load, by Back or forward, or because the editor wrote it.
  ChangedRoute: { route: AppRoute },
  // Another video is open or another scene is selected, so the address may be out of date.
  MovedPlace: {},
  // The library: a card was chosen, and the way back to it from a video.
  PickedLibraryVideo: { name: Schema.String },
  ClickedLibrary: {},
  EndedClip: {},
  ReadyForTour: {},
  PressedShortcut: { id: ActionId },
  // The header.
  ChangedVideoSelect: { name: Schema.String },
  ClickedPaletteButton: {},
  ClickedUndo: {},
  ClickedRedo: {},
  ZoomedTimeline: { zoom: Schema.Number },
  ChoseTimelineView: { view: Schema.Literals(["collapsed", "compact", "expanded"]) },
  ChoseWorkspace: { workspace: Workspace },
  ToggledScript: {},
  ToggledInspector: {},
  ClickedReplay: {},
  ClickedLoop: {},
  SoughtWord: { line: Schema.Number, time: Schema.Number },
  ChangedQuickPrompt: { text: Schema.String },
  ClosedQuickPrompt: {},
  SentQuickPrompt: {},
  PlayedSentence: { line: Schema.Number },
  ClickedWide: {},
  ClickedTall: {},
  ClickedEditTab: {},
  // An arrow, Home or End on the tabs: open that tab and move the focus to it.
  PressedTabsKey: { tab: Tab },
  ClickedChatTab: {},
  ClickedTransitionsTab: {},
  RequestedChangeTransitions: { scene: SceneData },
  // The media panel: a file put into the selected scene, the thing it added, and files to keep.
  ClickedMediaTab: {},
  RequestedChangeMedia: { scene: SceneData },
  RequestedPickMedia: { place: Schema.String },
  RequestedUploadMedia: { file: Schema.instanceOf(File) },
  RejectedMedia: { reason: Schema.String },
  // A transition card was dropped on a scene of the timeline.
  RequestedTransitionTimeline: { scene: Schema.Number, into: Schema.String },
  ChoseStep: { id: StepId },
  ClickedNextToFix: {},
  // The header and the library both ask for one. The dialog sends the rest as they are.
  RequestedNewVideo: {},
  ClosedDialog: {},
  TypedIdea: { text: Schema.String },
  TypedName: { text: Schema.String },
  PickedStyle: { style: VideoStyle },
  PickedFormat: { format: MadeAs },
  StartedBlank: {},
  SubmittedIdea: {},
  // Reference videos: found for the idea, played in the dialog, and one picked as the model.
  ClickedFindReferences: {},
  SucceededFindReferences: { videos: Schema.Array(FoundVideo) },
  FailedFindReferences: { message: Schema.String },
  ClickedWatchReference: { id: Schema.String },
  PickedReference: { id: Schema.String },
  ClickedBrainstorm: {},
  ClickedReview: {},
  // An action of `SCENE_ACTIONS`, by its label.
  ClickedSceneAction: { label: Schema.String },
  ClickedFirstVersion: {},
  ClickedAnotherAngle: {},
  ClickedDraftFromBrief: {},
  // The panels with the chat are on screen for a new video: the held seed may go to the chat.
  ShowedChat: {},
  UpdatedChatVideo: { state: VideoState },
  ChangedChatScript: {},
  StartedChatAgent: {},
  SettledChatAgent: {},
  ClearedChat: {},
  SelectedOutlineScene: { index: Schema.Number },
  RequestedAddOutlineScene: { part: Schema.Number, at: Schema.Number, kind: Schema.Number },
  RequestedRemoveOutlineScene: { index: Schema.Number },
  RequestedMoveOutlineScene: { index: Schema.Number, by: Schema.Number },
  RequestedCopyOutlineScene: { index: Schema.Number },
  RequestedAddOutlinePart: { after: Schema.optionalKey(Schema.Number) },
  RenamedOutlinePart: { part: Schema.Number, name: Schema.String },
  MovedOutlineSentence: {
    from: Schema.Number,
    at: Schema.Number,
    to: Schema.Number,
    before: Schema.Number,
  },
  MergedOutlineSentence: { scene: Schema.Number, sentence: Schema.Number, text: Schema.String },
  EditedOutlineSentence: { scene: Schema.Number, sentence: Schema.Number, text: Schema.String },
  RequestedRemoveOutlinePart: { part: Schema.Number },
  RequestedRecordOutlinePart: { part: Schema.Number },
  RequestedListenOutlinePart: { part: Schema.Number },
  ChoseOutlineMenu: { does: MenuDo },
  RequestedSeekTimeline: { time: Schema.Number },
  SelectedTimelineLine: Line,
  SelectedTimelineScene: { index: Schema.Number },
  RequestedPlaceTimelineScene: { from: Schema.Number, before: Schema.Number },
  RequestedRemoveTimelineScene: { index: Schema.Number },
  ChoseTimelineMenu: { does: MenuDo },
  // The monitor. It shows `time` and `playing` and asks for every change.
  BuiltMonitorProgram: { program: Program },
  AdvancedMonitor: { time: Schema.Number },
  ReachedMonitorEnd: {},
  RequestedToggleMonitor: {},
  RequestedStepMonitor: { frames: Schema.Number },
  RequestedJumpMonitor: { by: Schema.Number },
  RequestedSeekMonitor: { time: Schema.Number },
  PickedMonitorTarget: {
    scene: Schema.Number,
    edit: Schema.optionalKey(Schema.String),
    line: Schema.optionalKey(Schema.Number),
    quiet: Schema.optionalKey(Schema.Boolean),
    alt: Schema.optionalKey(Schema.Boolean),
  },
  RequestedChangeMonitor: { video: DraftVideo },
  // The image tool of a whiteboard: its pictures are in the media panel.
  RequestedMediaTabMonitor: {},
  RequestedMoveTimingTimeline: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    after: Schema.Number,
    length: Schema.optionalKey(Schema.Number),
  },
  RequestedRemoveMoveTimeline: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
  // The item bars: a thing selected from its bar, and a scene whose moves an end's drag retimed.
  RequestedPickTimeline: { place: Schema.String },
  RequestedChangeSceneTimeline: { scene: Schema.Number, data: SceneData },
  // The inspector: the scene form, the drop overlay, the voice of the selected sentence.
  RequestedChangeSceneForm: { scene: SceneData },
  // The layers list: a thing selected from its row, and one shown at the second where it is seen.
  PickedLayer: { place: Schema.String },
  RequestedShowLayer: { place: Schema.String, time: Schema.Number },
  ChoseSceneFormFile: { file: Schema.instanceOf(File) },
  RejectedSceneFormFile: { reason: Schema.String },
  ChoseDropFile: { file: Schema.instanceOf(File) },
  RejectedDropFile: { reason: Schema.String },
  ClickedAudition: { source: VoiceVersion },
  ClickedUseVoice: { source: VoiceVersion },
  ClickedRemoveTake: {},
  ToggledSentenceSilence: {},
  ClickedRecordAgain: {},
  ClickedPartBackToAi: {},
  RequestedOpenVideoSettings: {},
  RequestedCloseVideoSettings: {},
  RequestedChangeVideoSettings: { draft: DraftVideo },
  ChoseVideoSettingsMusic: { file: Schema.instanceOf(File) },
  RequestedRemoveMusicVideoSettings: {},
  RequestedThumbnailVideoSettings: {},
  // `part` counts from 1; 0 is the whole video.
  RequestedShortVideoSettings: { part: Schema.Number },
  // The rendered video sheet and the notices.
  RequestedCloseRendered: {},
  ClickedRenderAgain: {},
  ClickedExport: {},
  DismissedNotice: { id: Schema.Number },
  RequestedShowRenderNotices: {},
  // The teleprompter, the tour, the palette, the shortcuts sheet and the panel edges.
  UpdatedTeleprompterVideo: { state: VideoState },
  RequestedCloseTeleprompter: {},
  RequestedOpenTour: {},
  RequestedCloseTour: {},
  EndedTour: {},
  RequestedOpenPalette: {},
  RequestedClosePalette: {},
  RanPaletteItem: { run: PaletteRun },
  RequestedOpenShortcuts: {},
  RequestedCloseShortcuts: {},
  RequestedTourShortcuts: {},
  RequestedSizeSceneList: { size: Schema.Number },
  RequestedSizeInspector: { size: Schema.Number },
  RequestedSizeTimeline: { size: Schema.Number },
  // The header's tooltips.
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
});
export type EditorMessage = typeof EditorMessage.Type;

export const EditorDef = Html.component({
  name: "Editor",
  restore: false,
  props: EditorProps,
  model: EditorModel,
  message: EditorMessage,
  queries: {
    videos: {
      query: ListVideos,
      args: () => ({}),
      onChange: (result) =>
        EditorMessage.ListedVideos({ names: result._tag === "Success" ? result.value : [] }),
    },
    // What the library shows of every video.
    summaries: { query: ListSummaries, args: () => ({}) },
  },
});

type QueriesOf<D> =
  D extends Component.Definition<
    infer _N,
    infer _P,
    infer _M,
    infer _Msg,
    infer _E,
    infer _V,
    infer L,
    infer _Rcv,
    infer _Sl,
    infer _SR,
    infer _SV,
    infer _Rp
  >
    ? L
    : never;

// Everything the update steps may run.
export type EditorRequirements =
  | SaveScript
  | RunJob
  | DownloadRender
  | UploadMedia
  | FindReferences
  | CheckVersion
  | LoadChange
  | ReadPeaks
  | PlayClip
  | RefreshVideos
  | WritePreference
  | Router.Push
  | Router.Replace
  | EditorClient;

// One step of `update`, as the helpers in `Editor.steps.ts` take and return it.
export type EditorStep = Component.Step<
  EditorModel,
  EditorMessage,
  never,
  EditorRequirements,
  QueriesOf<typeof EditorDef>
>;
