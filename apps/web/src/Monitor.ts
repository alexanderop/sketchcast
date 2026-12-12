// The program monitor. It plays the video live, as the script stands right now: picture, voice and
// sound, with no render. While it stands still you can click anything on the picture to select it
// and double-click text to change it. The owner keeps the playhead and whether it plays; the
// frames follow those props, and the transport bar only asks.
import { Command, Component, Mount, Subscription, UiSchema, type View as UiView } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { CANVAS_COLORS, isHexColor } from "@sketchcast/core/canvasLook";
import { LIMITS } from "@sketchcast/core/limits";

import { HAND_KEYS, isDeleteKey, keysOf } from "./actions.logic.ts";
import { isKey, KEYMAP } from "./keys.logic.ts";
import {
  colorItems,
  COLORS,
  hexOf,
  itemsOf,
  nextFill,
  setItemField,
  setItemsStyle,
  styleApplies,
  styleStripAt,
  type Keying,
  type StyleKey,
  type StyleStrip,
} from "./BlocksForm.logic.ts";
import { DraftVideo, Picked, SceneData, sceneAt, updateSceneAt } from "./domain/Draft.ts";
import { Flash, MenuDo } from "./domain/Editor.ts";
import { Program, ProgramFormat } from "./domain/State.ts";
import { pictureMenu } from "./menus.logic.ts";
import {
  backPage,
  clampView,
  fieldBox,
  FIT,
  type FrameMessage,
  pictureKey,
  postsFor,
  type PressedKey,
  preparing,
  readField,
  recordUntil,
  pannedBy,
  regionBetween,
  sameScene,
  sameView,
  SHOT,
  type Share,
  stepAt,
  steppedZoom,
  timecode,
  typedEdit,
  IMAGE_TOOL,
  TOOLS,
  type View,
  wheeled,
  writeField,
  zoomPercent,
  nextGuides,
  snapModeOf,
  nudgeFrom,
} from "./Monitor.logic.ts";
import { hintOf } from "./Highlight.logic.ts";
import {
  addItem,
  type Align,
  alignItems,
  applyCameraDrag,
  applyDrags,
  applyEntrance,
  applyRoute,
  applyExit,
  distributeItems,
  exitOf,
  itemsAt,
  NEAR_MOVE,
  PASTE_OFFSET,
  pasteItems,
  removeThings,
  reorderItems,
  selectedPlaces,
  takesMoves,
  thingAt,
  thingsOf,
  toggled,
} from "./Place.logic.ts";
import { pictureOf, placePicture } from "./Media.logic.ts";
import { RightMenu, rightMenuOf } from "./RightMenu.ts";
import { guidesLabel, guidesView, snapsView, trailView } from "./Monitor.guides.ts";
import { EditorClient } from "./services/EditorClient.ts";
import {
  GuidesSetting,
  Preference,
  Preferences,
  WritePreference,
  writePreference,
} from "./services/Preferences.ts";
import { Icon } from "./ui/Icon.ts";
import { Roving } from "./ui/Roving.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import * as UI from "./ui/Controls.ts";
import "./Monitor.css";

export const MonitorProps = Schema.Struct({
  name: Schema.String,
  // The draft as it is now. A change builds the picture again after a pause in the typing.
  focusMode: Schema.optionalKey(Schema.Boolean),
  replayScope: Schema.optionalKey(Schema.Literals(["scene", "sentence"])),
  canReplay: Schema.optionalKey(Schema.Boolean),
  looping: Schema.optionalKey(Schema.Boolean),
  pictures: Schema.optionalKey(Schema.Array(Schema.String)),
  video: DraftVideo,
  // The playhead in seconds, and whether it plays. The owner keeps both.
  time: Schema.Number,
  playing: Schema.Boolean,
  range: Schema.optional(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  repeat: Schema.optional(Schema.Boolean),
  // The scene the inspector shows, across all parts.
  selectedScene: Schema.Number,
  // The vertical Short instead of the wide video.
  tall: Schema.Boolean,
  // Changes whenever a voice file of the video may have changed: a take was recorded, the AI
  // voice was made, or a sentence switched between the two. The picture is timed to the voice
  // and names its files, so it is built again.
  voice: Schema.String,
  // What is selected, marked on the picture.
  picked: Schema.optionalKey(Picked),
  // Whether the editor's keys work now: off while a dialog, the teleprompter or the tour is open.
  keys: Schema.optionalKey(Schema.Boolean),
  // The guides over the picture, as last stored (`Preference.guides`). Read once.
  initialGuides: Schema.optionalKey(GuidesSetting),
  // Whether a drag snaps, as last stored (`Preference.snap`). Read once.
  initialSnap: Schema.optionalKey(Schema.Boolean),
  // The agent's last change, to outline on the picture once the page that shows it is up.
  flash: Schema.optionalKey(Flash),
});
export type MonitorProps = typeof MonitorProps.Type;

const FrameIndex = Schema.Literals([0, 1]);

const Box = Schema.Struct({
  left: Schema.Number,
  top: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
});

const Region = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
});

// How many drags the editor did not take up, and the things the last one was of.
const Refused = Schema.Struct({ count: Schema.Number, places: Schema.Array(Schema.String) });

// How many times the selection was pushed by a key, and the last push, as shares of the picture.
const Nudged = Schema.Struct({
  count: Schema.Number,
  scene: Schema.Number,
  places: Schema.Array(Schema.String),
  dx: Schema.Number,
  dy: Schema.Number,
});

// A run of pushes by the arrows (`NudgeRun` in Monitor.logic.ts).
const NudgeRunSchema = Schema.Struct({
  scene: Schema.Number,
  places: Schema.Array(Schema.String),
  time: Schema.Number,
  base: SceneData,
  last: SceneData,
  dx: Schema.Number,
  dy: Schema.Number,
});

// The things selected together with the one the editor picked. They count only while that one is
// still the pick in that scene, so a pick from elsewhere starts a new selection.
const Also = Schema.Struct({
  scene: Schema.Number,
  primary: Schema.String,
  places: Schema.Array(Schema.String),
});
type Also = typeof Also.Type;
const NO_ALSO: Also = { scene: -1, primary: "", places: [] };

// The text box over an element of the picture while it is being typed into.
const Field = Schema.Struct({
  scene: Schema.Number,
  edit: Schema.String,
  line: Schema.optionalKey(Schema.Number),
  value: Schema.String,
  mono: Schema.Boolean,
  left: Schema.Number,
  top: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  size: Schema.Number,
});
type Field = typeof Field.Type;

// The size of the screen the picture is drawn on, in pixels.
const Screen = Schema.Struct({ width: Schema.Number, height: Schema.Number });

// An element of the picture that holds words: its field, where it shows and its letters' size.
const FieldAt = Schema.Struct({
  edit: Schema.String,
  line: Schema.optionalKey(Schema.Number),
  box: Box,
  size: Schema.Number,
});
type FieldAt = typeof FieldAt.Type;

// What the picture's menu was last opened on: a thing, with the words it would edit, or an empty
// spot of a scene.
const MenuAt = Schema.Struct({
  scene: Schema.Number,
  place: Schema.optionalKey(Schema.String),
  text: Schema.optionalKey(FieldAt),
  screen: Screen,
});
type MenuAt = typeof MenuAt.Type;

const ViewSchema = Schema.Struct({ zoom: Schema.Number, x: Schema.Number, y: Schema.Number });

const OrderSchema = Schema.Literals(["forward", "backward", "front", "back"]);
const AlignSchema = Schema.Literals(["left", "center", "right", "top", "middle", "bottom"]);
const ZoomBy = Schema.Literals([1, -1, 0]);

const Trail = Schema.Struct({
  points: Schema.Array(Schema.Tuple([Schema.Number, Schema.Number])),
  live: Schema.Boolean,
});

// What a drag on the picture snapped to, as shares of the picture (`snap.logic.ts` in the core):
// the lines it lies on, and the equal gaps it stands at.
const SnapAxis = Schema.Literals(["x", "y"]);
const SnapLine = Schema.Struct({
  axis: SnapAxis,
  at: Schema.Number,
  from: Schema.Number,
  to: Schema.Number,
});
const Snaps = Schema.Struct({ guides: Schema.Array(SnapLine), gaps: Schema.Array(SnapLine) });

// One sample of a recorded drag: seconds since it began, and how far the thing was pushed.
const PathSample = Schema.Struct({ t: Schema.Number, dx: Schema.Number, dy: Schema.Number });

export const MonitorModel = Schema.Struct({
  // The version in the front frame, null until the first one is drawn.
  shown: Schema.NullOr(Program),
  front: FrameIndex,
  // How many versions took over the front frame: the frames are told again on each.
  version: Schema.Number,
  pages: Schema.Tuple([Schema.String, Schema.String]),
  // A newer version that loads in the back frame and takes over once it is ready.
  next: Schema.NullOr(Program),
  // Why the newest draft cannot be drawn. The last good picture stays.
  failed: Schema.String,
  // The draft and the shape last asked for, as keys, so a change can tell what changed.
  asked: Schema.String,
  shape: Schema.String,
  field: Schema.NullOr(Field),
  // The scene whose zoom region is being dragged on the picture.
  zooming: Schema.NullOr(Schema.Number),
  tip: Schema.NullOr(Schema.String),
  // What a press on a canvas does: "select", or the kind of item it draws.
  tool: Schema.String,
  // While on, a drag in a later sentence is recorded as a move of that sentence.
  keying: Schema.Boolean,
  // The picture keeps showing a drag until the new version takes over. A drag that changed
  // nothing is counted here, and the front frame undoes what it showed of it.
  refused: Refused,
  also: Also,
  // The items copied, as the script holds them. Each paste moves them on a little.
  clipboard: Schema.Array(Schema.Record(Schema.String, Schema.Unknown)),
  // The scene they were copied in.
  copiedFrom: Schema.Number,
  // A push by a key changes the draft at once; the front frame shows it until it is built.
  nudged: Nudged,
  // The run of pushes going on, so a run is worked out from where it started.
  nudging: Schema.NullOr(NudgeRunSchema),
  // Whether the focus is on an element that moves with the arrows itself: they are its own then.
  arrowsTaken: Schema.Boolean,
  // The right-click menu of the picture: what it was opened on, and whether it is open. It keeps
  // what it shows while it closes.
  menu: Schema.NullOr(MenuAt),
  menuOpen: Schema.Boolean,
  // How the picture is looked at. A view of this editor only, and Fit again in another scene.
  view: ViewSchema,
  // Whether the buttons that line up the selection are open.
  aligning: Schema.Boolean,
  // Whether the colour of its own, past the palette, is open.
  coloring: Schema.Boolean,
  // The safe boxes and the grid over the picture, which G steps through.
  guides: GuidesSetting,
  // The way the pointer went in the drag being recorded as moves, as shares of the picture. It
  // fades once the drag is let go, and the next recorded drag starts a new one.
  trail: Schema.NullOr(Trail),
  // Whether a drag snaps, and what the drag going on snapped to.
  snap: Schema.Boolean,
  snaps: Schema.NullOr(Snaps),
  // A new picture is on its way: from a change of the draft to the page that takes over.
  building: Schema.Boolean,
  // The agent's change the frames outline, and one that waits for the picture that shows it.
  flash: Schema.NullOr(Flash),
  flashWaiting: Schema.NullOr(Flash),
});
export type MonitorModel = typeof MonitorModel.Type;

