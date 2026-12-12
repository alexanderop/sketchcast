// The editor. On the left the script as a list of scenes, in the middle the picture and the voice
// timeline, on the right the form for the selected scene or the chat. Every edit, by hand or by
// the agent, ends up in script.json. This file finishes the component: its first Model, its
// timers and streams, the keys, and the Layers it provides.
import { Component, Subscription, Router } from "@effect/ui";
import { HtmlSubscription } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import {
  CheckVersion,
  DownloadRender,
  LoadChange,
  PlayClip,
  ReadPeaks,
  RunJob,
  SaveScript,
  FindReferences,
  UploadMedia,
} from "./Editor.commands.ts";
import {
  Activity,
  Audition,
  DraftPhase,
  EditorDef,
  EditorMessage,
  SavePhase,
} from "./Editor.def.ts";
import type { EditorModel, EditorProps } from "./Editor.def.ts";
import { auditionUpdate } from "./Editor.audition.ts";
import { draftingUpdate } from "./Editor.drafting.ts";
import {
  PANEL_LIMITS,
  actionsOfModel,
  hasVideo,
  keyRows,
  keysActive,
  needsAttention,
  sizeOf,
  voiceSignature,
} from "./Editor.logic.ts";
import { Media } from "./Editor.media.ts";
import { overlaysUpdate } from "./Editor.overlays.ts";
import { editorView } from "./Editor.view.ts";
import { playbackUpdate } from "./Editor.playback.ts";
import { selectionUpdate } from "./Editor.selection.ts";
import { syncUpdate } from "./Editor.sync.ts";
import { workUpdate } from "./Editor.work.ts";
import { AppRoute } from "./routes.ts";
import { shouldStartTour } from "./Tour.logic.ts";
import { ListSummaries, ListVideos, RefreshVideos } from "./queries/ListVideos.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { Preferences, WritePreference } from "./services/Preferences.ts";

/** The Model the editor starts from, with what this browser remembers. */
export const initialModel = ({
  initialPreferences: remembered,
  route,
}: EditorProps): EditorModel => ({
  route,
  left: null,
  state: null,
  draft: null,
  saving: SavePhase.Saved(),
  edits: 0,
  problems: [],
  activity: Activity.Idle(),
  uploads: 0,
  warnings: [],
  thumbnail: "",
  short: "",
  checking: false,
  peaks: [],
  // The video an address names opens in place of the one this browser remembers.
  lastVideo: route._tag === "Video" ? route.params.name : remembered.lastVideo,
  audition: Audition.Silent(),
  drafting: {
    creating: false,
    idea: "",
    newName: "",
    style: "explainer",
    format: "both",
    startWith: "draft",
    stage: null,
    phase: DraftPhase.None(),
    agentWorking: false,
    references: [],
    finding: false,
    findFailed: null,
    reference: null,
    watching: null,
    seed: null,
    seedHeld: false,
  },
  draftPhases: remembered.draftPhases,
  selectedScene: 0,
  selectedLine: null,
  picked: null,
  tab: remembered.tab,
  time: 0,
  playing: false,
  program: null,
  layouts: remembered.layouts ?? {},
  zoom: remembered.zoom,
  workspace: remembered.workspace ?? "studio",
  openingFrame: false,
  quickPrompt: null,
  focusMode: false,
  hideScript: remembered.workspace === "design" || remembered.workspace === "storyboard",
  hideInspector: true,
  timelineView: remembered.workspace === "timing" ? "expanded" : "compact",
  preview: "off",
  tallView: false,
  recording: null,
  paletteOpen: false,
  showRendered: false,
  touring: false,
  tourSeen: remembered.tourSeen,
  shortcutsOpen: false,
  settingsOpen: false,
  tip: null,
  sceneListWidth: sizeOf(remembered.sceneListWidth, PANEL_LIMITS.sceneList),
  inspectorWidth: sizeOf(remembered.inspectorWidth, PANEL_LIMITS.inspector),
  compactHeight: sizeOf(remembered.compactHeight ?? 320, PANEL_LIMITS.timeline),
  timingHeight: sizeOf(remembered.timingHeight ?? 320, PANEL_LIMITS.timeline),
  undoHint: "",
  timelineHeight: sizeOf(remembered.timelineHeight, PANEL_LIMITS.timeline),
  notices: [],
  nextNotice: 1,
  agentEdit: null,
  flash: null,
});

