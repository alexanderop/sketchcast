// Edit one scene by hand, every field with its limit. It never changes its `scene` prop: each edit
// emits `RequestedChange({ scene })` and the owner passes the new scene back. Key it by the scene's
// index. Pass `slots: { actions: [chips], layers: [list] }` as arrays: TypeScript 6 finds a bare
// element there "excessively deep". Needs no Layers: Camera provides its own.
import { BlocksForm } from "./BlocksForm.ts";
import { cutsFields } from "./SceneForm.cuts.ts";
import type { SceneData } from "./domain/Draft.ts";
import {
  PickField,
  SceneFormDef,
  SceneFormEvents,
  SceneFormMessage,
  type TextField,
} from "./SceneForm.def.ts";
import {
  codeFields,
  keywordField,
  cameraField,
  intoField,
  kickerField,
  sayField,
  statementField,
} from "./SceneForm.fields.ts";
import { setCamera, setInto } from "./Place.logic.ts";
import {
  addCut,
  addLine,
  addNode,
  addRow,
  addSketchStep,
  changeLineEnd,
  chooseVerdict,
  drawIn,
  removeCut,
  setCutFile,
  setCutText,
  filmedClip,
  regionBetween,
  removeLine,
  removeNode,
  removeSketchStep,
  renameNode,
  setFlag,
  setLineField,
  setNodeField,
  setStepSay,
  setText,
  setVerdictText,
  toggleFocusLine,
  trimClip,
} from "./SceneForm.logic.ts";
import { setField } from "./domain/Draft.ts";
import { clipFields, shotFields } from "./SceneForm.media.ts";
import { diagramFields, sketchFields } from "./SceneForm.sketch.ts";
import { labelOf } from "./scenes.ts";
import "./SceneForm.css";

export {
  PickField,
  SceneFormEvents,
  SceneFormProps,
  ShowClipFrame,
  TrackPicker,
} from "./SceneForm.def.ts";

const OPTIONAL: ReadonlySet<TextField> = new Set(["kicker", "label"]);

