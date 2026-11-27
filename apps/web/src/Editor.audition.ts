// Listening to a part, or to one version of the selected sentence, and opening the teleprompter.
import { EditorDef } from "./Editor.def.ts";
import { chosenLineOf } from "./Editor.logic.ts";
import { auditionVersion, endedClip, listen, record } from "./Editor.steps.ts";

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
  ClickedRecordAgain: EditorDef.update("ClickedRecordAgain", ($) => {
    const line = chosenLineOf($.model);
    return line === undefined ? $ : record($, line.part);
  }),
};