export const MonitorMessage = UiSchema.TaggedEnum({
  ChangedDraft: { key: Schema.String, shape: Schema.String },
  CompletedWaitBeforeBuild: {},
  SucceededBuildProgram: { program: Program },
  FailedBuildProgram: { message: Schema.String },
  // From the frames: a page is ready, and what the front one reports.
  LoadedPage: { frame: FrameIndex },
  ReportedTime: { time: Schema.Number },
  ReportedPlaying: { playing: Schema.Boolean },
  ClickedPicture: {
    scene: Schema.Number,
    edit: Schema.optionalKey(Schema.String),
    line: Schema.optionalKey(Schema.Number),
    alt: Schema.Boolean,
    // Shift adds the thing to what is selected, or takes it out.
    shift: Schema.optionalKey(Schema.Boolean),
  },
  // A box dragged on an empty board: the things it touches.
  MarqueedPicture: {
    scene: Schema.Number,
    places: Schema.Array(Schema.String),
    shift: Schema.Boolean,
  },
  DoubleClickedPicture: {
    scene: Schema.Number,
    edit: Schema.String,
    line: Schema.optionalKey(Schema.Number),
    box: Box,
    size: Schema.Number,
    screen: Screen,
  },
  UpdatedField: { value: Schema.String },
  PressedFieldKey: { key: Schema.String },
  BlurredField: {},
  DraggedRegion: { focus: Region },
  // Work done on the picture by hand: a thing was dragged, an item drawn, an entrance dropped.
  PlacedOnPicture: {
    copy: Schema.optionalKey(Schema.Boolean),
    scene: Schema.Number,
    place: Schema.String,
    dx: Schema.Number,
    dy: Schema.Number,
    dw: Schema.Number,
    dh: Schema.Number,
    turn: Schema.Number,
    // Everything that was moved together, when it was more than the thing under the pointer.
    places: Schema.optionalKey(Schema.Array(Schema.String)),
    // A drag recorded as moves: the route the pointer took, and the second of the video it began
    // at. The picture played on while it was dragged, so the playhead is past that second now.
    path: Schema.optionalKey(Schema.Array(PathSample)),
    from: Schema.optionalKey(Schema.Number),
  },
  // A drag being recorded as moves: the picture plays on to `time`, and the pointer is at (x, y)
  // as shares of the picture.
  RecordedPath: { time: Schema.Number, x: Schema.Number, y: Schema.Number },
  DrewOnPicture: {
    scene: Schema.Number,
    is: Schema.String,
    x: Schema.Number,
    y: Schema.Number,
    w: Schema.Number,
    h: Schema.Number,
    points: Schema.optionalKey(Schema.Array(Schema.Number)),
    // Where the board is on the screen, so a text placed on it opens for typing where it lands.
    board: Schema.optionalKey(Box),
    screen: Schema.optionalKey(Screen),
  },
  DroppedEntrance: { scene: Schema.Number, place: Schema.String, how: Schema.String },
  // A picture of the media panel let go on a whiteboard, at a point as shares of the board.
  DroppedPicture: {
    scene: Schema.Number,
    x: Schema.Number,
    y: Schema.Number,
    picture: Schema.String,
  },
  ClickedTool: { tool: Schema.String },
  // The style strip: a look for every selected item that takes it. A toggle says "on" or "".
  ClickedStyle: {
    key: Schema.Literals([
      "color",
      "fill",
      "stroke",
      "dash",
      "font",
      "align",
      "textSize",
      "weight",
      "mask",
    ]),
    value: Schema.String,
  },
  ChangedPicture: { path: Schema.String },
  ChangedOpacity: { value: Schema.String },
  // A colour of its own, from the colour picker or typed as hex digits.
  RequestedOpenOwnColor: {},
  RequestedCloseOwnColor: {},
  ChangedOwnColor: { value: Schema.String },
  ClickedKeying: {},
  PressedDelete: {},
  // Keys on the picture: a number picks a tool, an arrow pushes the selection by `dx` and `dy`
  // pixels, Escape lets go, and the selection is copied, pasted and duplicated.
  PressedToolKey: { tool: Schema.String },
  PressedNudge: { dx: Schema.Number, dy: Schema.Number },
  // The focus went to an element that moves with the arrows itself, or left it.
  FocusedArrowKeys: { taken: Schema.Boolean },
  PressedEscape: {},
  PressedCopy: {},
  PressedPaste: {},
  ClickedAnimate: {},
  ClickedAsk: {},
  PressedDuplicate: {},
  PressedSelectAll: {},
  PressedOrder: { order: OrderSchema },
  // A right-click on the picture, with the words of the thing under it.
  RightClickedPicture: {
    scene: Schema.Number,
    place: Schema.optionalKey(Schema.String),
    text: Schema.optionalKey(FieldAt),
    screen: Screen,
  },
  RequestedOpenMenu: {},
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
  // A press anywhere on the picture, or a turn of the wheel anywhere, which closes what is open
  // over the picture.
  PressedPicture: {},
  ScrolledPage: {},
  // The zoom: a turn of the wheel, a drag of a zoomed-in picture, a button and a key.
  WheeledPicture: {
    zoom: Schema.Boolean,
    x: Schema.Number,
    y: Schema.Number,
    dx: Schema.Number,
    dy: Schema.Number,
    width: Schema.Number,
    height: Schema.Number,
  },
  PannedPicture: { dx: Schema.Number, dy: Schema.Number },
  ClickedZoom: { by: ZoomBy },
  PressedZoom: { by: ZoomBy },
  PressedGuides: {},
  ClickedGuides: {},
  ClickedSnap: {},
  // From the front frame, while a drag snaps: what it lies on now. Empty once it is let go.
  SnappedOnPicture: { guides: Schema.Array(SnapLine), gaps: Schema.Array(SnapLine) },
  RequestedOpenAlign: {},
  RequestedCloseAlign: {},
  ClickedAlign: { align: AlignSchema },
  ClickedDistribute: { axis: Schema.Literals(["x", "y"]) },
  // Another scene was selected: what was selected in the one before is let go.
  ChangedScene: { scene: Schema.Number },
  // The agent's change arrived as a prop.
  ReceivedFlash: {},
  ClickedDoneZooming: {},
  ClickedReplay: {},
  ClickedLoop: {},
  ClickedToggle: {},
  ClickedStep: { frames: Schema.Number },
  ClickedJump: { by: Schema.Number },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
});
export type MonitorMessage = typeof MonitorMessage.Type;

export const MonitorEvents = UiSchema.TaggedEnum({
  // A new build is on screen.
  Built: { program: Program },
  // While playing: where the playhead is on this animation frame.
  Advanced: { time: Schema.Number },
  // Playback got to the end and stopped.
  ReachedEnd: {},
  // The transport bar asks; the owner does the arithmetic and answers with `time` and `playing`.
  RequestedReplay: {},
  RequestedLoop: {},
  RequestedToggle: {},
  RequestedStep: { frames: Schema.Number },
  RequestedJump: { by: Schema.Number },
  RequestedSeek: { time: Schema.Number },
  // Something on the picture was clicked. `quiet` when the cursor must stay on the picture.
  Picked: {
    scene: Schema.Number,
    edit: Schema.optionalKey(Schema.String),
    line: Schema.optionalKey(Schema.Number),
    quiet: Schema.optionalKey(Schema.Boolean),
    alt: Schema.optionalKey(Schema.Boolean),
  },
  // An edit made on the picture: text typed into an element, a zoom region dragged.
  RequestedChange: { video: DraftVideo },
  // The image tool: a whiteboard's pictures are picked or dragged from the media panel.
  RequestedTransitions: {},
  RequestedChat: {},
  RequestedMediaTab: {},
});
export type MonitorEvents = typeof MonitorEvents.Type;

// Typing is one build: the picture is built once the draft holds still this long.
const PAUSE = Duration.millis(350);

export const WaitBeforeBuild = Command.make("WaitBeforeBuild", { mode: "switch" }, () =>
  Effect.as(Effect.sleep(PAUSE), MonitorMessage.CompletedWaitBeforeBuild()),
);

// Only the newest build counts: a new one interrupts the one still going.
export class BuildProgram extends Command.Service<BuildProgram>()("monitor/BuildProgram", {
  args: { name: Schema.String, draft: DraftVideo, format: ProgramFormat },
  success: MonitorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, draft, format }) =>
        client.buildProgram({ name, draft, format }).pipe(
          Effect.match({
            onSuccess: (program) => MonitorMessage.SucceededBuildProgram({ program }),
            onFailure: ({ message }) => MonitorMessage.FailedBuildProgram({ message }),
          }),
        );
    }),
  );
}

const formatOf = (tall: boolean): ProgramFormat => (tall ? "tall" : "wide");

// A short stand-in for the whole draft, cached per draft: drafts are immutable, and the
// Subscription key is computed after every update, also on each frame of playback.
const hashes = new WeakMap<DraftVideo, string>();
const hashOf = (video: DraftVideo): string => {
  const cached = hashes.get(video);
  if (cached !== undefined) return cached;
  const json = JSON.stringify(video);
  let hash = 5381;
  for (let i = 0; i < json.length; i++) hash = ((hash << 5) + hash + json.charCodeAt(i)) | 0;
  const key = `${json.length}.${(hash >>> 0).toString(36)}`;
  hashes.set(video, key);
  return key;
};
export const shapeKey = (props: Pick<MonitorProps, "name" | "tall">) =>
  `${props.name}|${formatOf(props.tall)}`;
export const draftKey = (props: Pick<MonitorProps, "name" | "tall" | "video" | "voice">) =>
  `${shapeKey(props)}|${hashOf(props.video)}|${props.voice}`;

const buildFor = (props: MonitorProps) =>
  BuildProgram.make({ name: props.name, draft: props.video, format: formatOf(props.tall) });

const FrameState = Schema.Struct({
  front: FrameIndex,
  version: Schema.Number,
  total: Schema.Number,
  time: Schema.Number,
  playing: Schema.Boolean,
  range: Schema.optional(Schema.Struct({ start: Schema.Number, end: Schema.Number })),
  repeat: Schema.optional(Schema.Boolean),
  picked: Schema.NullOr(Picked),
  also: Schema.Array(Schema.String),
  tool: Schema.String,
  refused: Refused,
  nudged: Nudged,
  view: ViewSchema,
  record: Schema.NullOr(Schema.Number),
  snap: Schema.Literals(["off", "on", "safe"]),
  flash: Schema.NullOr(Flash),
});

// How many of the front frame's own reports to remember, so the playhead it reported and the
// owner passed back is not sought again, even when other props changed in between.
const REMEMBERED = 16;

// The samples of a recorded drag as the page sends them: `[t, dx, dy]` each.
const pathOf = (value: ReadonlyArray<unknown>) =>
  value.flatMap((each) =>
    Array.isArray(each) && each.length === 3 && each.every((n) => typeof n === "number")
      ? [{ t: each[0] as number, dx: each[1] as number, dy: each[2] as number }]
      : [],
  );

// The guides or gaps of a snap as the page sends them.
const snapLinesOf = (value: unknown) =>
  Array.isArray(value)
    ? value.flatMap((each) =>
        (each?.axis === "x" || each?.axis === "y") &&
        [each.at, each.from, each.to].every((n) => typeof n === "number")
          ? [{ axis: each.axis as "x" | "y", at: each.at, from: each.from, to: each.to }]
          : [],
      )
    : [];

// The elements that move with the arrows themselves: a panel's edge, a slider, a list of choices.
const TAKES_ARROWS =
  '[role="separator"], [role="slider"], [role="listbox"], [role="menu"], [role="radiogroup"], [role="tablist"], input[type="range"]';