export const SceneForm = SceneFormDef.make({
  init: () => ({ filming: false, clipLength: 0, drag: null, region: null }),
  update: ($, message) => {
    const scene = $.props.scene;
    const change = (next: SceneData) => $.emit(SceneFormEvents.RequestedChange({ scene: next }));
    return SceneFormMessage.match(message, {
      UpdatedField: ({ field, value }) => change(setText(scene, field, value, OPTIONAL.has(field))),
      ClickedFocusLine: ({ line }) => change(toggleFocusLine(scene, line)),
      ClickedVerdictNone: () => change(chooseVerdict(scene, "none")),
      ClickedVerdictGood: () => change(chooseVerdict(scene, "ok")),
      ClickedVerdictBad: () => change(chooseVerdict(scene, "no")),
      UpdatedVerdictText: ({ value }) => change(setVerdictText(scene, value)),
      ClickedRemoveZoom: () => change(setField(scene, "focus", undefined)),
      PressedPicker: ({ x, y }) => $.evolve({ drag: { x, y }, region: null }),
      DraggedPicker: ({ x, y }) => {
        const drag = $.model.drag;
        if (drag === null) return $.model;
        const region = regionBetween(drag, { x, y });
        return region ? $.evolve({ region }) : $.model;
      },
      ReleasedPicker: () => {
        const region = $.model.region;
        const ended = $.evolve({ drag: null, region: null });
        return region
          ? ended.emit(SceneFormEvents.RequestedChange({ scene: setField(scene, "focus", region) }))
          : ended;
      },
      ChoseFileDrop: ({ file }) => $.emit(SceneFormEvents.RequestedUpload({ file })),
      RejectedFileDrop: ({ reason }) => $.emit(SceneFormEvents.RejectedFile({ reason })),
      ClickedCamera: () => $.evolve({ filming: (filming) => !filming }),
      // Filmed footage keeps its sound and becomes this scene's recording once it is uploaded.
      FilmedCamera: ({ file }) =>
        $.evolve({ filming: false })
          .emit(SceneFormEvents.RequestedChange({ scene: filmedClip(scene) }))
          .emit(SceneFormEvents.RequestedUpload({ file })),
      LoadedClip: ({ duration }) => $.evolve({ clipLength: duration }),
      MovedTrimmer: ({ value }) => change(trimClip(scene, Number(value))),
      ToggledSound: ({ checked }) => change(setFlag(scene, "sound", checked)),
      ChangedInto: ({ value }) => change(setInto(scene, value)),
      ChangedCamera: ({ value }) => change(setCamera(scene, value)),
      RequestedChangeBlocks: ({ scene: next }) => change(next),
      UpdatedNodeText: ({ id, value }) => change(setNodeField(scene, id, "text", value)),
      UpdatedNodeSub: ({ id, value }) => change(setNodeField(scene, id, "sub", value)),
      ChangedNodeId: ({ id, value }) => {
        const next = renameNode(scene, id, value);
        return next === scene ? $.model : change(next);
      },
      ToggledNodeBox: ({ id, checked }) => change(setNodeField(scene, id, "box", checked)),
      ToggledNodeAccent: ({ id, checked }) => change(setNodeField(scene, id, "accent", checked)),
      ClickedRemoveNode: ({ id }) => change(removeNode(scene, id)),
      ClickedAddNode: ({ row }) => change(addNode(scene, row)),
      ClickedAddRow: () => change(addRow(scene)),
      ChangedLineFrom: ({ index, value }) => change(changeLineEnd(scene, index, "from", value)),
      ChangedLineTo: ({ index, value }) => change(changeLineEnd(scene, index, "to", value)),
      UpdatedLineLabel: ({ index, value }) => change(setLineField(scene, index, "label", value)),
      ToggledLineArrow: ({ index, checked }) =>
        change(setLineField(scene, index, "arrow", checked)),
      ClickedRemoveLine: ({ index }) => change(removeLine(scene, index)),
      ClickedAddLine: () => {
        const next = addLine(scene);
        return next === scene ? $.model : change(next);
      },
      UpdatedStepSay: ({ step, value }) => change(setStepSay(scene, step, value)),
      ClickedDrawIn: ({ step, id }) => change(drawIn(scene, step, id)),
      ClickedRemoveStep: ({ step }) => change(removeSketchStep(scene, step)),
      ClickedAddStep: () => change(addSketchStep(scene)),
      UpdatedCutText: ({ index, field, value }) => change(setCutText(scene, index, field, value)),
      ChoseCutFile: ({ index, value }) => change(setCutFile(scene, index, value)),
      ClickedAddCut: () => change(addCut(scene, $.props.shots)),
      ClickedRemoveCut: ({ index }) => change(removeCut(scene, index)),
    });
  },
  view: (h, model) => {
    const { scene, picked } = h.props;
    const type = scene.type;
    const form = h.form.attr("data-c", "SceneForm").on("submit", () => undefined);
    // Only a pick that names a field has anything to bring into view.
    return (picked?.edit === undefined ? form : form.onMount(PickField(picked))).children(
      h.p.class("meta", "head").children(`Scene ${h.props.index + 1} · ${labelOf(type)}`),
      h.slots.actions,
      h.props.notes.map((note) =>
        h.p
          .key(note.kind + note.text)
          .class("note", note.kind)
          .children(note.text),
      ),
      type !== "sketch" &&
        type !== "diagram" &&
        type !== "blocks" &&
        type !== "canvas" &&
        sayField(h),
      type === "keyword" && keywordField(h),
      type === "statement" && statementField(h),
      (type === "keyword" || type === "statement") && kickerField(h),
      type === "code" && codeFields(h),
      type === "shot" && shotFields(h, model),
      type === "clip" && clipFields(h, model),
      type === "cuts" && cutsFields(h),
      (type === "blocks" || type === "canvas") && h.slots.layers,
      (type === "blocks" || type === "canvas") &&
        BlocksForm(h, {
          props: {
            scene,
            shots: h.props.shots,
            ...(picked?.edit === undefined ? {} : { picked: picked.edit }),
          },
          onEmit: {
            RequestedChange: ({ scene: next }) =>
              SceneFormMessage.RequestedChangeBlocks({ scene: next }),
          },
        }),
      type === "sketch" && sketchFields(h),
      type === "diagram" && diagramFields(h),
      // Nothing comes before the first scene, so it has nothing to come in from.
      h.props.index > 0 && intoField(h),
      type === "camera"
        ? h.p
            .class("meta")
            .children(
              "You fill the whole picture here. Film it in the teleprompter with Film me with the camera on; until then the scene shows a dashed frame.",
            )
        : cameraField(h),
    );
  },
});