const after = <A>(duration: `${number} ${"millis" | "seconds"}`, message: A) =>
  Effect.as(Effect.sleep(duration), message);

// What the agent asks the editor that has this video open to show. The stream ends when another
// video opens; a broken connection is not worth a message.
const watchView = (name: string) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return client.watchView({ name }).pipe(
        Stream.map((view) => EditorMessage.Viewed({ view })),
        Stream.catchCause(() => Stream.empty),
      );
    }),
  );

const shortcutsOf = (model: EditorModel) =>
  HtmlSubscription.shortcuts(
    keyRows(actionsOfModel(model)).map((row) => ({
      key: row.key,
      message: EditorMessage.PressedShortcut({ id: row.id }),
      mod: row.mod,
      alt: row.alt,
      ...(row.shift === undefined ? {} : { shift: row.shift }),
      whileTyping: row.whileTyping,
      // The palette's key also closes it again.
      whileModal: row.whileTyping,
    })),
  );

export const EditorNoDeps = EditorDef.make({
  init: ($) => initialModel($.props),
  update: {
    ...workUpdate,
    ...syncUpdate,
    ...auditionUpdate,
    ...draftingUpdate,
    ...selectionUpdate,
    ...playbackUpdate,
    ...overlaysUpdate,
  },
  subscriptions: ({ model }) => [
    // The version poll, and while the server is away, the list of videos.
    Subscription.make(
      "poll",
      Stream.fromEffectRepeat(after("2 seconds", EditorMessage.TickedPoll())),
    ),
    // The pause after an edit. Each edit restarts it, so typing is one save.
    model.saving._tag === "Changed" &&
      Subscription.make("pause", model.edits, () =>
        Stream.fromEffect(after("600 millis", EditorMessage.WaitedLongEnough())),
      ),
    // The seconds a job has taken, for the header.
    model.activity._tag !== "Idle" &&
      Subscription.make(
        "jobClock",
        Stream.fromEffectRepeat(after("1 seconds", EditorMessage.TickedJob())),
      ),
    model.state !== null && Subscription.make("watchView", model.state.name, watchView),
    // The address follows the open video and the selected scene, and is followed in turn.
    Router.subscription(AppRoute, model.route, (route) => EditorMessage.ChangedRoute({ route })),
    model.state !== null &&
      Subscription.make("place", `${model.state.name}:${model.selectedScene}`, () =>
        Stream.make(EditorMessage.MovedPlace()),
      ),
    // The waveforms are read again whenever a voice file may have changed.
    model.state !== null &&
      Subscription.make("voice", voiceSignature(model.state), () =>
        Stream.make(EditorMessage.ChangedVoice()),
      ),
    shouldStartTour({
      seen: model.tourSeen || model.touring,
      hasVideo: hasVideo(model),
      needsAttention: needsAttention(model),
    }) && Subscription.make("tour", Stream.make(EditorMessage.ReadyForTour())),
    keysActive(model) && shortcutsOf(model),
    // A new video's chat gets its first request once it is on screen.
    model.drafting.seedHeld &&
      model.state !== null &&
      // In the library there are no panels yet: the request waits until the editor shows.
      model.route._tag === "Video" &&
      Subscription.make("showChat", model.state.name, () =>
        Stream.make(EditorMessage.ShowedChat()),
      ),
  ],
  view: editorView,
});

// Every Command and query the editor runs. Its children name the same Layers.
export const editorCommands = Layer.mergeAll(
  SaveScript.layer,
  RunJob.layer,
  DownloadRender.layer,
  UploadMedia.layer,
  FindReferences.layer,
  CheckVersion.layer,
  LoadChange.layer,
  ReadPeaks.layer,
  PlayClip.layer,
  ListVideos.layer,
  ListSummaries.layer,
  RefreshVideos.layer,
  WritePreference.layer,
);

// The editor owns the connection, the stored preferences and the sound for its whole life, so
// the components below it share these instances.
const editorLayer = editorCommands.pipe(
  Layer.provideMerge(
    Layer.mergeAll(EditorClient.layerBrowser, Preferences.layerBrowser, Media.layerBrowser),
  ),
);

export const Editor = EditorNoDeps.pipe(Component.provide(editorLayer));