// Drives the two frames: tells them the owner's playhead, playback and pick, and reports what the
// pages say. A key inside the picture is dispatched again as a `keydown` on `document` for the
// editor's shortcuts (the delete keys stay here), and a right-click as a `contextmenu` on the
// menu's anchor at the same point of the window, so the menu opens there.
export const DriveFrames = Mount.makeStream(
  "DriveFrames",
  { args: FrameState },
  (node: HTMLElement, _args, changes) =>
    Stream.callback<MonitorMessage>((queue) =>
      Effect.gen(function* () {
        const frames = () => [...node.querySelectorAll("iframe")];
        let state: typeof FrameState.Type | undefined;
        let reported: Array<number> = [];
        const post = (frame: number, message: FrameMessage) =>
          frames()[frame]?.contentWindow?.postMessage(message, "*");
        const offer = (message: MonitorMessage) => Queue.offerUnsafe(queue, message);
        // A delete key on the picture removes the things selected there, and is never handed on:
        // the editor's keys must not delete a whole scene from the picture.
        const pressed = (data: Record<string, unknown>) => {
          if (isDeleteKey(String(data.key)))
            return /^(item|block):/.test(state?.picked?.edit ?? "")
              ? offer(MonitorMessage.PressedDelete())
              : undefined;
          node.ownerDocument.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: String(data.key),
              code: String(data.code),
              shiftKey: data.shiftKey === true,
              metaKey: data.metaKey === true,
              ctrlKey: data.ctrlKey === true,
              altKey: data.altKey === true,
              bubbles: true,
              cancelable: true,
            }),
          );
        };
        const screenOf = () => ({ width: node.clientWidth, height: node.clientHeight });
        const onMessage = (event: MessageEvent) => {
          const data = event.data;
          if (data?.source !== "sketchcast") return;
          const from = frames().findIndex((frame) => frame.contentWindow === event.source);
          if (from < 0) return;
          // A page that loaded behind the front one is set to the playhead and the pick first, and
          // takes over once it says it is there: it never shows its own first frame.
          if (data.type === "ready" && from !== state?.front) {
            for (const each of preparing(from === 0 ? 0 : 1, state)) post(each.frame, each.message);
            return;
          }
          if (data.type === "synced")
            return offer(MonitorMessage.LoadedPage({ frame: from === 0 ? 0 : 1 }));
          // The focus stays in the frame that was clicked, which may be the one behind by now: its
          // keys count all the same.
          if (data.type === "key") return pressed(data);
          if (from !== state?.front) return;
          if (data.type === "anchor" && [data.x, data.top, data.bottom].every(Number.isFinite)) {
            node.style.setProperty("--anchor-x", String(data.x) + "px");
            node.style.setProperty(
              "--anchor-y",
              String(data.top > 64 ? data.top - 60 : data.bottom + 12) + "px",
            );
          }
          if (data.type === "time") {
            reported = [...reported.slice(1 - REMEMBERED), data.time];
            offer(MonitorMessage.ReportedTime({ time: data.time }));
          }
          // The playhead the page moved on while a drag is recorded is not sought back.
          if (data.type === "recording") {
            reported = [...reported.slice(1 - REMEMBERED), data.time];
            offer(
              MonitorMessage.RecordedPath({
                time: Number(data.time),
                x: Number(data.x),
                y: Number(data.y),
              }),
            );
          }
          if (data.type === "snaps")
            offer(
              MonitorMessage.SnappedOnPicture({
                guides: snapLinesOf(data.guides),
                gaps: snapLinesOf(data.gaps),
              }),
            );
          if (data.type === "playing")
            offer(MonitorMessage.ReportedPlaying({ playing: data.playing }));
          const number = (value: unknown) => (typeof value === "number" ? value : 0);
          if (data.type === "pressed") offer(MonitorMessage.PressedPicture());
          if (data.type === "pan")
            offer(MonitorMessage.PannedPicture({ dx: number(data.dx), dy: number(data.dy) }));
          if (data.type === "wheel")
            offer(
              MonitorMessage.WheeledPicture({
                zoom: data.zoom === true,
                x: number(data.x),
                y: number(data.y),
                dx: number(data.dx),
                dy: number(data.dy),
                width: number(data.width),
                height: number(data.height),
              }),
            );
          if (data.type === "contextmenu") {
            const text = data.text;
            offer(
              MonitorMessage.RightClickedPicture({
                scene: data.scene,
                ...(typeof data.place === "string" ? { place: data.place } : {}),
                ...(typeof text?.edit === "string" && text.box
                  ? {
                      text: {
                        edit: text.edit,
                        ...(typeof text.line === "number" ? { line: text.line } : {}),
                        box: text.box,
                        size: number(text.size),
                      },
                    }
                  : {}),
                screen: screenOf(),
              }),
            );
            const frame = frames()[from]?.getBoundingClientRect();
            node.querySelector("[data-menu-at]")?.dispatchEvent(
              new PointerEvent("contextmenu", {
                bubbles: true,
                cancelable: true,
                button: 2,
                pointerType: "mouse",
                clientX: (frame?.left ?? 0) + number(data.x),
                clientY: (frame?.top ?? 0) + number(data.y),
              }),
            );
          }
          const places = (value: unknown) =>
            Array.isArray(value)
              ? value.filter((each): each is string => typeof each === "string")
              : [];
          if (data.type === "placed" && typeof data.place === "string")
            offer(
              MonitorMessage.PlacedOnPicture({
                ...(data.copy === true ? { copy: true } : {}),
                scene: data.scene,
                place: data.place,
                dx: number(data.dx),
                dy: number(data.dy),
                dw: number(data.dw),
                dh: number(data.dh),
                turn: number(data.turn),
                ...(Array.isArray(data.places) ? { places: places(data.places) } : {}),
                ...(Array.isArray(data.path) && typeof data.from === "number"
                  ? { path: pathOf(data.path), from: data.from }
                  : {}),
              }),
            );
          if (data.type === "marqueed")
            offer(
              MonitorMessage.MarqueedPicture({
                scene: data.scene,
                places: places(data.places),
                shift: data.shift === true,
              }),
            );
          if (data.type === "drew" && typeof data.is === "string")
            offer(
              MonitorMessage.DrewOnPicture({
                scene: data.scene,
                is: data.is,
                x: number(data.x),
                y: number(data.y),
                w: number(data.w),
                h: number(data.h),
                ...(Array.isArray(data.points) ? { points: data.points.map(number) } : {}),
                ...(data.board ? { board: data.board, screen: screenOf() } : {}),
              }),
            );
          if (data.type === "dropped" && typeof data.place === "string")
            offer(
              MonitorMessage.DroppedEntrance({
                scene: data.scene,
                place: data.place,
                how: String(data.how),
              }),
            );
          if (data.type === "droppedPicture" && typeof data.picture === "string")
            offer(
              MonitorMessage.DroppedPicture({
                scene: data.scene,
                x: number(data.x),
                y: number(data.y),
                picture: data.picture,
              }),
            );
          const line = typeof data.line === "number" ? { line: data.line } : {};
          if (data.type === "click")
            offer(
              MonitorMessage.ClickedPicture({
                scene: data.scene,
                ...(typeof data.edit === "string" ? { edit: data.edit } : {}),
                ...line,
                alt: data.alt === true,
                ...(data.shift === true ? { shift: true } : {}),
              }),
            );
          if (data.type === "dblclick" && typeof data.edit === "string" && data.box)
            offer(
              MonitorMessage.DoubleClickedPicture({
                scene: data.scene,
                edit: data.edit,
                ...line,
                box: data.box,
                size: data.size,
                screen: screenOf(),
              }),
            );
        };
        const window = node.ownerDocument.defaultView;
        // The open menu lies over the whole window and takes the wheel, so it is heard here.
        // Escape dismisses the native popover before the document can clear the selection.
        const dismissLook = (event: KeyboardEvent) => {
          if (event.key !== "Escape") return;
          const popup = node.querySelector<HTMLElement>(".quick-look:popover-open");
          if (!popup) return;
          event.stopPropagation();
          event.preventDefault();
          popup.hidePopover();
          node.querySelector<HTMLElement>(".look-trigger")?.focus();
        };
        const onWheel = () => offer(MonitorMessage.ScrolledPage());
        // An element with arrows of its own, such as a panel's edge, keeps them while it has the
        // focus: the picture's keys are heard first, so they are told.
        let fade: number | undefined;
        const reveal = () => {
          if (!node.closest(".cinema")) return;
          node.setAttribute("data-awake", "");
          window?.clearTimeout(fade);
          fade = window?.setTimeout(() => node.removeAttribute("data-awake"), 1600);
        };
        let taken = false;
        const onFocus = () => {
          const now = node.ownerDocument.activeElement?.closest(TAKES_ARROWS) != null;
          if (now !== taken) offer(MonitorMessage.FocusedArrowKeys({ taken: (taken = now) }));
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            node.addEventListener("pointermove", reveal);
            window?.addEventListener("keydown", dismissLook, true);
            window?.addEventListener("message", onMessage);
            window?.addEventListener("wheel", onWheel, { capture: true, passive: true });
            node.ownerDocument.addEventListener("focusin", onFocus);
            node.ownerDocument.addEventListener("focusout", onFocus);
          }),
          () =>
            Effect.sync(() => {
              node.removeEventListener("pointermove", reveal);
              window?.clearTimeout(fade);
              window?.removeEventListener("keydown", dismissLook, true);
              window?.removeEventListener("message", onMessage);
              window?.removeEventListener("wheel", onWheel, { capture: true });
              node.ownerDocument.removeEventListener("focusin", onFocus);
              node.ownerDocument.removeEventListener("focusout", onFocus);
              if (state !== undefined) post(state.front, { type: "pause" });
            }),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            for (const { frame, message } of postsFor(state, next, reported)) post(frame, message);
            state = next;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// The zoom region of a screenshot is dragged on the picture itself. The pointer is captured, so a
// drag that leaves the region still ends.
const TrackRegion = Mount.makeStream("TrackRegion", {}, (node: HTMLElement) =>
  Stream.callback<MonitorMessage>((queue) =>
    Effect.gen(function* () {
      let from: Share | undefined;
      const share = (event: PointerEvent): Share => {
        const box = node.getBoundingClientRect();
        const clamp = (value: number) => Math.min(1, Math.max(0, value));
        return {
          x: clamp((event.clientX - box.left) / box.width),
          y: clamp((event.clientY - box.top) / box.height),
        };
      };
      const onDown = (event: PointerEvent) => {
        // The Done button sits on the region and is pressed, not dragged.
        if (event.button !== 0 || (event.target as Element).closest("button")) return;
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        from = share(event);
      };
      const onMove = (event: PointerEvent) => {
        const focus = from && regionBetween(from, share(event));
        if (focus) Queue.offerUnsafe(queue, MonitorMessage.DraggedRegion({ focus }));
      };
      const onEnd = () => {
        from = undefined;
      };
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          node.addEventListener("pointerdown", onDown);
          node.addEventListener("pointermove", onMove);
          node.addEventListener("pointerup", onEnd);
          node.addEventListener("lostpointercapture", onEnd);
        }),
        () =>
          Effect.sync(() => {
            node.removeEventListener("pointerdown", onDown);
            node.removeEventListener("pointermove", onMove);
            node.removeEventListener("pointerup", onEnd);
            node.removeEventListener("lostpointercapture", onEnd);
          }),
      );
    }),
  ),
);

// The inline field opens with its text selected, ready to be typed over.
const SelectText = Mount.make("SelectText", {}, (node: HTMLTextAreaElement) =>
  Effect.sync(() => {
    node.focus();
    node.select();
  }).pipe(Effect.as(Component.noop)),
);

type Step = { readonly start: number; readonly duration: number };
// The frame where a scene is complete, and the one where a screenshot stands flat and undimmed,
// which is the frame to draw a zoom region on.
const endOf = (scene: Step) => scene.start + scene.duration - 0.05;
const flatOf = (scene: Step) => scene.start + 0.52;

// The block or item the pick names, as `item:<id>` or `block:<id>`, when it is in the selected scene.
const pickedPlace = (props: MonitorProps): string | undefined => {
  const picked = props.picked;
  if (picked?.edit === undefined || picked.scene !== props.selectedScene) return undefined;
  const [kind, id] = picked.edit.split(":");
  return (kind === "item" || kind === "block") && id ? `${kind}:${id}` : undefined;
};

// Everything selected on the picture of the selected scene: the pick first, then the others.
const selectionOf = (props: MonitorProps, also: Also): ReadonlyArray<string> => {
  const scene = sceneAt(props.video, props.selectedScene);
  const primary = pickedPlace(props);
  if (scene === undefined) return [];
  const others = also.scene === props.selectedScene && also.primary === primary ? also.places : [];
  return selectedPlaces(scene, primary, others);
};

