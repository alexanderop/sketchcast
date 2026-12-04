// The Schemas, the definition and the mounts of SceneForm. The view is split by scene type into
// `SceneForm.fields.ts`, `SceneForm.media.ts` and `SceneForm.sketch.ts`; `SceneForm.ts` joins them.
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { Picked, SceneData } from "./domain/Draft.ts";
import { Note } from "./domain/Editor.ts";
import { lineRange } from "./SceneForm.logic.ts";

export const SceneFormProps = Schema.Struct({
  // The video's folder name, for the URLs of its screenshots and recordings.
  name: Schema.String,
  scene: SceneData,
  // The scene's index across all parts.
  index: Schema.Number,
  shots: Schema.Array(Schema.String),
  clips: Schema.Array(Schema.String),
  // A file is being added to the video.
  uploading: Schema.optional(Schema.Boolean),
  // What the check and the critic say about this scene.
  notes: Schema.Array(Note),
  // A click on the picture: its field is brought into view and gets the cursor.
  picked: Schema.optional(Picked),
});
export type SceneFormProps = typeof SceneFormProps.Type;

const Point = Schema.Struct({ x: Schema.Number, y: Schema.Number });
const Region = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
});

export const SceneFormModel = Schema.Struct({
  // The camera is open under the recording.
  filming: Schema.Boolean,
  // How long the recording is, once the trimmer has read it.
  clipLength: Schema.Number,
  // Where a drag on the screenshot started, and the zoom it draws so far. The scene gets the
  // zoom when the drag ends.
  drag: Schema.NullOr(Point),
  region: Schema.NullOr(Region),
});
export type SceneFormModel = typeof SceneFormModel.Type;

// The plain text fields of a scene. An emptied `kicker` or `label` goes away.
export const TextField = Schema.Literals([
  "say",
  "text",
  "kicker",
  "code",
  "lang",
  "label",
  "image",
  "video",
]);
export type TextField = typeof TextField.Type;

const Id = Schema.String;
const Index = Schema.Number;

export const SceneFormMessage = UiSchema.TaggedEnum({
  UpdatedField: { field: TextField, value: Schema.String },
  ClickedFocusLine: { line: Schema.Number },
  ClickedVerdictNone: {},
  ClickedVerdictGood: {},
  ClickedVerdictBad: {},
  UpdatedVerdictText: { value: Schema.String },
  ClickedRemoveZoom: {},
  PressedPicker: Point.fields,
  DraggedPicker: Point.fields,
  ReleasedPicker: {},
  ChoseFileDrop: { file: Schema.instanceOf(File) },
  RejectedFileDrop: { reason: Schema.String },
  ClickedCamera: {},
  FilmedCamera: { file: Schema.instanceOf(File) },
  LoadedClip: { duration: Schema.Number },
  MovedTrimmer: { value: Schema.String },
  ToggledSound: { checked: Schema.Boolean },
  // The transition from the scene before this one. An empty value is a hard cut.
  ChangedInto: { value: Schema.String },
  // How the camera shows on this scene: "" as the video says, "off", or a size and a shape.
  ChangedCamera: { value: Schema.String },
  RequestedChangeBlocks: { scene: SceneData },
  UpdatedNodeText: { id: Id, value: Schema.String },
  UpdatedNodeSub: { id: Id, value: Schema.String },
  ChangedNodeId: { id: Id, value: Schema.String },
  ToggledNodeBox: { id: Id, checked: Schema.Boolean },
  ToggledNodeAccent: { id: Id, checked: Schema.Boolean },
  ClickedRemoveNode: { id: Id },
  ClickedAddNode: { row: Index },
  ClickedAddRow: {},
  ChangedLineFrom: { index: Index, value: Schema.String },
  ChangedLineTo: { index: Index, value: Schema.String },
  UpdatedLineLabel: { index: Index, value: Schema.String },
  ToggledLineArrow: { index: Index, checked: Schema.Boolean },
  ClickedRemoveLine: { index: Index },
  ClickedAddLine: {},
  UpdatedStepSay: { step: Index, value: Schema.String },
  ClickedDrawIn: { step: Index, id: Schema.String },
  ClickedRemoveStep: { step: Index },
  ClickedAddStep: {},
  // The pictures of a `cuts` scene.
  UpdatedCutText: {
    index: Index,
    field: Schema.Literals(["on", "caption", "tag"]),
    value: Schema.String,
  },
  ChoseCutFile: { index: Index, value: Schema.String },
  ClickedAddCut: {},
  ClickedRemoveCut: { index: Index },
});
export type SceneFormMessage = typeof SceneFormMessage.Type;

