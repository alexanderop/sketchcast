// The blocks form's props, messages and events, apart from its fields.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { SceneData } from "./domain/Draft.ts";

const BlocksFormProps = Schema.Struct({
  scene: SceneData,
  // The screenshots of the video, for an image block.
  shots: Schema.Array(Schema.String),
  // The field the picture's selection names, such as `item:box`: its card is marked.
  picked: Schema.optionalKey(Schema.String),
});
export type BlocksFormProps = typeof BlocksFormProps.Type;

// The text fields of a block. `items` and `lines` are one row per line; an emptied `unit`,
// `best` or `side` goes away.
export const BlockField = Schema.Literals([
  "code",
  "lang",
  "text",
  "items",
  "lines",
  "unit",
  "best",
  "side",
  "image",
]);
export type BlockField = typeof BlockField.Type;
export const OPTIONAL: ReadonlySet<BlockField> = new Set(["unit", "best", "side"]);

export const ItemField = Schema.Literals(["text", "lang", "image", "color"]);
export const ItemNumber = Schema.Literals(["x", "y", "w", "h", "turn"]);
// What the "turn °" field holds.
export const TURN_TITLE = "Rotation in degrees";
export const ItemStyle = Schema.Literals([
  "color",
  "fill",
  "stroke",
  "textSize",
  "opacity",
  "corner",
  "rough",
  "font",
  "weight",
  "align",
  "mask",
]);
const ItemEffect = Schema.Literals(["shadow", "float"]);

export const BlocksFormMessage = UiSchema.TaggedEnum({
  ClickedOneColumn: {},
  ClickedSideBySide: {},
  ChangedBlockName: { id: Schema.String, value: Schema.String },
  ClickedMoveBlockUp: { id: Schema.String },
  ClickedMoveBlockDown: { id: Schema.String },
  ClickedRemoveBlock: { id: Schema.String },
  ClickedAddBlock: { kind: Schema.String },
  UpdatedBlockField: { id: Schema.String, field: BlockField, value: Schema.String },
  ClickedTextStyle: { id: Schema.String, style: Schema.String },
  ClickedVerdictGood: { id: Schema.String },
  ClickedVerdictBad: { id: Schema.String },
  ToggledLogo: { id: Schema.String, checked: Schema.Boolean },
  UpdatedBarLabel: { id: Schema.String, index: Schema.Number, value: Schema.String },
  UpdatedBarValue: { id: Schema.String, index: Schema.Number, value: Schema.String },
  ClickedRemoveBar: { id: Schema.String, index: Schema.Number },
  ClickedAddBar: { id: Schema.String },
  UpdatedStepSay: { step: Schema.Number, value: Schema.String },
  ClickedAddMove: { step: Schema.Number },
  ClickedRemoveStep: { step: Schema.Number },
  ClickedAddStep: {},
  ChangedMoveBlock: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ClickedRemoveMove: { step: Schema.Number, index: Schema.Number },
  ClickedMoveLine: { step: Schema.Number, index: Schema.Number, line: Schema.Number },
  UpdatedMoveTo: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ChangedMoveHow: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ChangedMoveOption: {
    step: Schema.Number,
    index: Schema.Number,
    key: Schema.Literals(["with", "ease", "for", "cue"]),
    value: Schema.String,
  },
  UpdatedMoveAfter: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  // The feel of a move, picked from a list that draws each one's curve.
  RequestedOpenEase: { step: Schema.Number, index: Schema.Number },
  RequestedCloseEase: {},
  RequestedOpenKind: { step: Schema.Number, index: Schema.Number },
  RequestedCloseKind: {},
  PickedKind: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  PickedEase: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  UpdatedMovePlace: {
    step: Schema.Number,
    index: Schema.Number,
    key: Schema.Literals(["x", "y", "w", "h", "scale", "turn", "opacity", "color"]),
    value: Schema.String,
  },
  // The items of a canvas.
  ChangedItemName: { id: Schema.String, value: Schema.String },
  UpdatedItemField: { id: Schema.String, field: ItemField, value: Schema.String },
  UpdatedItemNumber: { id: Schema.String, field: ItemNumber, value: Schema.String },
  ChangedItemStyle: { id: Schema.String, key: ItemStyle, value: Schema.String },
  ToggledItemDash: { id: Schema.String, checked: Schema.Boolean },
  ToggledItemEffect: { id: Schema.String, key: ItemEffect, checked: Schema.Boolean },
  // A colour of its own, typed as hex digits. What is not six of them changes nothing.
  ChangedItemHex: { id: Schema.String, value: Schema.String },
  ClickedWordsSize: { id: Schema.String, by: Schema.Number },
  ClickedItemBack: { id: Schema.String },
  ClickedItemFront: { id: Schema.String },
  ClickedRemoveItem: { id: Schema.String },
  ClickedAddItem: { kind: Schema.String },
});
export type BlocksFormMessage = typeof BlocksFormMessage.Type;

// The owner replaces the scene in its draft and passes the new one back.
export const BlocksFormEvents = UiSchema.TaggedEnum({ RequestedChange: { scene: SceneData } });
export type BlocksFormEvents = typeof BlocksFormEvents.Type;

export const BlocksFormDef = Html.component({
  name: "BlocksForm",
  restore: false,
  props: BlocksFormProps,
  // The list that is open: `ease:<step>:<move>` or `kind:<step>:<move>`.
  model: Schema.Struct({ listOpen: Schema.NullOr(Schema.String) }),
  message: BlocksFormMessage,
  events: BlocksFormEvents,
});