// A new selection in `scene`: the first place becomes the editor's pick, the others are kept here.
// The editor hears of it only when its pick changes.
const selecting = (props: MonitorProps, scene: number, places: ReadonlyArray<string>) => {
  const [first, ...rest] = places;
  const same = scene === props.selectedScene && first === pickedPlace(props);
  return {
    also: first === undefined ? NO_ALSO : { scene, primary: first, places: rest },
    pick: same
      ? undefined
      : MonitorEvents.Picked(first === undefined ? { scene } : { scene, edit: first, quiet: true }),
  };
};

// The draft with copies of items added to a canvas, selected, or nothing when none fits. Copied in
// this same scene, a copy comes in when what it copies does.
const pasting = (
  props: MonitorProps,
  items: ReadonlyArray<Readonly<Record<string, unknown>>>,
  sameScene: boolean,
) => {
  const scene = props.selectedScene;
  const target = sceneAt(props.video, scene);
  const pasted = target && pasteItems(target, items, PASTE_OFFSET, sameScene ? target : undefined);
  if (pasted === undefined) return undefined;
  return {
    video: updateSceneAt(props.video, scene, () => pasted.scene),
    ...selecting(
      props,
      scene,
      pasted.ids.map((id) => `item:${id}`),
    ),
  };
};

// The inline field over an item just placed on a board, when it holds words: a text, or the first
// line of code. `board` is where the board is on the screen, in pixels.
const placedField = (
  video: DraftVideo,
  scene: number,
  id: string,
  board: typeof Box.Type,
  screen: typeof Screen.Type,
): Field | undefined => {
  const item = itemsAt(sceneAt(video, scene) ?? { type: "" }, [`item:${id}`])[0];
  const is = item?.["is"];
  if (item === undefined || (is !== "text" && is !== "code")) return undefined;
  const edit = `item:${id}:${is}`;
  const line = is === "code" ? 1 : undefined;
  const found = readField(video, scene, edit, line);
  if (found === undefined) return undefined;
  const share = (key: string) => (typeof item[key] === "number" ? (item[key] as number) : 0);
  const box = {
    left: board.left + share("x") * board.width,
    top: board.top + share("y") * board.height,
    width: share("w") * board.width,
    height: share("h") * board.height,
  };
  return {
    scene,
    edit,
    ...(line === undefined ? {} : { line }),
    value: found.value,
    mono: found.mono,
    ...fieldBox(box, box.height * 0.6, screen, !found.mono),
  };
};

// What a key does to the picture of the selected scene, if it is the picture's key.
const keyMessage = (
  props: MonitorProps,
  model: MonitorModel,
  pressed: PressedKey,
): MonitorMessage | undefined => {
  const scene = sceneAt(props.video, props.selectedScene);
  // The keys of an open menu or popover are its own.
  if (scene === undefined || model.menuOpen || model.aligning || model.coloring) return undefined;
  const found = pictureKey(pressed, {
    canvas: scene.type === "canvas",
    selected: selectionOf(props, model.also).length > 0,
    // A tall picture stacks its blocks, so there a block stays where the layout puts it.
    movable: !(props.tall && scene.type === "blocks") && !model.arrowsTaken,
    canPaste: model.clipboard.length > 0,
    tool: model.tool,
    hand: takesMoves(scene) && !props.playing,
  });
  switch (found?.do) {
    case undefined:
      return undefined;
    case "zoom":
      return MonitorMessage.PressedZoom({ by: found.by });
    case "guides":
      return MonitorMessage.PressedGuides();
    case "order":
      return MonitorMessage.PressedOrder({ order: found.order });
    case "selectAll":
      return MonitorMessage.PressedSelectAll();
    case "tool":
      return MonitorMessage.PressedToolKey({ tool: found.tool });
    case "nudge":
      return MonitorMessage.PressedNudge({ dx: found.dx, dy: found.dy });
    case "escape":
      return MonitorMessage.PressedEscape();
    case "copy":
      return MonitorMessage.PressedCopy();
    case "paste":
      return MonitorMessage.PressedPaste();
    case "duplicate":
      return MonitorMessage.PressedDuplicate();
  }
};

// The ids of the items of a canvas that places of the selected scene name, in their order.
const idsAt = (props: MonitorProps, places: ReadonlyArray<string>): ReadonlyArray<string> => {
  const scene = sceneAt(props.video, props.selectedScene);
  if (scene?.type !== "canvas") return [];
  return places.flatMap((place) => {
    const id = thingAt(scene, place);
    return id === undefined ? [] : [id];
  });
};

// The ids of the selected items of a canvas, the pick first.
const selectedIds = (props: MonitorProps, also: Also) => idsAt(props, selectionOf(props, also));

// The draft with one look on every item named that takes it, as one change: one step of undo.
const styled = (
  props: MonitorProps,
  places: ReadonlyArray<string>,
  key: StyleKey,
  value: unknown,
) => onItems(props, places, (each, ids) => setItemsStyle(each, ids, key, value));

// The draft with a change to items of a canvas, as one change: one step of undo.
const onItems = (
  props: MonitorProps,
  places: ReadonlyArray<string>,
  change: (scene: SceneData, ids: ReadonlyArray<string>) => SceneData,
) => {
  const ids = idsAt(props, places);
  if (ids.length === 0) return undefined;
  const video = updateSceneAt(props.video, props.selectedScene, (each) => change(each, ids));
  return sameScene(props.video, video, props.selectedScene) ? undefined : video;
};

// What the picture's menu lists for: the selection, when the thing right-clicked is part of it,
// or that thing alone, which the right-click selects.
const menuPlaces = (props: MonitorProps, also: Also, at: MenuAt): ReadonlyArray<string> => {
  if (at.place === undefined) return [];
  const now = at.scene === props.selectedScene ? selectionOf(props, also) : [];
  return now.includes(at.place) ? now : [at.place];
};

const menuOf = (props: MonitorProps, model: MonitorModel) => {
  const at = model.menu;
  if (at === null || props.playing) return [];
  const scene = sceneAt(props.video, at.scene);
  if (scene === undefined) return [];
  const text = at.text;
  const editable =
    text !== undefined &&
    readField(props.video, at.scene, typedEdit(props.video, at.scene, text.edit), text.line) !==
      undefined;
  const keying = at.scene === props.selectedScene ? keyingOf(props, model) : undefined;
  return pictureMenu({
    scene,
    places: menuPlaces(props, model.also, at),
    editable,
    canPaste: model.clipboard.length > 0,
    ...(keying === undefined ? {} : { keying }),
  });
};

// The view the frames show: Fit while a screenshot's zoom region is drawn over the picture.
const viewOf = (model: MonitorModel): View => (model.zooming === null ? model.view : FIT);

type MonitorUpdate = Component.Update<MonitorModel, MonitorMessage, MonitorEvents, MonitorProps>;

// Asks for a changed draft, when there is a change.
const changing = ($: MonitorUpdate, video: DraftVideo | undefined) =>
  video === undefined ? $.model : $.emit(MonitorEvents.RequestedChange({ video }));

// The inline field over an element of the picture, opened by a double-click or the menu.
const openField = ($: MonitorUpdate, scene: number, at: FieldAt, screen: typeof Screen.Type) => {
  const edit = typedEdit($.props.video, scene, at.edit);
  const found = readField($.props.video, scene, edit, at.line);
  if (found === undefined) return $.model;
  const field: Field = {
    scene,
    edit,
    ...(at.line === undefined ? {} : { line: at.line }),
    value: found.value,
    mono: found.mono,
    ...fieldBox(at.box, at.size, screen, !found.mono),
  };
  // Typing happens here on the picture, so the inspector must not take the cursor away.
  return $.evolve({ field }).emit(
    MonitorEvents.Picked({
      scene,
      edit,
      ...(at.line === undefined ? {} : { line: at.line }),
      quiet: true,
    }),
  );
};

// The places a key acts on: what is selected on the picture.
const selected = ($: MonitorUpdate) => selectionOf($.props, $.model.also);
// The places the menu acts on: the ones it was opened for.
const menued = ($: MonitorUpdate) =>
  $.model.menu === null ? [] : menuPlaces($.props, $.model.also, $.model.menu);

const copy = ($: MonitorUpdate, places: ReadonlyArray<string>) => {
  const target = sceneAt($.props.video, $.props.selectedScene);
  const items = target ? itemsAt(target, places) : [];
  return items.length ? $.evolve({ clipboard: items, copiedFrom: $.props.selectedScene }) : $.model;
};

// A paste lands a little away from the last one, so pasting again makes a visible row.
const paste = ($: MonitorUpdate) => {
  const pasted = pasting($.props, $.model.clipboard, $.model.copiedFrom === $.props.selectedScene);
  if (pasted === undefined) return $.model;
  const target = sceneAt(pasted.video, $.props.selectedScene);
  const step = $.evolve({
    also: pasted.also,
    clipboard: target ? itemsAt(target, [pasted.also.primary, ...pasted.also.places]) : [],
    copiedFrom: $.props.selectedScene,
  }).emit(MonitorEvents.RequestedChange({ video: pasted.video }));
  return pasted.pick ? step.emit(pasted.pick) : step;
};

const duplicate = ($: MonitorUpdate, places: ReadonlyArray<string>) => {
  const target = sceneAt($.props.video, $.props.selectedScene);
  const pasted = target && pasting($.props, itemsAt(target, places), true);
  if (pasted === undefined) return $.model;
  const step = $.evolve({ also: pasted.also }).emit(
    MonitorEvents.RequestedChange({ video: pasted.video }),
  );
  return pasted.pick ? step.emit(pasted.pick) : step;
};

const remove = ($: MonitorUpdate, places: ReadonlyArray<string>) => {
  const scene = $.props.selectedScene;
  const target = sceneAt($.props.video, scene);
  const ids = places.flatMap((place) => {
    const id = target && thingAt(target, place);
    return id === undefined ? [] : [id];
  });
  if (target === undefined || ids.length === 0) return $.model;
  const video = updateSceneAt($.props.video, scene, (each) => removeThings(each, ids));
  return video === $.props.video
    ? $.model
    : $.evolve({ also: NO_ALSO })
        .emit(MonitorEvents.RequestedChange({ video }))
        .emit(MonitorEvents.Picked({ scene }));
};

const selectAll = ($: MonitorUpdate) => {
  const scene = $.props.selectedScene;
  const target = sceneAt($.props.video, scene);
  if (target?.type !== "canvas") return $.model;
  const chosen = selecting(
    $.props,
    scene,
    thingsOf(target).map((item) => `item:${item.id}`),
  );
  const step = $.evolve({ also: chosen.also, field: null });
  return chosen.pick ? step.emit(chosen.pick) : step;
};

/**
 * A way in or out for everything selected that can take it, as one change. A way out that every
 * one of them already has is taken away again, as a chip of the transitions panel does; otherwise
 * the ones that have it keep it.
 */
const entering = ($: MonitorUpdate, places: ReadonlyArray<string>, how: string, out: boolean) => {
  const scene = $.props.selectedScene;
  const target = sceneAt($.props.video, scene);
  if (target === undefined || places.length === 0) return $.model;
  const { step } = stepAt($.model.shown, $.props.video, scene, $.props.time);
  const has = (place: string) => exitOf(target, thingAt(target, place) ?? "") === how;
  const all = places.every(has);
  const video = updateSceneAt($.props.video, scene, (each) =>
    places.reduce(
      (done, place) =>
        !out
          ? applyEntrance(done, place, how, step)
          : all || !has(place)
            ? applyExit(done, place, how, step)
            : done,
      each,
    ),
  );
  return changing($, sameScene($.props.video, video, scene) ? undefined : video);
};

// Where a colour picked now is recorded, while moves are: the sentence under the playhead.
const keyingOf = (props: MonitorProps, model: MonitorModel): Keying | undefined =>
  model.keying ? stepAt(model.shown, props.video, props.selectedScene, props.time) : undefined;

// A colour for every item of `places` that takes one, from the style strip or the menu alike.
const colored = ($: MonitorUpdate, value: string, places: ReadonlyArray<string>) => {
  const keying = keyingOf($.props, $.model);
  return changing(
    $,
    onItems($.props, places, (each, ids) => colorItems(each, ids, value, keying)),
  );
};

