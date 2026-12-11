// The timeline's props, models, messages and events, and those of its tracks.
import { UiSchema } from "@effect/ui";
import * as Schema from "effect/Schema";

import { SceneData } from "./domain/Draft.ts";
import { MenuDo, Note, PartView } from "./domain/Editor.ts";
import { Peaks, Program, VideoState } from "./domain/State.ts";

// What the tracks under the menu show: everything the timeline gets but the time.
const TrackFields = {
  state: VideoState,
  // The built video: scene times, voice clips and sound effects. Without it the tracks are empty.
  program: Schema.optional(Program),
  // The draft's scenes in order through all parts, drawn as the scene cards.
  scenes: Schema.Array(SceneData),
  // Waveforms by sentence index.
  peaks: Schema.Array(Peaks),
  selectedLine: Schema.optional(Schema.Number),
  selectedScene: Schema.optional(Schema.Number),
  // What the check and the critic say, by scene.
  notes: Schema.optional(Schema.Array(Schema.Array(Note))),
  parts: Schema.optional(Schema.Array(PartView)),
  // A slow job runs.
  busy: Schema.optional(Schema.Boolean),
  agentWorking: Schema.optional(Schema.Boolean),
  // The version of a sentence that plays now, and the part that plays now.
  auditioning: Schema.optional(Schema.Literals(["", "ai", "recorded"])),
  playingPart: Schema.optional(Schema.Number),
};

export const TimelineProps = Schema.Struct({
  ...TrackFields,
  // Seconds into the video where the playhead is. The owner moves it, on a seek request too.
  time: Schema.Number,
  playing: Schema.Boolean,
  // Pixels per second, as last stored (`Preference.zoom`), or 0 to fit the video to the
  // timeline's width. Read once; the Model owns it after.
  tall: Schema.optional(Schema.Boolean),
  density: Schema.optionalKey(Schema.Literals(["compact", "collapsed", "expanded"])),
  initialZoom: Schema.Number,
  // What is selected in the selected scene, as the field it names, such as `item:box`.
  picked: Schema.optional(Schema.String),
  // Whether the item bars are shown, as last stored (`Preference.itemsOpen`). Read once.
  initialItemsOpen: Schema.optional(Schema.Boolean),
});
export type TimelineProps = typeof TimelineProps.Type;

export const TimelineModel = Schema.Struct({
  // Pixels per second, or 0 (`FIT`) to follow the scroller's width.
  scale: Schema.Number,
  tip: Schema.NullOr(Schema.String),
  // The scroller's width in pixels, once measured: "fit" zooms to it.
  room: Schema.NullOr(Schema.Number),
  // The playhead is being dragged in the ruler: the view does not follow it then.
  scrubbing: Schema.Boolean,
  // The item bars of the selected scene are shown, or folded to one row.
  itemsOpen: Schema.Boolean,
});
export type TimelineModel = typeof TimelineModel.Type;

// What the timeline asks of its owner. The tracks ask the same, and the timeline passes it on.
const requests = {
  RequestedExpand: {},
  RequestedSelectScene: { scene: Schema.Number },
  RequestedSelectLine: { line: Schema.Number },
  // Move scene `from` to just before scene `before` (the scene count puts it last).
  RequestedReorder: { from: Schema.Number, before: Schema.Number },
  // Delete or Backspace on the selected scene's own button.
  RequestedRemoveScene: { scene: Schema.Number },
  // An item of the right-click menu.
  ChoseMenuItem: { does: MenuDo },
  // A transition card was dropped on a scene.
  RequestedTransition: { scene: Schema.Number, into: Schema.String },
  // A move was dragged to another moment of its sentence: `after` seconds into it.
  RequestedMoveTiming: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    after: Schema.Number,
    // Set when its right edge was dragged: how long its transition takes now.
    length: Schema.optionalKey(Schema.Number),
  },
  // Delete or Backspace on a move chip.
  RequestedRemoveMove: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
};