export const SceneFormEvents = UiSchema.TaggedEnum({
  // The scene after an edit. The owner replaces it in the draft and passes it back.
  RequestedChange: { scene: SceneData },
  // A screenshot or a recording to add to the video and to this scene.
  RequestedUpload: { file: Schema.instanceOf(File) },
  // A file that was refused, with the sentence that says why.
  RejectedFile: { reason: Schema.String },
});
export type SceneFormEvents = typeof SceneFormEvents.Type;

export const SceneFormDef = Html.component({
  name: "SceneForm",
  restore: false,
  props: SceneFormProps,
  model: SceneFormModel,
  message: SceneFormMessage,
  events: SceneFormEvents,
  // `layers` is the layers list of a blocks scene or a canvas: it needs the playhead, which is
  // the editor's.
  slots: ["actions", "layers"],
});

// Brings the picked field into view and puts the cursor in it; for code, it selects the clicked
// line. It acts on the first pick and on every different one after it. While you type on the
// picture itself (`quiet`), the cursor stays there.
export const PickField = Mount.make(
  "PickField",
  { args: Picked },
  (form: HTMLElement, _args, changes) =>
    Stream.runForEach(changes, (picked) =>
      Effect.sync(() => {
        if (!picked.edit) return;
        const control = form.querySelector<HTMLElement>(
          `[data-field="${CSS.escape(picked.edit)}"]`,
        );
        if (!control) return;
        control.scrollIntoView({ block: "center", behavior: "smooth" });
        if (picked.quiet) return;
        control.focus({ preventScroll: true });
        if (picked.edit === "code" && picked.line && control instanceof HTMLTextAreaElement) {
          control.setSelectionRange(...lineRange(control.value, picked.line));
        }
      }),
    ).pipe(Effect.as(Component.noop)),
);

export type PickerEvent =
  | { readonly _tag: "Pressed"; readonly x: number; readonly y: number }
  | { readonly _tag: "Dragged"; readonly x: number; readonly y: number }
  | { readonly _tag: "Released" };

// Follows a drag on the screenshot and reports where the pointer is, as shares of the image.
// It captures the pointer, so a drag that leaves the image still ends.
export const TrackPicker = Mount.makeStream("TrackPicker", {}, (node: HTMLElement) =>
  Stream.callback<PickerEvent>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const share = (event: PointerEvent) => {
          const box = node.getBoundingClientRect();
          const clamp = (value: number) => Math.min(1, Math.max(0, value));
          return {
            x: clamp((event.clientX - box.left) / box.width),
            y: clamp((event.clientY - box.top) / box.height),
          };
        };
        let pressed = false;
        const down = (event: PointerEvent) => {
          event.preventDefault();
          // A pointer the browser no longer knows cannot be captured; the drag still works inside.
          try {
            node.setPointerCapture(event.pointerId);
          } catch {}
          pressed = true;
          Queue.offerUnsafe(queue, { _tag: "Pressed", ...share(event) });
        };
        const move = (event: PointerEvent) => {
          if (pressed) Queue.offerUnsafe(queue, { _tag: "Dragged", ...share(event) });
        };
        const up = () => {
          if (!pressed) return;
          pressed = false;
          Queue.offerUnsafe(queue, { _tag: "Released" });
        };
        node.addEventListener("pointerdown", down);
        node.addEventListener("pointermove", move);
        node.addEventListener("pointerup", up);
        node.addEventListener("pointercancel", up);
        return () => {
          node.removeEventListener("pointerdown", down);
          node.removeEventListener("pointermove", move);
          node.removeEventListener("pointerup", up);
          node.removeEventListener("pointercancel", up);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

// Shows the frame the recording starts from, and reports its length once it is loaded. A new
// `from` moves the frame; a new file loads and reports again.
export const ShowClipFrame = Mount.makeStream(
  "ShowClipFrame",
  { args: { from: Schema.Number } },
  (video: HTMLVideoElement, args, changes) =>
    Stream.callback<number>((queue) =>
      Effect.gen(function* () {
        let from = args.from;
        const show = () => {
          if (video.readyState >= 1) video.currentTime = from;
        };
        const loaded = () => {
          Queue.offerUnsafe(queue, video.duration);
          show();
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => video.addEventListener("loadedmetadata", loaded)),
          () => Effect.sync(() => video.removeEventListener("loadedmetadata", loaded)),
        );
        if (video.readyState >= 1) loaded();
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            from = next.from;
            show();
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);
