import * as Schema from "effect/Schema";

import { SceneData } from "./Draft.ts";
import { LineState, RunLevel } from "./State.ts";
import { StepId } from "./Steps.ts";

// What more than one component of the editor passes around, as Schemas. The plain interfaces of
// the same shape in the `.logic.ts` files stay assignable to these.

// What is made of a video, as the New video dialog and the settings offer it. "both" is the
// script without a `format`: the wide video, and Shorts cut from it.
export const MadeAs = Schema.Literals(["both", "full", "short"]);
export type MadeAs = typeof MadeAs.Type;

// A problem from the check blocks saving; a tip from the critic does not.
export const Note = Schema.Struct({
  kind: Schema.Literals(["problem", "tip"]),
  text: Schema.String,
});
export type Note = typeof Note.Type;

// How a job ended, shown as a toast. `inTab` marks the tab's title too while it is hidden. A
// `tip` is guidance about what was just tried: it leaves on its own, like a done note.
export const Notice = Schema.Struct({
  tone: Schema.Literals(["done", "failed", "tip"]),
  title: Schema.String,
  description: Schema.optional(Schema.String),
  // A button on the note: "ShowRender" opens the rendered video.
  action: Schema.optional(Schema.Literal("ShowRender")),
  inTab: Schema.Boolean,
  // A note about one scene goes when another scene is selected.
  scene: Schema.optional(Schema.Number),
});
export type Notice = typeof Notice.Type;

// A notice on screen. The owner gives each one an id, so two equal notices stay two rows.
export const ShownNotice = Schema.Struct({ id: Schema.Number, notice: Notice });
export type ShownNotice = typeof ShownNotice.Type;

// A change the agent made, outlined on the picture: the scene and the things on it, as their
// `data-place` or `data-edit` (`item:a`, `block:b`, `text`). No marks outlines the whole picture.
// Each one gets a new `id`, so the same change twice is outlined twice.
const Marked = { scene: Schema.Number, marks: Schema.Array(Schema.String) };
export const AgentEdit = Schema.Struct(Marked);
export type AgentEdit = typeof AgentEdit.Type;
export const Flash = Schema.Struct({ id: Schema.Number, ...Marked });
export type Flash = typeof Flash.Type;

// One part of the script with its scenes and the voice of its sentences.
export const PartView = Schema.Struct({
  index: Schema.Number,
  name: Schema.String,
  // The number of the part's first scene in the whole video.
  first: Schema.Number,
  scenes: Schema.Array(SceneData),
  lines: Schema.Array(LineState),
  recorded: Schema.Number,
  seconds: Schema.Number,
});
export type PartView = typeof PartView.Type;

export const VoiceVersion = Schema.Literals(["ai", "recorded"]);
export type VoiceVersion = typeof VoiceVersion.Type;

// What a right-click menu on a scene, a part or a voice clip chose. `Ask` names one of
// `SCENE_ACTIONS` by its label: an action holds functions, which a message cannot carry.
export const MenuDo = Schema.Union([
  Schema.TaggedStruct("AddScene", {
    part: Schema.Number,
    at: Schema.Number,
    kind: Schema.Number,
  }),
  Schema.TaggedStruct("MoveScene", { scene: Schema.Number, by: Schema.Number }),
  Schema.TaggedStruct("CopyScene", { scene: Schema.Number }),
  Schema.TaggedStruct("RemoveScene", { scene: Schema.Number }),
  Schema.TaggedStruct("Ask", { scene: Schema.Number, action: Schema.String }),
  Schema.TaggedStruct("PlayFrom", { scene: Schema.Number }),
  Schema.TaggedStruct("Listen", { part: Schema.Number }),
  Schema.TaggedStruct("Record", { part: Schema.Number }),
  Schema.TaggedStruct("RenamePart", { part: Schema.Number }),
  Schema.TaggedStruct("AddPart", { after: Schema.Number }),
  Schema.TaggedStruct("RemovePart", { part: Schema.Number }),
  Schema.TaggedStruct("Audition", { line: Schema.Number, source: VoiceVersion }),
  Schema.TaggedStruct("UseVoice", { line: Schema.Number, source: VoiceVersion }),
  Schema.TaggedStruct("RemoveTake", { line: Schema.Number }),
  // On the picture: what to do to the things selected there, and how, such as which way in.
  Schema.TaggedStruct("Picture", {
    act: Schema.Literals([
      "edit",
      "enter",
      "exit",
      "color",
      "forward",
      "backward",
      "front",
      "back",
      "duplicate",
      "copy",
      "delete",
      "paste",
      "selectAll",
    ]),
    how: Schema.optional(Schema.String),
  }),
]);
export type MenuDo = typeof MenuDo.Type;

// Everything the editor can do from the keyboard, the palette and the "?" sheet.
export const ActionId = Schema.Union([
  Schema.Literals([
    "focusMode",
    "quickAsk",
    "play",
    "frameBack",
    "frameForward",
    "tenBack",
    "tenForward",
    "previousScene",
    "nextScene",
    "start",
    "end",
    "nextToFix",
    "duplicateScene",
    "deleteScene",
    "moveSceneUp",
    "moveSceneDown",
    "undo",
    "redo",
    "switchPanel",
    "newVideo",
    "settings",
    "shape",
    "review",
    "shortcuts",
    "tour",
    "palette",
    "nextRegion",
    "previousRegion",
  ]),
  StepId,
]);
export type ActionId = typeof ActionId.Type;

export const Action = Schema.Struct({
  id: ActionId,
  label: Schema.String,
  group: Schema.Literals(["Playback", "Go to", "Edit", "Video", "Help"]),
  // "meta" is the command key on a Mac and Ctrl elsewhere.
  kbds: Schema.optional(Schema.Array(Schema.String)),
  disabled: Schema.Boolean,
  // The key also works while a field has the focus.
  inFields: Schema.optional(Schema.Boolean),
  // The key works only on the selected scene's own card in the outline or button in the timeline,
  // which bind it themselves. The page does not, so a key pressed on the picture never reaches it.
  onScene: Schema.optional(Schema.Boolean),
});
export type Action = typeof Action.Type;

// A request the app sends to the agent for you, as if you had typed it into the chat.
export const Seed = Schema.Struct({
  id: Schema.Number,
  text: Schema.String,
  level: RunLevel,
  // Starts a new conversation.
  fresh: Schema.optional(Schema.Boolean),
  // What you type after it runs at this level too.
  proposal: Schema.optionalKey(Schema.Boolean),
  keepsLevel: Schema.optional(Schema.Boolean),
});
export type Seed = typeof Seed.Type;
