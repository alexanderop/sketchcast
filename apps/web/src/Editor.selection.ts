// The selected scene, sentence and field, the tabs, and the edits to scenes and parts.
import { Component } from "@effect/ui";
import { HtmlCommand } from "@effect/ui/html";

import { blockStepsOf, removeMove } from "./BlocksForm.logic.ts";
import { RevealMove } from "./Editor.commands.ts";
import { replaceSceneAt, updateSceneAt } from "./domain/Draft.ts";
import { EditorDef, TabButton } from "./Editor.def.ts";
import { scenesOf } from "./Editor.logic.ts";
import { altClicked, cannotHighlightNotice, glowTimeOf, toggledNotice } from "./Highlight.logic.ts";
import { stepAt } from "./Monitor.logic.ts";
import {
  act,
  addPart,
  addScene,
  changedDraft,
  changedScene,
  copyScene,
  moveScene,
  notify,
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
import { splitSentence, mergeSentence, moveSentence, withSentence } from "./Outline.logic.ts";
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
  ClickedChatTab: EditorDef.update("ClickedChatTab", ($) =>
    withTab($.evolve({ hideInspector: false }), "chat"),
  ),
  ClickedTransitionsTab: EditorDef.update("ClickedTransitionsTab", ($) =>
    withTab($.evolve({ hideInspector: false }), "transitions"),
  ),
  RequestedChangeTransitions: EditorDef.update("RequestedChangeTransitions", ($, { scene }) =>
    changedScene($, scene),
  ),
  ClickedMediaTab: EditorDef.update("ClickedMediaTab", ($) =>
    withTab($.evolve({ hideInspector: false }), "media"),
  ),
  RequestedMediaTabMonitor: EditorDef.update("RequestedMediaTabMonitor", ($) =>
    withTab($.evolve({ hideInspector: false }), "media"),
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
  // An ⌥-click on a line highlights it: the playhead goes where it glows, a note says in which
  // sentence, and its move comes into view in the inspector.
  PickedMonitorTarget: EditorDef.update("PickedMonitorTarget", ($, { _tag: _, alt, ...hit }) => {
    const next = pick($, hit);
    const { draft, program, time } = next.model;
    const target = scenesOf(draft)[hit.scene];
    if (!alt || target === undefined || draft === null) return next;
    const done = altClicked(target, hit, stepAt(program, draft, hit.scene, time).step);
    if (done._tag === "CannotHighlight")
      return notify(next, cannotHighlightNotice(done.kind, hit.scene));
    if (done._tag === "Nothing") return next;
    const edited = notify(
      changedDraft(next, replaceSceneAt(draft, hit.scene, done.scene)),
      toggledNotice(done, hit.scene),
    );
    if (done.id === undefined || done.step === undefined || !done.lit) return edited;
    const scenes = scenesOf(edited.model.draft);
    const glow = glowTimeOf(program, scenes, hit.scene, done.step, done.id);
    const index = blockStepsOf(done.scene)[done.step]?.moves?.findLastIndex(
      (move) => move.on === done.id && move.do === "highlight",
    );
    const shown = glow === undefined ? edited : seek(edited, glow);
    return index === undefined ? shown : shown.run(RevealMove.make({ step: done.step, index }));
  }),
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
  // A sentence typed in the script list: its scene is selected, and it changes as from the form.
  MovedOutlineSentence: EditorDef.update("MovedOutlineSentence", ($, { from, at, to, before }) => {
    const draft = $.model.draft;
    if (
      !draft ||
      $.model.state?.lines.some(
        (line) => (line.scene === from || line.scene === to) && line.hasRecorded,
      )
    )
      return $;
    const next = moveSentence(draft, from, at, to, before);
    return next === draft ? $ : changedDraft(selectScene($, to), next);
  }),
  MergedOutlineSentence: EditorDef.update(
    "MergedOutlineSentence",
    ($, { scene, sentence, text }) => {
      const data = scenesOf($.model.draft)[scene];
      return !data || $.model.state?.lines.some((line) => line.scene === scene && line.hasRecorded)
        ? $
        : changedScene(selectScene($, scene), mergeSentence(data, sentence, text));
    },
  ),
  EditedOutlineSentence: EditorDef.update(
    "EditedOutlineSentence",
    ($, { scene, sentence, text }) => {
      const data = scenesOf($.model.draft)[scene];
      if (data === undefined) return $;
      const selected = $.model.selectedScene === scene ? $ : selectScene($, scene);
      if (
        $.model.workspace === "script" &&
        data.steps &&
        text.includes("\n") &&
        !$.model.state?.lines.some((line) => line.scene === scene && line.hasRecorded)
      )
        return changedScene(selected, splitSentence(data, sentence, text));
      return changedScene(selected, withSentence(data, sentence, text));
    },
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
