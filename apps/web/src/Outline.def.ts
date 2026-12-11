// The script list's props, model, messages and events, apart from its view.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { MenuDo, Note, PartView } from "./domain/Editor.ts";
import { VideoState } from "./domain/State.ts";

export const OutlineProps = Schema.Struct({
  state: VideoState,
  parts: Schema.Array(PartView),
  // The selected scene, counted across all parts.
  wordTime: Schema.optional(Schema.Number),
  voiceClips: Schema.optional(
    Schema.Array(
      Schema.Struct({
        line: Schema.optionalKey(Schema.Number),
        rate: Schema.Number,
        start: Schema.Number,
      }),
    ),
  ),
  activeLine: Schema.optional(Schema.Number),
  writing: Schema.optional(Schema.Boolean),
  selected: Schema.optional(Schema.Number),
  // A slow job runs: listening and recording wait.
  busy: Schema.Boolean,
  // The agent is running: the menu's "Ask Claude" items wait.
  agentWorking: Schema.Boolean,
  // The part whose voice plays, or -1.
  playingPart: Schema.Number,
  // What the check and the critic say, per scene.
  notes: Schema.Array(Schema.Array(Note)),
});
export type OutlineProps = typeof OutlineProps.Type;

export const OutlineModel = Schema.Struct({
  tip: Schema.NullOr(Schema.String),
  // The part whose kind picker is open.
  adding: Schema.NullOr(Schema.Number),
  // A part name being typed, until the field reports the change.
  naming: Schema.NullOr(Schema.Struct({ part: Schema.Number, text: Schema.String })),
  // The right-click menu: which target it was last opened for, and whether it is open.
  menu: Schema.NullOr(Schema.Struct({ target: Schema.String, open: Schema.Boolean })),
  // A sentence being typed in place, until Enter or a click elsewhere keeps it.
  editing: Schema.NullOr(
    Schema.Struct({ scene: Schema.Number, sentence: Schema.Number, text: Schema.String }),
  ),
});
export type OutlineModel = typeof OutlineModel.Type;

const MoveFields = {
  from: Schema.Number,
  at: Schema.Number,
  to: Schema.Number,
  before: Schema.Number,
};
export const OutlineMessage = UiSchema.TaggedEnum({
  DroppedSentence: MoveFields,
  MergedSentence: {},
  ClickedWord: { line: Schema.Number, time: Schema.Number },
  ClickedPlaySentence: { line: Schema.Number },
  ClickedScene: { scene: Schema.Number },
  ClickedSentence: { scene: Schema.Number, sentence: Schema.Number },
  UpdatedSentence: { text: Schema.String },
  PressedSaveSentence: {},
  PressedCancelSentence: {},
  BlurredSentence: {},
  PressedEnterOnScene: { scene: Schema.Number },
  PressedDeleteOnScene: { scene: Schema.Number },
  ClickedMoveScene: { scene: Schema.Number, by: Schema.Number },
  ClickedCopyScene: { scene: Schema.Number },
  ClickedRemoveScene: { scene: Schema.Number },
  ClickedListen: { part: Schema.Number },
  ClickedRecord: { part: Schema.Number },
  ClickedAddScene: { part: Schema.Number },
  ClickedKind: { part: Schema.Number, kind: Schema.Number },
  ClickedRemovePart: { part: Schema.Number },
  ClickedAddPart: {},
  UpdatedPartName: { part: Schema.Number, text: Schema.String },
  ChangedPartName: { part: Schema.Number, text: Schema.String },
  BlurredPartName: { part: Schema.Number },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  RequestedOpenMenu: { target: Schema.String },
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
});
export type OutlineMessage = typeof OutlineMessage.Type;

export const OutlineEvents = UiSchema.TaggedEnum({
  RequestedMoveSentence: MoveFields,
  RequestedMergeSentence: { scene: Schema.Number, sentence: Schema.Number, text: Schema.String },
  RequestedWord: { line: Schema.Number, time: Schema.Number },
  RequestedPlaySentence: { line: Schema.Number },
  RequestedSelect: { scene: Schema.Number },
  RequestedAddScene: { part: Schema.Number, at: Schema.Number, kind: Schema.Number },
  RequestedRemoveScene: { scene: Schema.Number },
  RequestedMoveScene: { scene: Schema.Number, by: Schema.Number },
  RequestedCopyScene: { scene: Schema.Number },
  // Without `after`, the new part goes at the end.
  RequestedAddPart: { after: Schema.optional(Schema.Number) },
  RequestedRenamePart: { part: Schema.Number, name: Schema.String },
  // A sentence typed in place: the `sentence`th of the scene says `text` now.
  RequestedEditSentence: { scene: Schema.Number, sentence: Schema.Number, text: Schema.String },
  RequestedRemovePart: { part: Schema.Number },
  RequestedRecord: { part: Schema.Number },
  RequestedListen: { part: Schema.Number },
  // A menu item the outline does not do itself, like asking Claude about a scene.
  Chose: { does: MenuDo },
});
export type OutlineEvents = typeof OutlineEvents.Type;

export const OutlineDef = Html.component({
  name: "Outline",
  restore: false,
  props: OutlineProps,
  model: OutlineModel,
  message: OutlineMessage,
  events: OutlineEvents,
});