// The menu and the buttons that line up the selection close.
const closeOverPicture = ($: MonitorUpdate) =>
  $.model.menuOpen || $.model.aligning || $.model.coloring
    ? $.evolve({ menuOpen: false, aligning: false, coloring: false })
    : $.model;

// Another view of the picture. What was open over it is closed: it stood where the old one put it.
const viewing = ($: MonitorUpdate, view: View) =>
  sameView(view, $.model.view)
    ? $.model.menuOpen
      ? $.evolve({ menuOpen: false })
      : $.model
    : $.evolve({ view, field: null, menuOpen: false });

// G, or the button under the picture: the next guides, remembered on this machine.
const stepGuides = ($: MonitorUpdate) => {
  const guides = nextGuides($.model.guides);
  return $.evolve({ guides }).run(writePreference(Preference.guides, guides));
};

// One pixel of the 1920 x 1080 picture, as a share of it.
const PIXEL = { x: 1 / 1920, y: 1 / 1080 };

const MonitorDef = Html.component({
  name: "Monitor",
  props: MonitorProps,
  model: MonitorModel,
  message: MonitorMessage,
  events: MonitorEvents,
  // A build or a pause in flight does not survive a restore, and the pages come from a build.
  restore: false,
});

const back = (front: 0 | 1): 0 | 1 => (front === 0 ? 1 : 0);

const WEIGHTS = [
  ["thin", "Thin line"],
  ["usual", "The usual line"],
  ["bold", "Bold line"],
] as const;

// The buttons that line up the selection, each drawn as a small picture of what it does: a line
// and the boxes it lines up along, or three boxes spread out.
const ALIGNS: ReadonlyArray<readonly [Align, string, string]> = [
  ["left", "Align left", "M2 2v12M4 4h9v3H4zM4 9h5v3H4z"],
  ["center", "Align centres", "M8 2v12M3 4h10v3H3zM5 9h6v3H5z"],
  ["right", "Align right", "M14 2v12M3 4h9v3H3zM7 9h5v3H7z"],
  ["top", "Align tops", "M2 2h12M4 4h3v9H4zM9 4h3v5H9z"],
  ["middle", "Align middles", "M2 8h12M4 3h3v10H4zM9 5h3v6H9z"],
  ["bottom", "Align bottoms", "M2 14h12M4 3h3v9H4zM9 7h3v5H9z"],
];
const SPREADS: ReadonlyArray<readonly ["x" | "y", string, string]> = [
  ["x", "Spread out across", "M2 5h3v6H2zM6.5 5h3v6h-3zM11 5h3v6h-3z"],
  ["y", "Spread out down", "M5 2h6v3H5zM5 6.5h6v3H5zM5 11h6v3H5z"],
];

const icon = MonitorDef.fragment((h, d: string) =>
  h.svg
    .class("icon")
    .attrs({ viewBox: "0 0 16 16", "aria-hidden": "true" })
    .children(h.path.attr("d", d)),
);

