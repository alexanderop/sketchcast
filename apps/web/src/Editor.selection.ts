// The selected scene, sentence and field, the tabs, and the edits to scenes and parts.
import { Component } from "@effect/ui";
import { HtmlCommand } from "@effect/ui/html";

import { removeMove } from "./BlocksForm.logic.ts";
import { updateSceneAt } from "./domain/Draft.ts";
import { EditorDef, TabButton } from "./Editor.def.ts";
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
  seek,
  selectLine,
  selectNextToFix,
  selectScene,
  withTab,
} from "./Editor.steps.ts";
import { retimeMove, setInto, setMoveFor } from "./Place.logic.ts";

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
  PressedTabsKey: EditorDef.update("PressedTabsKey", ($, { tab }) =>
    withTab($, tab).run(HtmlCommand.focus(TabButton[tab], () => Component.noop)),
  ),
  ClickedChatTab: EditorDef.update("ClickedChatTab", ($) => withTab($, "chat")),
  ClickedTransitionsTab: EditorDef.update("ClickedTransitionsTab", ($) =>
    withTab($, "transitions"),
  ),
  RequestedChangeTransitions: EditorDef.update("RequestedChangeTransitions", ($, { scene }) =>
    changedScene($, scene),
  ),
  ClickedMediaTab: EditorDef.update("ClickedMediaTab", ($) => withTab($, "media")),
  RequestedMediaTabMonitor: EditorDef.update("RequestedMediaTabMonitor", ($) =>
    withTab($, "media"),
  ),
  RequestedChangeMedia: EditorDef.update("RequestedChangeMedia", ($, { scene }) =>
    changedScene($, scene),
  ),
  // The picture a click added is selected, and the cursor stays in the panel.
  RequestedPickMedia: EditorDef.update("RequestedPickMedia", ($, { place }) =>
    pick($, { scene: $.model.selectedScene, edit: place, quiet: true }),
  ),
  // Nothing comes before the first scene, so a card dropped on it does nothing.
  RequestedTransitionTimeline: EditorDef.update(
    "RequestedTransitionTimeline",
    ($, { scene, into }) =>
      $.model.draft === null || scene === 0
        ? $
        : changedDraft(
            $,
            updateSceneAt($.model.draft, scene, (target) =>
              setInto(target, into === "cut" ? "" : into),
            ),
          ),
  ),
  PickedMonitorTarget: EditorDef.update("PickedMonitorTarget", ($, { _tag: _, ...hit }) =>
    pick($, hit),
  ),
  RequestedChangeMonitor: EditorDef.update("RequestedChangeMonitor", ($, { video }) =>
    changedDraft($, video),
  ),
  RequestedMoveTimingTimeline: EditorDef.update(
    "RequestedMoveTimingTimeline",
    ($, { scene, step, index, after, length }) =>
      $.model.draft === null
        ? $
        : changedDraft(
            $,
            updateSceneAt($.model.draft, scene, (target) => {
              // A length is set first: a new moment may put the move at another index.
              const paced = length === undefined ? target : setMoveFor(target, step, index, length);
              return retimeMove(paced, step, index, after);
            }),
          ),
  ),
  RequestedRemoveMoveTimeline: EditorDef.update(
    "RequestedRemoveMoveTimeline",
    ($, { scene, step, index }) =>
      $.model.draft === null
        ? $
        : changedDraft(
            $,
            updateSceneAt($.model.draft, scene, (target) => removeMove(target, step, index)),
          ),
  ),
  // A bar works like a row of the layers list.
  RequestedPickTimeline: EditorDef.update("RequestedPickTimeline", ($, { place }) =>
    pick($, { scene: $.model.selectedScene, edit: place, quiet: true }),
  ),
  RequestedChangeSceneTimeline: EditorDef.update(
    "RequestedChangeSceneTimeline",
    ($, { scene, data }) =>
      $.model.draft === null
        ? $
        : changedDraft(
            $,
            updateSceneAt($.model.draft, scene, () => data),
          ),
  ),
  RequestedChangeSceneForm: EditorDef.update("RequestedChangeSceneForm", ($, { scene }) =>
    changedScene($, scene),
  ),
  // A row of the layers list works like a click on the thing: the cursor stays in the list.
  PickedLayer: EditorDef.update("PickedLayer", ($, { place }) =>
    pick($, { scene: $.model.selectedScene, edit: place, quiet: true }),
  ),
  // The picture stops there, so the thing stands still to be worked on.
  RequestedShowLayer: EditorDef.update("RequestedShowLayer", ($, { place, time }) =>
    pick(seek($.evolve({ playing: false }), time), {
      scene: $.model.selectedScene,
      edit: place,
      quiet: true,
    }),
  ),
  RequestedAddOutlineScene: EditorDef.update("RequestedAddOutlineScene", ($, { part, at, kind }) =>
    addScene($, part, at, kind),
  ),
  RequestedRemoveOutlineScene: EditorDef.update("RequestedRemoveOutlineScene", ($, { index }) =>
    removeScene($, index),
  ),
  RequestedRemoveTimelineScene: EditorDef.update("RequestedRemoveTimelineScene", ($, { index }) =>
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