export const TimelineEvents = UiSchema.TaggedEnum({
  Zoomed: { zoom: Schema.Number },
  // The owner owns `time`: it moves the playhead there.
  RequestedSeek: { seconds: Schema.Number },
  // A bar of the item bars was clicked: select its thing, `item:<id>` or `block:<id>`.
  RequestedPick: { place: Schema.String },
  // An end of an item bar was dragged: the scene at `scene` with its moves retimed.
  RequestedChangeScene: { scene: Schema.Number, data: SceneData },
  // The "?" of the moves track: the sheet that says how to work on the picture.
  RequestedHelp: {},
  ...requests,
});
export type TimelineEvents = typeof TimelineEvents.Type;

export const TimelineTracksEvents = UiSchema.TaggedEnum(requests);
export type TimelineTracksEvents = typeof TimelineTracksEvents.Type;

export const TimelineMessage = UiSchema.TaggedEnum({
  ClickedZoomOut: {},
  ClickedZoomIn: {},
  ClickedFit: {},
  ClickedMovesHelp: {},
  // A problem or tip marker on the ruler: select the scene it is about.
  ClickedNote: { scene: Schema.Number },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  ResizedScroller: { width: Schema.Number },
  ClickedItemsToggle: {},
  PickedItemBars: { place: Schema.String },
  RequestedChangeItemBars: { scene: Schema.Number, data: SceneData },
  // `x` is in pixels from the start of the tracks.
  PressedRuler: { x: Schema.Number },
  DraggedRuler: { x: Schema.Number },
  ReleasedRuler: {},
  RequestedExpandTracks: {},
  RequestedSelectSceneTracks: { scene: Schema.Number },
  RequestedSelectLineTracks: { line: Schema.Number },
  RequestedReorderTracks: { from: Schema.Number, before: Schema.Number },
  RequestedRemoveSceneTracks: { scene: Schema.Number },
  ChoseMenuItemTracks: { does: MenuDo },
  RequestedTransitionTracks: { scene: Schema.Number, into: Schema.String },
  RequestedRemoveMoveTracks: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
  RequestedMoveTimingTracks: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    after: Schema.Number,
    // Set when its right edge was dragged: how long its transition takes now.
    length: Schema.optionalKey(Schema.Number),
  },
});
export type TimelineMessage = typeof TimelineMessage.Type;

export const TimelineTracksProps = Schema.Struct({
  ...TrackFields,
  // Pixels per second.
  scale: Schema.Number,
});
export type TimelineTracksProps = typeof TimelineTracksProps.Type;

// A scene being dragged: where it was pressed, how far it moved, and where it would land.
const Drag = Schema.Struct({
  from: Schema.Number,
  startX: Schema.Number,
  dx: Schema.Number,
  before: Schema.Number,
  // Past a few pixels it is a drag and no longer a click.
  moved: Schema.Boolean,
});
type Drag = typeof Drag.Type;

export const TimelineTracksModel = Schema.Struct({
  drag: Schema.NullOr(Drag),
  menuOpen: Schema.Boolean,
  // What the menu was last opened on, as a target key: it stays while the menu closes.
  menuTarget: Schema.NullOr(Schema.String),
});
export type TimelineTracksModel = typeof TimelineTracksModel.Type;

export const TimelineTracksMessage = UiSchema.TaggedEnum({
  DoubleClickedScene: {},
  PressedScene: { scene: Schema.Number, x: Schema.Number },
  DraggedScene: { x: Schema.Number },
  ReleasedScene: {},
  CancelledScene: {},
  // Enter or Space on a scene card: the pointer selects on release instead (`TrackSceneDrag`).
  ClickedSceneWithKeyboard: { scene: Schema.Number },
  PressedDeleteOnScene: { scene: Schema.Number },
  ClickedPart: { scene: Schema.Number },
  ClickedClip: { line: Schema.Number },
  RequestedOpenMenu: { target: Schema.String },
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
  // A move chip was let go `seconds` from the start of its sentence, or only clicked.
  DroppedMove: {
    scene: Schema.Number,
    step: Schema.Number,
    index: Schema.Number,
    seconds: Schema.Number,
    length: Schema.optionalKey(Schema.Number),
  },
  ClickedMove: { scene: Schema.Number },
  PressedDeleteOnMove: { scene: Schema.Number, step: Schema.Number, index: Schema.Number },
  DroppedTransition: { scene: Schema.Number, into: Schema.String },
});
export type TimelineTracksMessage = typeof TimelineTracksMessage.Type;