// A colour past the palette: a swatch that shows it, or a rainbow while there is none, and opens
// the browser's colour picker and a field for hex digits.
const ownColor = MonitorDef.fragment((h, at: { value: unknown; open: boolean }) => {
  const own = isHexColor(at.value) ? at.value.toLowerCase() : undefined;
  return Popover(h, {
    key: "own-color",
    props: { open: at.open, side: "bottom", align: "start", sideOffset: 6, collisionPadding: 8 },
    onEmit: {
      RequestedOpen: () => MonitorMessage.RequestedOpenOwnColor(),
      RequestedClose: () => MonitorMessage.RequestedCloseOwnColor(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.span.class("align-at").children(
        popover.trigger({
          element: h.button
            .attr("type", "button")
            .class("swatch", "own", own !== undefined && "on")
            .attr("aria-label", own ? `Colour of its own ${own}` : "A colour of its own")
            .attr("aria-pressed", String(own !== undefined))
            .attr("title", own ?? "A colour of its own")
            .style(own ? { background: own } : {}),
        }),
        popover.portal(h.dialog.class("align-portal"))?.children(
          popover.positioner(h.div.class("align-positioner")).children(
            popover
              .popup(
                h.div.class("align-panel", "own-panel").attr("aria-label", "A colour of its own"),
              )
              .children(
                h.div.class("align-row").children(
                  UI.Input(h)
                    .class("own-pick")
                    .attr("type", "color")
                    .attr("aria-label", "Pick a colour")
                    .value(own ?? CANVAS_COLORS.ink)
                    .on("change", ({ value }) => MonitorMessage.ChangedOwnColor({ value })),
                  // Typed freely: only its first value is given, and a new colour makes a new field.
                  UI.Input(h)
                    .key(`hex-${own ?? ""}`)
                    .class("own-hex")
                    .attr("aria-label", "Hex colour")
                    .attr("placeholder", "#rrggbb")
                    .attr("spellcheck", "false")
                    .attr("value", own ?? "")
                    .on("change", ({ value }) => MonitorMessage.ChangedOwnColor({ value })),
                ),
                h.span.class("align-note").children("Keep to the palette where you can."),
              ),
          ),
        ),
      ),
  });
});

// The look of the selected items, at hand above the picture: the palette, a fill, the weight of
// the line, dashes and opacity. Each control is there only when a selected item takes it. Lining
// up the selection is behind one button, so the row stays short.
const quickLook = MonitorDef.fragment((h, strip: StyleStrip) => {
  const choose = (
    key: "font" | "align" | "textSize" | "mask",
    label: string,
    options: ReadonlyArray<readonly [string, string]>,
  ) =>
    strip[key].takes &&
    h.label.children(
      label,
      UI.Select(h)
        .attr("aria-label", label)
        .value(String(strip[key].value ?? ""))
        .on("change", ({ value }) => MonitorMessage.ClickedStyle({ key, value }))
        .children(
          options.map(([value, text]) => h.option.key(value).attr("value", value).children(text)),
        ),
    );
  const bold = strip.weight.value === "bold";
  const pictures = h.props.pictures ?? [];
  return h.div
    .attr("popover", "auto")
    .attr("id", "quick-look")
    .class("quick-look")
    .children(
      choose("font", "Font", [
        ["", "Hand"],
        ["sans", "Sans"],
        ["mono", "Mono"],
        ["serif", "Serif"],
      ]),
      choose("textSize", "Size", [
        ["", "Fit"],
        ["small", "Small"],
        ["large", "Large"],
      ]),
      choose("align", "Align", [
        ["", "Default"],
        ["left", "Left"],
        ["center", "Center"],
        ["right", "Right"],
      ]),
      strip.weight.takes &&
        h.button
          .attr("aria-pressed", String(bold))
          .on("click", MonitorMessage.ClickedStyle({ key: "weight", value: bold ? "" : "bold" }))
          .children("Bold"),
      choose("mask", "Crop", [
        ["", "Fit whole image"],
        ["round", "Rounded"],
        ["circle", "Circle"],
      ]),
      strip.mask.takes &&
        pictures.length > 0 &&
        h.label.children(
          "Replace",
          UI.Select(h)
            .attr("aria-label", "Replace image")
            .value("")
            .on("change", ({ value }) => MonitorMessage.ChangedPicture({ path: value }))
            .children(
              h.option.attr("value", "").children("Choose image…"),
              pictures.map((path) => h.option.key(path).attr("value", path).children(path)),
            ),
        ),
    );
});

const styleStrip = MonitorDef.fragment(
  (h, at: { strip: StyleStrip; aligning: boolean; coloring: boolean; count: number }) => {
    const strip = at.strip;
    const toggle = (key: "dash", label: string) => {
      const on = strip[key].value === true;
      return h.button
        .attr("type", "button")
        .class("tool", "small", on && "on")
        .attr("aria-label", label)
        .attr("aria-pressed", String(on))
        .attr("title", label)
        .on("click", MonitorMessage.ClickedStyle({ key, value: on ? "" : "on" }))
        .children(h.span.class("weight", "dashed"));
    };
    const fillNow = strip.fill.value;
    const fillLabel = fillNow === "solid" ? "Solid" : fillNow === true ? "Hatched" : "Filled";
    const fillButton = h.button
      .attr("type", "button")
      .class("tool", "small", (fillNow === true || fillNow === "solid") && "on")
      .attr("aria-label", fillLabel)
      .attr("aria-pressed", String(fillNow === true || fillNow === "solid"))
      .attr("title", fillLabel)
      .on("click", MonitorMessage.ClickedStyle({ key: "fill", value: "cycle" }))
      .children(fillNow === "solid" ? "■" : "▨");
    return h.div
      .class("look")
      .attr("role", "group")
      .attr("aria-label", "Look of the selection")
      .children(
        strip.color.takes &&
          h.span.class("swatches").children(
            COLORS.map((color) => {
              const on = (strip.color.value ?? "ink") === color;
              return h.button
                .key(color)
                .attr("type", "button")
                .class("swatch", on && "on")
                .attr("aria-label", `Colour ${color}`)
                .attr("aria-pressed", String(on))
                .attr("title", color)
                .style({ background: CANVAS_COLORS[color] })
                .on("click", MonitorMessage.ClickedStyle({ key: "color", value: color }));
            }),
            ownColor(h, { value: strip.color.value, open: at.coloring }),
          ),
        // On a narrow monitor the fill, the line and the opacity fold behind this button into a
        // native popover (`Monitor.css` decides with a container query); on a wide one they stand
        // in the row and the button is hidden.
        h.button
          .attr("type", "button")
          .class("tool", "small", "more-open")
          .attr("popovertarget", "look-more")
          .attr("aria-label", "More of the look")
          .attr("title", "Fill, line and opacity")
          .children(icon(h, "M2 3h12v1H2zM2 7h12v2H2zM2 11.5h12v3H2z")),
        h.div
          .class("more")
          .attr("id", "look-more")
          .attr("popover", "auto")
          .children(
            strip.fill.takes && fillButton,
            strip.stroke.takes &&
              h.span.class("weights").children(
                WEIGHTS.map(([weight, label]) => {
                  const on = (strip.stroke.value ?? "usual") === weight;
                  return h.button
                    .key(weight)
                    .attr("type", "button")
                    .class("tool", "small", on && "on")
                    .attr("aria-label", label)
                    .attr("aria-pressed", String(on))
                    .attr("title", label)
                    .on("click", MonitorMessage.ClickedStyle({ key: "stroke", value: weight }))
                    .children(h.span.class("weight", weight));
                }),
              ),
            strip.dash.takes && toggle("dash", "Dashed"),
            UI.Input(h)
              .class("fade")
              .attrs({ type: "range", min: "0.1", max: "1", step: "0.05" })
              .attr("aria-label", "Opacity")
              .attr("title", `Opacity ${Number(strip.opacity.value ?? 1)}`)
              .value(String(strip.opacity.value ?? 1))
              .on("change", ({ value }) => MonitorMessage.ChangedOpacity({ value })),
          ),
        Popover(h, {
          key: "align",
          props: {
            open: at.aligning,
            side: "bottom",
            align: "end",
            sideOffset: 6,
            collisionPadding: 8,
          },
          onEmit: {
            RequestedOpen: () => MonitorMessage.RequestedOpenAlign(),
            RequestedClose: () => MonitorMessage.RequestedCloseAlign(),
            Settled: () => undefined,
          },
          view: (popover) =>
            h.span.class("align-at").children(
              popover
                .trigger({
                  element: h.button
                    .attr("type", "button")
                    .class("tool", "small", at.aligning && "on")
                    .attr("aria-label", "Line up the selection")
                    .attr("title", "Line up the selection"),
                })
                .children(icon(h, ALIGNS[1]![2])),
              popover.portal(h.dialog.class("align-portal"))?.children(
                popover.positioner(h.div.class("align-positioner")).children(
                  popover
                    .popup(h.div.class("align-panel").attr("aria-label", "Line up the selection"))
                    .children(
                      h.div.class("align-row").children(
                        ALIGNS.map(([align, label, d]) =>
                          h.button
                            .key(align)
                            .attr("type", "button")
                            .class("tool", "small")
                            .attr("aria-label", label)
                            .attr("title", at.count === 1 ? `${label}, on the picture` : label)
                            .on("click", MonitorMessage.ClickedAlign({ align }))
                            .children(icon(h, d)),
                        ),
                      ),
                      h.div.class("align-row").children(
                        SPREADS.map(([axis, label, d]) =>
                          h.button
                            .key(axis)
                            .attr("type", "button")
                            .class("tool", "small")
                            .attr("aria-label", label)
                            .attr("title", `${label}, three or more`)
                            .disabled(at.count < 3)
                            .on("click", MonitorMessage.ClickedDistribute({ axis }))
                            .children(icon(h, d)),
                        ),
                        h.span
                          .class("align-note")
                          .children(
                            at.count === 1
                              ? "One item lines up with the picture"
                              : `${at.count} items`,
                          ),
                      ),
                    ),
                ),
              ),
            ),
        }),
      );
  },
);

export const MonitorNoDeps = MonitorDef.make({
  init: ($) =>
    $.set({
      shown: null,
      front: 0,
      version: 0,
      pages: ["", ""],
      next: null,
      failed: "",
      asked: draftKey($.props),
      shape: shapeKey($.props),
      field: null,
      zooming: null,
      tip: null,
      tool: "select",
      keying: false,
      refused: { count: 0, places: [] },
      also: NO_ALSO,
      clipboard: [],
      copiedFrom: -1,
      nudged: { count: 0, scene: -1, places: [], dx: 0, dy: 0 },
      nudging: null,
      arrowsTaken: false,
      menu: null,
      menuOpen: false,
      view: FIT,
      aligning: false,
      coloring: false,
      guides: $.props.initialGuides ?? "off",
      trail: null,
      snap: $.props.initialSnap ?? true,
      snaps: null,
      building: true,
      flash: null,
      flashWaiting: null,
    }).run(buildFor($.props)),
  update: {
    ChangedDraft: ($, { key, shape }) => {
      if (key === $.model.asked) return $.model;
      // A new video or a new shape is drawn at once; an edit waits for a pause in the typing.
      if (shape !== $.model.shape)
        return $.evolve({ asked: key, shape, building: true })
          .run(Command.interrupt(WaitBeforeBuild))
          .run(buildFor($.props));
      return $.evolve({ asked: key, building: true }).run(WaitBeforeBuild.make());
    },
    CompletedWaitBeforeBuild: ($) => $.run(buildFor($.props)),
    SucceededBuildProgram: ($, { program }) => {
      const pages: [string, string] = [...$.model.pages];
      const behind = back($.model.front);
      pages[behind] = backPage(pages[behind], program.html, $.model.next !== null);
      return $.evolve({ next: program, failed: "", pages });
    },
    // Half-typed input often cannot be drawn.
    // The agent's change is outlined on the picture there is.
    FailedBuildProgram: ($, { message }) =>
      $.evolve({
        failed: message,
        building: false,
        flash: (flash) => $.model.flashWaiting ?? flash,
        flashWaiting: null,
      }),
    // The new version takes the place of the old one; the frames follow from the new version.
    LoadedPage: ($, { frame }) => {
      const next = $.model.next;
      if (frame === $.model.front || next === null) return $.model;
      return $.evolve({
        shown: next,
        next: null,
        front: frame,
        version: (n) => n + 1,
        building: false,
        flash: (flash) => $.model.flashWaiting ?? flash,
        flashWaiting: null,
      }).emit(MonitorEvents.Built({ program: next }));
    },
    ReportedTime: ($, { time }) =>
      $.props.playing ? $.emit(MonitorEvents.Advanced({ time })) : $.model,
    ReportedPlaying: ($, { playing }) =>
      !playing && $.props.playing ? $.emit(MonitorEvents.ReachedEnd()) : $.model,
    ClickedPicture: ($, { scene, edit, line, alt, shift }) => {
      // Shift on a thing adds it to the selection or takes it out; on nothing it keeps the selection.
      const target = sceneAt($.props.video, scene);
      if (shift && target !== undefined && takesMoves(target)) {
        const id = thingAt(target, edit);
        if (id === undefined) return $.model;
        const place = `${target.type === "canvas" ? "item" : "block"}:${id}`;
        const before = scene === $.props.selectedScene ? selectionOf($.props, $.model.also) : [];
        const chosen = selecting($.props, scene, toggled(before, place));
        const step = $.evolve({ also: chosen.also, field: null });
        return chosen.pick ? step.emit(chosen.pick) : step;
      }
      const zooming = edit === "focus" ? scene : null;
      const shot = $.model.shown?.scenes[zooming ?? $.model.zooming ?? -1];
      const step = $.evolve({ field: null, zooming, also: NO_ALSO }).emit(
        MonitorEvents.Picked({
          scene,
          ...(edit === undefined ? {} : { edit }),
          ...(line === undefined ? {} : { line }),
          alt,
          // Worked on where it is: the keys stay here, and its field only comes into view.
          quiet: true,
        }),
      );
      // Zooming stands the picture on the flat screenshot; leaving it shows the scene complete.
      if (shot === undefined || zooming === $.model.zooming) return step;
      return step.emit(
        MonitorEvents.RequestedSeek({ time: zooming === null ? endOf(shot) : flatOf(shot) }),
      );
    },
    MarqueedPicture: ($, { scene, places, shift }) => {
      const target = sceneAt($.props.video, scene);
      if (target === undefined) return $.model;
      const touched = places.filter((place) => thingAt(target, place) !== undefined);
      const before =
        shift && scene === $.props.selectedScene ? selectionOf($.props, $.model.also) : [];
      const chosen = selecting($.props, scene, [
        ...before,
        ...touched.filter((place) => !before.includes(place)),
      ]);
      const step = $.evolve({ also: chosen.also, field: null });
      return chosen.pick ? step.emit(chosen.pick) : step;
    },
    DoubleClickedPicture: ($, { scene, edit, line, box, size, screen }) =>
      openField($, scene, { edit, ...(line === undefined ? {} : { line }), box, size }, screen),
    UpdatedField: ($, { value }) => {
      const field = $.model.field;
      if (field === null) return $.model;
      return $.evolve({ field: { ...field, value } }).emit(
        MonitorEvents.RequestedChange({
          video: writeField($.props.video, field.scene, field.edit, field.line, value),
        }),
      );
    },
    PressedFieldKey: ($) => $.evolve({ field: null }),
    BlurredField: ($) => $.evolve({ field: null }),
    DraggedRegion: ($, { focus }) => {
      const scene = $.model.zooming;
      if (scene === null) return $.model;
      return $.emit(
        MonitorEvents.RequestedChange({
          video: updateSceneAt($.props.video, scene, (target) => ({ ...target, focus })),
        }),
      );
    },
    PlacedOnPicture: ($, { scene, _tag: _, places: together, path, from, copy, ...drag }) => {
      const at = from ?? $.props.time;
      const { step, into } = stepAt($.model.shown, $.props.video, scene, at);
      const places = together ?? [drag.place];
      if (copy) {
        const target = sceneAt($.props.video, scene);
        const items = target ? itemsAt(target, places) : [];
        const pasted = target && pasteItems(target, items, 0, target);
        const restored = $.evolve({ refused: ({ count }) => ({ count: count + 1, places }) });
        if (!pasted || pasted.ids.length !== places.length) return restored;
        const copies = pasted.ids.map((id) => `item:${id}`);
        const moved = applyDrags(pasted.scene, copies, drag, step, false, into);
        const video = updateSceneAt($.props.video, scene, () => moved);
        const { also, pick } = selecting($.props, scene, copies);
        const changed = restored.evolve({ also }).emit(MonitorEvents.RequestedChange({ video }));
        return pick ? changed.emit(pick) : changed;
      }
      // Several things moved together are one change, so one step of undo.
      const video = updateSceneAt($.props.video, scene, (target) =>
        drag.place === "camera"
          ? applyCameraDrag(target, $.props.video.camera, drag)
          : $.model.keying && path !== undefined
            ? applyRoute(target, places, drag, path, step, into)
            : applyDrags(target, places, drag, step, $.model.keying, into),
      );
      // The trail of a recorded drag fades once it is let go.
      const faded = $.model.trail === null ? null : { ...$.model.trail, live: false };
      // A drag too small to change the script, or one that cannot be taken up, is undone on the picture.
      if (sameScene($.props.video, video, scene))
        return $.evolve({ refused: ({ count }) => ({ count: count + 1, places }), trail: faded });
      return $.evolve({ trail: faded }).emit(MonitorEvents.RequestedChange({ video }));
    },
    // The first sample of a drag starts a new trail; the playhead follows the picture.
    RecordedPath: ($, { time, x, y }) =>
      $.evolve({
        trail: (trail) =>
          trail?.live === true
            ? { points: [...trail.points, [x, y] as const], live: true }
            : { points: [[x, y] as const], live: true },
      }).emit(MonitorEvents.Advanced({ time })),
    // A new item is there from the start, is selected at once, and the pointer selects again.
    DrewOnPicture: ($, { scene, _tag: _, board, screen, ...drawn }) => {
      const target = sceneAt($.props.video, scene);
      const { step, into } = stepAt($.model.shown, $.props.video, scene, $.props.time);
      // Drawn while moves are recorded, the item comes in where the playhead stands.
      const added =
        target && addItem(target, drawn, $.model.keying ? step : 0, $.model.keying ? into : 0);
      if (added === undefined) return $.evolve({ tool: "select" });
      const video = updateSceneAt($.props.video, scene, () => added.scene);
      // A text or code placed opens for typing at once, its first words selected to be typed over.
      const typing =
        board && screen ? placedField(video, scene, added.id, board, screen) : undefined;
      return $.evolve({ tool: "select", field: typing ?? null })
        .emit(MonitorEvents.RequestedChange({ video }))
        .emit(
          MonitorEvents.Picked({
            scene,
            edit: typing ? typing.edit : `item:${added.id}`,
            ...(typing?.line === undefined ? {} : { line: typing.line }),
            quiet: true,
          }),
        );
    },
    DroppedEntrance: ($, { scene, place, how }) => {
      const { step } = stepAt($.model.shown, $.props.video, scene, $.props.time);
      // A way out says so in front of its name.
      const video = updateSceneAt($.props.video, scene, (target) =>
        how.startsWith("out:")
          ? applyExit(target, place, how.slice(4), step)
          : applyEntrance(target, place, how, step),
      );
      return video === $.props.video
        ? $.model
        : $.emit(MonitorEvents.RequestedChange({ video })).emit(
            MonitorEvents.Picked({ scene, edit: place, quiet: true }),
          );
    },
    // A picture lands where it was let go and is selected, like an item that was drawn.
    DroppedPicture: ($, { scene, x, y, picture }) => {
      const carried = pictureOf(picture);
      const target = sceneAt($.props.video, scene);
      const placed =
        carried && target && placePicture(target, carried.path, carried.ratio, { x, y });
      if (placed === undefined) return $.model;
      return $.emit(
        MonitorEvents.RequestedChange({
          video: updateSceneAt($.props.video, scene, () => placed.scene),
        }),
      ).emit(MonitorEvents.Picked({ scene, edit: `item:${placed.id}`, quiet: true }));
    },
    // The image tool draws nothing: it opens the media panel, whose pictures go on the board.
    ClickedTool: ($, { tool }) =>
      tool === IMAGE_TOOL
        ? $.evolve({ tool: "select", field: null }).emit(MonitorEvents.RequestedMediaTab())
        : $.evolve({ tool, field: null }),
    ClickedStyle: ($, { key, value }) => {
      if (key === "color") return colored($, value, selected($));
      const places = selected($);
      if (key === "fill" && value === "cycle") {
        const scene = sceneAt($.props.video, $.props.selectedScene);
        const ids = new Set(idsAt($.props, places));
        const lead =
          scene && itemsOf(scene).find((item) => ids.has(item.id) && styleApplies(item, "fill"));
        return changing(
          $,
          styled($.props, places, "fill", nextFill(lead?.["fill"], String(lead?.["is"]) === "pen")),
        );
      }
      return changing($, styled($.props, places, key, key === "dash" ? value === "on" : value));
    },
    ChangedPicture: ($, { path }) =>
      !$.props.pictures?.includes(path)
        ? $.model
        : changing(
            $,
            onItems($.props, selected($), (scene, ids) =>
              itemsOf(scene).reduce(
                (next, item) =>
                  ids.includes(item.id) && item["is"] === "image"
                    ? setItemField(next, item.id, "image", path)
                    : next,
                scene,
              ),
            ),
          ),
    ChangedOpacity: ($, { value }) => changing($, styled($.props, selected($), "opacity", value)),
    RequestedOpenOwnColor: ($) => $.evolve({ coloring: true }),
    RequestedCloseOwnColor: ($) => $.evolve({ coloring: false }),
    ChangedOwnColor: ($, { value }) => {
      const hex = hexOf(value);
      return hex === undefined ? $.model : colored($, hex, selected($));
    },
    ClickedKeying: ($) => $.evolve({ keying: (keying) => !keying }),
    PressedDelete: ($) => remove($, selected($)),
    PressedToolKey: ($, { tool }) =>
      tool === IMAGE_TOOL
        ? $.evolve({ tool: "select", field: null }).emit(MonitorEvents.RequestedMediaTab())
        : $.evolve({ tool, field: null }),
    // Each push changes the draft at once and shows on the picture at once. The draft is saved,
    // and the picture built, once the keys rest, so a run of pushes is one step of undo.
    PressedNudge: ($, { dx, dy }) => {
      const scene = $.props.selectedScene;
      const places = selectionOf($.props, $.model.also);
      if (places.length === 0) return $.model;
      const current = sceneAt($.props.video, scene);
      if (current === undefined) return $.model;
      const time = $.props.time;
      const from = nudgeFrom($.model.nudging, { scene, places, time, current }, dx, dy);
      const drag = {
        place: places[0]!,
        dx: from.dx * PIXEL.x,
        dy: from.dy * PIXEL.y,
        dw: 0,
        dh: 0,
        turn: 0,
      };
      const { step, into } = stepAt($.model.shown, $.props.video, scene, time);
      const next = applyDrags(from.base, places, drag, step, $.model.keying, into);
      const video = updateSceneAt($.props.video, scene, () => next);
      if (sameScene($.props.video, video, scene)) return $.model;
      // The frame shows this one push, not the run.
      const push = { dx: dx * PIXEL.x, dy: dy * PIXEL.y };
      return $.evolve({
        nudged: ({ count }) => ({ count: count + 1, scene, places, ...push }),
        nudging: { scene, places, time, base: from.base, last: next, dx: from.dx, dy: from.dy },
      }).emit(MonitorEvents.RequestedChange({ video }));
    },
    FocusedArrowKeys: ($, { taken }) => $.evolve({ arrowsTaken: taken }),
    PressedEscape: ($) => {
      const step = $.evolve({ tool: "select", field: null, also: NO_ALSO });
      return pickedPlace($.props) === undefined
        ? step
        : step.emit(MonitorEvents.Picked({ scene: $.props.selectedScene }));
    },
    PressedCopy: ($) => copy($, selected($)),
    PressedPaste: paste,
    ClickedAnimate: ($) => $.emit(MonitorEvents.RequestedTransitions()),
    ClickedAsk: ($) => $.emit(MonitorEvents.RequestedChat()),
    PressedDuplicate: ($) => duplicate($, selected($)),
    PressedSelectAll: selectAll,
    PressedOrder: ($, { order }) =>
      changing(
        $,
        onItems($.props, selected($), (scene, ids) => reorderItems(scene, ids, order)),
      ),
    // A right-click selects the thing under it, unless it is part of the selection already. On an
    // empty spot the selection stays.
    RightClickedPicture: ($, { scene, place, text, screen }) => {
      const target = sceneAt($.props.video, scene);
      if (target === undefined || $.props.playing) return $.model;
      const thing = thingAt(target, place) === undefined ? undefined : place;
      const menu: MenuAt = {
        scene,
        ...(thing === undefined ? {} : { place: thing }),
        ...(thing === undefined || text === undefined ? {} : { text }),
        screen,
      };
      const step = $.evolve({ menu, field: null, aligning: false, coloring: false });
      const before = scene === $.props.selectedScene ? selectionOf($.props, $.model.also) : [];
      if (thing === undefined || before.includes(thing))
        return scene === $.props.selectedScene ? step : step.emit(MonitorEvents.Picked({ scene }));
      const chosen = selecting($.props, scene, [thing]);
      const picked = step.evolve({ also: chosen.also });
      return chosen.pick ? picked.emit(chosen.pick) : picked;
    },
    RequestedOpenMenu: ($) => $.evolve({ menuOpen: true }),
    RequestedCloseMenu: ($) => ($.model.menuOpen ? $.evolve({ menuOpen: false }) : $.model),
    ChoseMenuItem: ($, { does }) => {
      if (does._tag !== "Picture") return $.model;
      const how = does.how ?? "";
      switch (does.act) {
        case "edit": {
          const at = $.model.menu;
          return at?.text === undefined ? $.model : openField($, at.scene, at.text, at.screen);
        }
        case "enter":
          return entering($, menued($), how, false);
        case "exit":
          return entering($, menued($), how, true);
        case "color":
          return colored($, how, menued($));
        case "forward":
        case "backward":
        case "front":
        case "back": {
          const order = does.act;
          return changing(
            $,
            onItems($.props, menued($), (scene, ids) => reorderItems(scene, ids, order)),
          );
        }
        case "duplicate":
          return duplicate($, menued($));
        case "copy":
          return copy($, menued($));
        case "delete":
          return remove($, menued($));
        case "paste":
          return paste($);
        case "selectAll":
          return selectAll($);
      }
    },
    PressedPicture: closeOverPicture,
    ScrolledPage: closeOverPicture,
    WheeledPicture: ($, { _tag: _, ...wheel }) => viewing($, wheeled($.model.view, wheel)),
    PannedPicture: ($, { dx, dy }) => viewing($, pannedBy($.model.view, dx, dy)),
    ClickedZoom: ($, { by }) =>
      viewing($, by === 0 ? FIT : clampView(steppedZoom($.model.view, by))),
    PressedZoom: ($, { by }) =>
      viewing($, by === 0 ? FIT : clampView(steppedZoom($.model.view, by))),
    PressedGuides: stepGuides,
    ClickedGuides: stepGuides,
    // The button under the picture switches snapping, remembered on this machine.
    ClickedSnap: ($) => {
      const snap = !$.model.snap;
      return $.evolve({ snap }).run(writePreference(Preference.snap, snap));
    },
    SnappedOnPicture: ($, { guides, gaps }) =>
      $.evolve({ snaps: guides.length + gaps.length === 0 ? null : { guides, gaps } }),
    RequestedOpenAlign: ($) => $.evolve({ aligning: true }),
    RequestedCloseAlign: ($) => $.evolve({ aligning: false }),
    ClickedAlign: ($, { align }) =>
      changing(
        $,
        onItems($.props, selected($), (scene, ids) => alignItems(scene, ids, align)),
      ),
    ClickedDistribute: ($, { axis }) =>
      changing(
        $,
        onItems($.props, selected($), (scene, ids) => distributeItems(scene, ids, axis)),
      ),
    // What was selected in the scene before is let go, and the picture fits in again.
    // A change still on its way to the picture is outlined once the page that shows it takes over.
    ReceivedFlash: ($) => {
      const flash = $.props.flash;
      if (flash === undefined) return $.model;
      const waits =
        $.model.building || $.model.next !== null || draftKey($.props) !== $.model.asked;
      return waits ? $.evolve({ flashWaiting: flash }) : $.evolve({ flash, flashWaiting: null });
    },
    ChangedScene: ($, { scene }) => {
      const keeps = $.model.also.scene === scene || $.model.also === NO_ALSO;
      if (keeps && sameView($.model.view, FIT)) return $.model;
      return $.evolve({
        also: keeps ? $.model.also : NO_ALSO,
        view: FIT,
        menuOpen: false,
      });
    },
    ClickedDoneZooming: ($) => {
      const target = $.model.shown?.scenes[$.model.zooming ?? -1];
      const step = $.evolve({ zooming: null });
      return target === undefined
        ? step
        : step.emit(MonitorEvents.RequestedSeek({ time: endOf(target) }));
    },
    ClickedReplay: ($) => $.emit(MonitorEvents.RequestedReplay()),
    ClickedLoop: ($) => $.emit(MonitorEvents.RequestedLoop()),
    ClickedToggle: ($) =>
      $.evolve({ field: null, zooming: null }).emit(MonitorEvents.RequestedToggle()),
    ClickedStep: ($, { frames }) => $.emit(MonitorEvents.RequestedStep({ frames })),
    ClickedJump: ($, { by }) => $.emit(MonitorEvents.RequestedJump({ by })),
    RequestedOpenTip: ($, { key }) => $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
  },
  subscriptions: ({ props, model }) => [
    Subscription.make("draft", draftKey(props), (key) =>
      Stream.make(MonitorMessage.ChangedDraft({ key, shape: shapeKey(props) })),
    ),
    Subscription.make("scene", props.selectedScene, (scene) =>
      Stream.make(MonitorMessage.ChangedScene({ scene })),
    ),
    props.flash !== undefined &&
      Subscription.make("flash", props.flash.id, () => Stream.make(MonitorMessage.ReceivedFlash())),
    // The picture's keys are heard before the editor's own, which see the cancelled default and
    // leave the key: an arrow pushes what is selected instead of stepping a frame. A key pressed
    // inside the picture reaches the document too (`DriveFrames`). The zoom keys work on every
    // scene, also while it plays; the others only where things are worked on by hand.
    props.keys !== false &&
      HtmlSubscription.onDocument("keydown", (pressed) => keyMessage(props, model, pressed), {
        capture: true,
        preventDefault: true,
      }),
  ],
  view: (h, model) => {
    const props = h.props;
    const scene = sceneAt(props.video, props.selectedScene);
    const focus = scene?.focus as { x: number; y: number; w: number; h: number } | undefined;
    const zooming =
      model.zooming !== null &&
      model.zooming === props.selectedScene &&
      !props.tall &&
      !props.playing &&
      scene?.type === "shot";
    const percent = (share: number) => `${share * 100}%`;
    const field = model.field;
    const key = (
      tipKey: string,
      label: string,
      kbds: ReadonlyArray<string>,
      message: MonitorMessage,
      text: UiView.Input<MonitorMessage, never>,
      play = false,
      pressed?: boolean,
    ) =>
      Tip(
        h,
        h.button
          .class("key", play && "play")
          .attr("aria-label", label)
          .attr("aria-pressed", pressed === undefined ? undefined : String(pressed))
          .on("click", message)
          .children(text),
        {
          key: tipKey,
          text: label,
          kbds,
          side: "top",
          open: model.tip === tipKey,
          onRequestedOpen: MonitorMessage.RequestedOpenTip({ key: tipKey }),
          onRequestedClose: MonitorMessage.RequestedCloseTip({ key: tipKey }),
        },
      );
    const place = pickedPlace(props);
    const thing = scene && thingAt(scene, place);
    const selection = selectionOf(props, model.also);
    const { step: now } = stepAt(model.shown, props.video, props.selectedScene, props.time);
    // The tools of working by hand, for the scenes that can be worked on by hand. The row is always
    // there, empty for the others: a row that came and went would move the picture, and the frames
    // under it would be made again and lose their place.
    const hand = scene !== undefined && takesMoves(scene) && !props.playing ? scene : undefined;
    const ids = selectedIds(props, model.also);
    const strip = hand && styleStripAt(hand, ids, keyingOf(props, model));
    const hint = hintOf(scene, thing, selection.length);
    // The drawing tools stand in a strip down the picture's left edge, as in a video editor. The
    // strip keeps its width when it is empty, so the picture does not move between scenes.
    const toolStrip = h.div
      .class("toolstrip")
      .attr("role", "toolbar")
      .attr("aria-orientation", "vertical")
      .attr("aria-label", "Drawing tools")
      // One stop of Tab: the arrows move between the tools.
      .onMount(Roving({ list: "tools" }))
      .children(
        hand?.type === "canvas" &&
          TOOLS.map(([tool, icon, label], n) =>
            h.button
              .key(tool)
              .attr("type", "button")
              .class("tool", model.tool === tool && "on")
              .attr("aria-label", label)
              .attr("aria-pressed", String(model.tool === tool))
              .attr("aria-keyshortcuts", String(n + 1))
              .attr("title", `${label} (${n + 1})`)
              .on("click", MonitorMessage.ClickedTool({ tool }))
              .children(
                Icon(h, icon),
                h.span
                  .class("num")
                  .attr("aria-hidden", "true")
                  .children(String(n + 1)),
              ),
          ),
      );
    const tools = h.div
      .class("tools")
      .attr("role", "toolbar")
      .attr("aria-label", "Work on the picture")
      .children(
        hand !== undefined &&
          h.button
            .attr("type", "button")
            .class("chip", "keying", model.keying && "on")
            .attr("aria-pressed", String(model.keying))
            .attr(
              "title",
              `While on, a drag records a move: the picture plays on with the voice while you drag, until you let go or the sentence ends, and the thing follows your route, its corners as up to ${LIMITS.movesPerSentence} moves of the sentence. A short straight drag while a move is on its way, or within ${NEAR_MOVE} s of where it arrives, changes that move. At the very start of the first sentence, and while off, a drag changes where it is from the start.`,
            )
            .on("click", MonitorMessage.ClickedKeying())
            // The long words on a wide monitor, the short ones on a narrow one (`Monitor.css`).
            // Off, it says "Record moves" at every width: a bare "Record" is the voice's word.
            .children(
              model.keying ? "◆ " : "◇ ",
              h.span
                .class("long")
                .children(model.keying ? `Recording a move in step ${now + 1}` : "Record moves"),
              h.span.class("short").children(model.keying ? `Step ${now + 1}` : "Record moves"),
            ),
        h.span.class("grow"),
        strip !== undefined &&
          styleStrip(h, {
            strip,
            aligning: model.aligning,
            coloring: model.coloring,
            count: selectedIds(props, model.also).length,
          }),
        hand !== undefined &&
          strip === undefined &&
          h.span.class("hint").attr("title", hint).children(hint),
      );
    const menu = menuOf(props, model);
    const view = viewOf(model);
    return RightMenu(h, {
      props: { open: model.menuOpen && menu.length > 0, menu: rightMenuOf(menu) },
      onEmit: {
        RequestedOpen: () => MonitorMessage.RequestedOpenMenu(),
        RequestedClose: () => MonitorMessage.RequestedCloseMenu(),
        Chose: ({ does }) => MonitorMessage.ChoseMenuItem({ does }),
      },
      view: (rightMenu) =>
        h.section
          .attr("data-c", "Monitor")
          .class(props.focusMode && "cinema", props.playing && "running")
          .children(
            tools,
            toolStrip,
            h.div.class("fit").children(
              h.div
                .class("screen", props.tall && "tall")
                .onMount(
                  DriveFrames({
                    front: model.front,
                    version: model.version,
                    total: model.shown?.total ?? 0,
                    time: props.time,
                    playing: props.playing,
                    ...(props.range ? { range: props.range, repeat: props.repeat } : {}),
                    picked: props.focusMode ? null : (props.picked ?? null),
                    also: props.focusMode ? [] : selection.slice(1),
                    // Only a canvas is drawn on, and only while it stands still.
                    tool: scene?.type === "canvas" && !props.playing ? model.tool : "select",
                    refused: model.refused,
                    nudged: model.nudged,
                    view,
                    record:
                      model.keying && !props.playing
                        ? recordUntil(model.shown, props.video, props.selectedScene, props.time)
                        : null,
                    snap: snapModeOf(model.snap, model.guides),
                    flash: model.flash,
                  }),
                )
                .children(
                  // The right-click menu opens at the point of a right-click inside the picture, which
                  // the frame cannot open itself: the picture's right-click is sent on to this anchor.
                  rightMenu.target(
                    h.div.class("menu-at").attr("data-menu-at", "").attr("tabindex", "-1"),
                    "picture",
                  ),
                  h.iframe
                    .key("a")
                    .class(model.front === 0 && "front")
                    .attrs({ srcdoc: model.pages[0], title: "Program monitor", allow: "autoplay" }),
                  h.iframe
                    .key("b")
                    .class(model.front === 1 && "front")
                    .attrs({
                      srcdoc: model.pages[1],
                      title: "Program monitor, next version",
                      allow: "autoplay",
                    }),
                  props.focusMode &&
                    h.button
                      .class("preview-toggle")
                      .attr("aria-label", props.playing ? "Pause preview" : "Play preview")
                      .on("click", MonitorMessage.ClickedToggle())
                      .children(""),
                  hand &&
                    selection.length > 0 &&
                    !model.field &&
                    !model.trail &&
                    h.div
                      .class("quick")
                      .attr("role", "group")
                      .attr("aria-label", "Selection actions")
                      .children(
                        strip &&
                          (strip.font.takes || strip.mask.takes) &&
                          h.button
                            .class("look-trigger")
                            .attr("popovertarget", "quick-look")
                            .children(strip.mask.takes ? "Image" : "Text"),
                        strip && (strip.font.takes || strip.mask.takes) && quickLook(h, strip),
                        h.button.on("click", MonitorMessage.ClickedAnimate()).children("Animate"),
                        hand.type === "canvas" &&
                          h.button
                            .attr("title", "Duplicate (⌘D) or Shift + Option-drag to copy")
                            .on("click", MonitorMessage.PressedDuplicate())
                            .children("Duplicate"),
                        h.button
                          .on("click", MonitorMessage.ClickedAsk())
                          .attr("title", "Ask Claude about the selection (⌘J)")
                          .children("Ask Claude"),
                      ),
                  model.trail !== null && trailView(h, model.trail, view),
                  model.snaps !== null && snapsView(h, model.snaps, view),
                  !props.focusMode &&
                    model.guides !== "off" &&
                    guidesView(h, {
                      guides: model.guides,
                      tall: props.tall,
                      split: model.shown?.split === true,
                      view,
                    }),
                  zooming &&
                    h.div
                      .class("zoom")
                      .style({
                        left: percent(SHOT.left),
                        top: percent(SHOT.top),
                        width: percent(SHOT.width),
                        height: percent(SHOT.height),
                      })
                      .onMount(TrackRegion())
                      .children(
                        focus !== undefined &&
                          h.span.class("region").style({
                            left: percent(focus.x),
                            top: percent(focus.y),
                            width: percent(focus.w),
                            height: percent(focus.h),
                          }),
                        h.span
                          .class("tip")
                          .children(
                            "Drag to set the zoom region ",
                            UI.Button(h, "default", "small")
                              .on("click", MonitorMessage.ClickedDoneZooming())
                              .children("Done"),
                          ),
                      ),
                  field !== null &&
                    // One kind of box for both: a line of code or a name is a box one line tall.
                    UI.Textarea(h)
                      .class("inline", field.mono && "mono")
                      .style({
                        left: `${field.left}px`,
                        top: `${field.top}px`,
                        width: `${field.width}px`,
                        height: `${field.height}px`,
                        fontSize: `${field.size}px`,
                      })
                      .attr("aria-label", "Edit on the picture")
                      .value(field.value)
                      .on("input", ({ value }) => MonitorMessage.UpdatedField({ value }))
                      // Enter and Escape close the field and stop there: they are not the editor's keys.
                      // Shift+Enter starts a new line in words of several lines.
                      .on(
                        "keydown",
                        (pressed) =>
                          !pressed.composing &&
                          (isKey(KEYMAP.field.done, pressed) ||
                            isKey(KEYMAP.field.close, pressed) ||
                            (field.mono && isKey(KEYMAP.field.newLine, pressed)))
                            ? MonitorMessage.PressedFieldKey({ key: pressed.key })
                            : undefined,
                        { preventDefault: true },
                      )
                      .on("blur", MonitorMessage.BlurredField())
                      .onMount(SelectText()),
                  model.failed !== "" &&
                    h.span
                      .class("failed")
                      .attr("title", model.failed)
                      .children("cannot draw this yet"),
                ),
            ),
            h.div.class("transport").children(
              h.span.class("timecode").children(timecode(props.time)),
              h.span.class("grow"),
              key(
                "previous",
                "Previous scene",
                keysOf("previousScene"),
                MonitorMessage.ClickedJump({ by: -1 }),
                Icon(h, "first"),
              ),
              key(
                "back",
                "One frame back",
                keysOf("frameBack"),
                MonitorMessage.ClickedStep({ frames: -1 }),
                Icon(h, "frameBack"),
              ),
              key(
                "play",
                props.playing ? "Pause" : "Play",
                keysOf("play"),
                MonitorMessage.ClickedToggle(),
                Icon(h, props.playing ? "pause" : "play"),
                true,
              ),
              key(
                "forward",
                "One frame forward",
                keysOf("frameForward"),
                MonitorMessage.ClickedStep({ frames: 1 }),
                Icon(h, "frameForward"),
              ),
              key(
                "next",
                "Next scene",
                keysOf("nextScene"),
                MonitorMessage.ClickedJump({ by: 1 }),
                Icon(h, "last"),
              ),
              props.replayScope &&
                h.button
                  .class("key", "repeat")
                  .attr("aria-label", "Replay " + props.replayScope)
                  .attr("title", "Replay " + props.replayScope)
                  .disabled(!props.canReplay)
                  .on("click", MonitorMessage.ClickedReplay())
                  .children(Icon(h, "replay")),
              props.replayScope &&
                h.button
                  .class("key", "repeat")
                  .attr("aria-pressed", String(!!props.looping))
                  .attr("aria-label", "Loop " + props.replayScope)
                  .attr("title", "Loop " + props.replayScope)
                  .disabled(!props.canReplay)
                  .on("click", MonitorMessage.ClickedLoop())
                  .children(Icon(h, "loop")),
              h.span.class("grow"),
              h.span
                .class("zoom-keys")
                .attr("role", "group")
                .attr("aria-label", "Zoom")
                .children(
                  key(
                    "zoomOut",
                    "Zoom out",
                    [...HAND_KEYS.zoomOut],
                    MonitorMessage.ClickedZoom({ by: -1 }),
                    "−",
                  ),
                  h.span.class("zoomed").attr("aria-label", "Zoom").children(zoomPercent(view)),
                  key(
                    "zoomIn",
                    "Zoom in",
                    [...HAND_KEYS.zoomIn],
                    MonitorMessage.ClickedZoom({ by: 1 }),
                    "+",
                  ),
                  key(
                    "fitView",
                    "Fit the picture",
                    [...HAND_KEYS.fit],
                    MonitorMessage.ClickedZoom({ by: 0 }),
                    "Fit",
                  ),
                  key(
                    "guides",
                    guidesLabel(model.guides),
                    ["g"],
                    MonitorMessage.ClickedGuides(),
                    "#",
                  ),
                  key(
                    "snap",
                    model.snap
                      ? "Snapping is on: a drag lands on edges, middles and equal gaps. Hold ⌥ to drag freely"
                      : "Snapping is off",
                    [],
                    MonitorMessage.ClickedSnap(),
                    "Snap",
                    false,
                    model.snap,
                  ),
                ),
              h.span.class("timecode", "dim").children(timecode(model.shown?.total ?? 0)),
            ),
            rightMenu.popup(h),
          ),
    });
  },
});

// The connection is the editor's: it provides one for every component below it.
export const Monitor = MonitorNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      BuildProgram.layer,
      WritePreference.layer.pipe(Layer.provide(Preferences.layerBrowser)),
    ),
  ),
);
