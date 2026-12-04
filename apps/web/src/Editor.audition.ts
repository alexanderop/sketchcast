// Listening to a part, or to one version of the selected sentence, and opening the teleprompter.
import { EditorDef } from "./Editor.def.ts";
import { selectedSceneOf, chosenLineOf } from "./Editor.logic.ts";
import { changedScene, auditionVersion, endedClip, listen, record } from "./Editor.steps.ts";

export const auditionUpdate = {
  EndedClip: EditorDef.update("EndedClip", ($) => endedClip($)),
  RequestedListenOutlinePart: EditorDef.update("RequestedListenOutlinePart", ($, { part }) =>
    listen($, part),
  ),
  ClickedAudition: EditorDef.update("ClickedAudition", ($, { source }) => {
    const line = chosenLineOf($.model);
    return line === undefined ? $ : auditionVersion($, line.index, source);
  }),
  RequestedRecordOutlinePart: EditorDef.update("RequestedRecordOutlinePart", ($, { part }) =>
    record($, part),
  ),
  ToggledSentenceSilence: EditorDef.update("ToggledSentenceSilence", ($) => {
    const line = chosenLineOf($.model);
    const scene = selectedSceneOf($.model);
    if (!scene || !line || line.scene !== $.model.selectedScene) return $;
    const index = $.model.state?.lines
      .filter((other) => other.scene === line.scene)
      .findIndex((other) => other.index === line.index);
    return changedScene(
      $,
      scene.steps
        ? {
            ...scene,
            steps: scene.steps.map((step, i) =>
              i === index ? { ...step, silent: !step["silent"] } : step,
            ),
          }
        : { ...scene, silent: !scene["silent"] },
    );
  }),
  ClickedRecordAgain: EditorDef.update("ClickedRecordAgain", ($) => {
    const line = chosenLineOf($.model);
    return line === undefined ? $ : record($, line.part);
  }),
};
