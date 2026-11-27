// The selected scene, sentence and field, the tabs, and the edits to scenes and parts.
import { EditorDef } from "./Editor.def.ts";
import {
  act,
  addPart,
  addScene,
  changedDraft,
  changedScene,
  copyScene,
  moveScene,
  pick,
  placeScene,
  removePart,
  removeScene,
  renamePart,
  selectLine,
  selectNextToFix,
  selectScene,
  withTab,
} from "./Editor.steps.ts";

export const selectionUpdate = {
  SelectedOutlineScene: EditorDef.update("SelectedOutlineScene", ($, { index }) =>
    selectScene($, index),
  ),
  SelectedTimelineScene: EditorDef.update("SelectedTimelineScene", ($, { index }) =>
    selectScene($, index),
  ),
  SelectedTimelineLine: EditorDef.update("SelectedTimelineLine", ($, { line }) =>
    selectLine($, line),
  ),
  ClickedNextToFix: EditorDef.update("ClickedNextToFix", ($) => selectNextToFix($)),
  ClickedEditTab: EditorDef.update("ClickedEditTab", ($) => withTab($, "edit")),
  ClickedChatTab: EditorDef.update("ClickedChatTab", ($) => withTab($, "chat")),
  PickedMonitorTarget: EditorDef.update("PickedMonitorTarget", ($, { _tag: _, ...hit }) =>
    pick($, hit),
  ),
  RequestedChangeMonitor: EditorDef.update("RequestedChangeMonitor", ($, { video }) =>
    changedDraft($, video),
  ),
  RequestedChangeSceneForm: EditorDef.update("RequestedChangeSceneForm", ($, { scene }) =>
    changedScene($, scene),
  ),
  RequestedAddOutlineScene: EditorDef.update("RequestedAddOutlineScene", ($, { part, at, kind }) =>
    addScene($, part, at, kind),
  ),
  RequestedRemoveOutlineScene: EditorDef.update("RequestedRemoveOutlineScene", ($, { index }) =>
    removeScene($, index),
  ),
  RequestedMoveOutlineScene: EditorDef.update("RequestedMoveOutlineScene", ($, { index, by }) =>
    moveScene($, index, by),
  ),
  RequestedCopyOutlineScene: EditorDef.update("RequestedCopyOutlineScene", ($, { index }) =>
    copyScene($, index),
  ),
  RequestedPlaceTimelineScene: EditorDef.update(
    "RequestedPlaceTimelineScene",
    ($, { from, before }) => placeScene($, from, before),
  ),
  RequestedAddOutlinePart: EditorDef.update("RequestedAddOutlinePart", ($, { after }) =>
    addPart($, after),
  ),
  RenamedOutlinePart: EditorDef.update("RenamedOutlinePart", ($, { part, name }) =>
    renamePart($, part, name),
  ),
  RequestedRemoveOutlinePart: EditorDef.update("RequestedRemoveOutlinePart", ($, { part }) =>
    removePart($, part),
  ),
  ChoseOutlineMenu: EditorDef.update("ChoseOutlineMenu", ($, { does }) => act($, does)),
  ChoseTimelineMenu: EditorDef.update("ChoseTimelineMenu", ($, { does }) => act($, does)),
};
