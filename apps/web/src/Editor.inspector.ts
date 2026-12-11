// The right panel: what the agent is making and what waits for you, then the inspector (the voice
// of the chosen sentence and the form of the selected scene) or the chat. Both stay mounted and
// the hidden one is only hidden, so a running agent and the scroll positions survive a switch.
import { Component, Mount } from "@effect/ui";
import * as Effect from "effect/Effect";

import { SCENE_ACTIONS } from "./aiRequests.ts";
import { Chat } from "./Chat.ts";
import {
  EditorDef,
  EditorMessage,
  type EditorModel,
  type Tab,
  TABS,
  TabButton,
} from "./Editor.def.ts";
import {
  STAGES,
  activeStage,
  auditioningOf,
  canDraftFromBrief,
  chosenLineOf,
  isBusy,
  notesOf,
  partsOf,
  sceneMarkOf,
  scenesOf,
  selectedSceneOf,
} from "./Editor.logic.ts";
import { Layers } from "./Layers.ts";
import { Media } from "./Media.ts";
import { timingOf } from "./Layers.logic.ts";
import { takesMoves } from "./Place.logic.ts";
import { KEYMAP } from "./keys.logic.ts";
import { regionAttrs } from "./regions.logic.ts";
import { INSPECTOR } from "./Resizer.logic.ts";
import { stepAt } from "./Monitor.logic.ts";
import { SceneForm } from "./SceneForm.ts";
import { Transitions } from "./Transitions.ts";
import type { SceneData } from "./domain/Draft.ts";
import type { LineState, VideoState } from "./domain/State.ts";
import { rovedTo } from "./ui/Roving.logic.ts";

// The notes sit at the top right of the picture, so they follow the inspector's real width, which
// is less than the chosen one in a narrow window.
const TrackInspectorWidth = Mount.make("TrackInspectorWidth", {}, (node: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const root = node.ownerDocument.documentElement;
      const observer = new ResizeObserver(([entry]) =>
        root.style.setProperty(
          "--inspector",
          `${Math.round(entry?.borderBoxSize[0]?.inlineSize ?? INSPECTOR.initial)}px`,
        ),
      );
      observer.observe(node);
      return observer;
    }),
    (observer) => Effect.sync(() => observer.disconnect()),
  ).pipe(Effect.andThen(Effect.never), Effect.as(Component.noop)),
);

// What the agent is making, and what waits for you: one row, empty when nothing.
const bars = EditorDef.fragment((h, model: EditorModel) => {
  const drafting = model.drafting;
  const shown = activeStage(drafting);
  const busy = isBusy(model);
  return h.div.class("bars").children(
    shown !== undefined &&
      h.div
        .class("stages")
        .attr("role", "status")
        .attr("aria-label", "Making the video")
        .children(
          STAGES.map((each) =>
            h.span
              .key(each.value)
              .class("stage", each.value === shown && "on")
              .children(each.label),
          ),
          h.span.class("meta", "grow").children(drafting.stage?.note ?? ""),
        ),
    drafting.phase._tag === "Brainstorm"
      ? h.div.class("draft").children(
          h.p.children(
            h.strong("Brainstorm."),
            " Claude asks you questions in the chat about the story, the hook and what to show. Nothing is written yet. Answer as long as it helps, then:",
          ),
          h.div.class("row").children(
            h.button
              .class("btn", "solid")
              .disabled(!canDraftFromBrief(drafting) || busy)
              .attr(
                "title",
                drafting.agentWorking
                  ? "Wait until Claude has answered"
                  : "Claude saves the brief and writes the whole script from it",
              )
              .on("click", EditorMessage.ClickedDraftFromBrief())
              .children("Draft the video"),
          ),
        )
      : shown === undefined &&
          drafting.phase._tag === "Waiting" &&
          !drafting.agentWorking &&
          h.div
            .class("draft")
            .children(
              h.p.children(
                h.strong("This is a draft."),
                " It has no voice yet, and a draft from an idea has no real sources yet. Read it, change what you want, then:",
              ),
              h.div
                .class("row")
                .children(
                  h.button
                    .class("btn", "solid")
                    .disabled(busy)
                    .attr(
                      "title",
                      "Replaces what is still a placeholder with real sources and makes the AI voice. Takes several minutes.",
                    )
                    .on("click", EditorMessage.ClickedFirstVersion())
                    .children("Make the first version"),
                  h.button
                    .class("btn", "ghost")
                    .disabled(busy)
                    .on("click", EditorMessage.ClickedAnotherAngle())
                    .children("Try another angle"),
                ),
            ),
  );
});

// The voice of the sentence chosen on the timeline: your take, the AI draft, and which one plays.
const voicePanel = EditorDef.fragment((h, model: EditorModel, chosen: LineState) => {
  const busy = isBusy(model);
  const auditioning = auditioningOf(model);
  const part = partsOf(model)[chosen.part];
  const scene = selectedSceneOf(model);
  const offset =
    model.state?.lines
      .filter((line) => line.scene === chosen.scene)
      .findIndex((line) => line.index === chosen.index) ?? 0;
  const sentence = scene?.steps?.[offset] ?? scene;
  return h.div.class("voice").children(
    h.p.class("meta", "head").children(`Voice of sentence ${chosen.index + 1}`),
    h.p.class("said").children(chosen.say),
    chosen.recordedText !== undefined &&
      h.p.class("meta").children("The sentence was edited. Listen to your take to review it."),
    h.button
      .class("btn")
      .disabled(busy)
      .on("click", EditorMessage.ToggledSentenceSilence())
      .children(sentence?.["silent"] ? "Restore narration" : "Leave sentence silent"),
    h.div
      .class("version", chosen.source === "recorded" && "active", !chosen.hasRecorded && "missing")
      .children(
        h.strong.children(h.span.class("key", "you"), " Your recording"),
        chosen.hasRecorded
          ? [
              h.button
                .key("play")
                .class("btn")
                .on("click", EditorMessage.ClickedAudition({ source: "recorded" }))
                .children(auditioning === "recorded" ? "Stop" : "Play"),
              chosen.source !== "recorded"
                ? h.button
                    .key("use")
                    .class("btn", "accent")
                    .disabled(busy || sentence?.["silent"] === true)
                    .on("click", EditorMessage.ClickedUseVoice({ source: "recorded" }))
                    .children("Use this")
                : h.span.key("used").class("meta", "used").children("in the video"),
              h.button
                .key("delete")
                .class("btn", "ghost")
                .disabled(busy)
                .on("click", EditorMessage.ClickedRemoveTake())
                .children("Delete"),
            ]
          : h.span.class("meta").children("not recorded yet"),
      ),
    !model.state?.video.manual &&
      h.div
        .class("version", chosen.source === "ai" && "active", !chosen.hasAi && "missing")
        .children(
          h.strong.children(h.span.class("key", "ai"), " AI draft"),
          chosen.hasAi &&
            h.button
              .class("btn")
              .on("click", EditorMessage.ClickedAudition({ source: "ai" }))
              .children(auditioning === "ai" ? "Stop" : "Play"),
          chosen.source !== "ai"
            ? h.button
                .class("btn", "accent")
                .disabled(busy || sentence?.["silent"] === true)
                .on("click", EditorMessage.ClickedUseVoice({ source: "ai" }))
                .children(chosen.hasAi ? "Use this" : "Generate and use")
            : h.span.class("meta", "used").children("in the video"),
        ),
    h.div.class("row").children(
      h.button
        .class("btn", "accent")
        .disabled(busy)
        .on("click", EditorMessage.ClickedRecordAgain())
        .children(`Record part ${chosen.part + 1} again`),
      !model.state?.video.manual &&
        part !== undefined &&
        part.recorded > 0 &&
        h.button
          .class("btn", "ghost")
          .disabled(busy)
          .on("click", EditorMessage.ClickedPartBackToAi())
          .children("Part back to AI"),
    ),
  );
});

// The chips that ask Claude about the selected scene. They sit in the scene form, which places
// them; `data-c` gives them a stylesheet of their own there (`Editor.css`).
const askChips = EditorDef.fragment((h, model: EditorModel, scene: SceneData) => {
  const mark = sceneMarkOf(model);
  const blocked = model.drafting.agentWorking || isBusy(model);
  return h.div
    .attr("data-c", "SceneAsk")
    .class("ask")
    .attr("role", "group")
    .attr("aria-label", "Ask Claude about this scene")
    .children(
      h.span
        .class("claude")
        .attr("title", "Each one asks Claude about this scene")
        .attr("aria-hidden", "true")
        .children("✦"),
      SCENE_ACTIONS.filter((action) => action.fits(scene)).map((action) => {
        const waits = action.needsNotes === true && mark === undefined;
        return h.button
          .key(action.label)
          .attr("type", "button")
          .class("ask-chip", action.needsNotes === true && mark?.kind)
          .attr(
            "title",
            waits
              ? "Nothing to fix: the check and the critic say nothing about this scene"
              : `${action.title} (asks Claude)`,
          )
          .disabled(blocked || waits)
          .on("click", EditorMessage.ClickedSceneAction({ label: action.label }))
          .children(
            action.label,
            action.needsNotes === true &&
              mark !== undefined &&
              h.span.class("count").children(String(mark.count)),
          );
      }),
    );
});

// The layers list of a blocks scene or a canvas, at the top of its form and of the transitions.
const layersList = EditorDef.fragment((h, model: EditorModel, scene: SceneData, key: string) => {
  if (!takesMoves(scene)) return null;
  const timing = timingOf(model.program, scenesOf(model.draft), model.selectedScene);
  return Layers(h, {
    key,
    props: {
      scene,
      time: model.time,
      ...(timing === undefined ? {} : { timing }),
      ...(model.picked?.edit === undefined ? {} : { picked: model.picked.edit }),
    },
    onEmit: {
      Picked: ({ place }) => EditorMessage.PickedLayer({ place }),
      RequestedShow: ({ place, time }) => EditorMessage.RequestedShowLayer({ place, time }),
    },
  });
});

const chatContext = (model: EditorModel, scene: SceneData | undefined) =>
  scene === undefined
    ? {}
    : {
        context:
          `The owner has scene ${model.selectedScene + 1} (${scene.type}) selected in the editor.` +
          (model.picked?.scene === model.selectedScene && model.picked.edit
            ? ` Selected element: ${model.picked.edit}.`
            : ""),
      };

// One tab of the right panel. Only the open one is a stop of Tab: the arrows reach the others.
const tabButton = EditorDef.fragment((h, model: EditorModel, tab: Tab) =>
  h.button
    .ref(TabButton[tab])
    .class("tab", model.tab === tab && "on")
    .attrs({
      id: `tab-${tab}`,
      role: "tab",
      "aria-selected": String(model.tab === tab),
      "aria-controls": `tabpanel-${tab}`,
      tabindex: model.tab === tab ? "0" : "-1",
    }),
);

const tabPanelAttrs = (tab: Tab) => ({
  id: `tabpanel-${tab}`,
  role: "tabpanel",
  "aria-labelledby": `tab-${tab}`,
});

export const inspector = EditorDef.fragment((h, model: EditorModel, state: VideoState) => {
  const busy = isBusy(model);
  const agentWorking = model.drafting.agentWorking;
  const chosen = chosenLineOf(model);
  const scene = selectedSceneOf(model);
  const { seed, seedHeld } = model.drafting;
  const remembered = h.props.initialPreferences;
  return h.aside
    .class("panel", "right")
    .attrs(regionAttrs("panel"))
    .onMount(TrackInspectorWidth())
    .children(
      bars(h, model),
      h.div
        .class("tabs")
        .attrs({ role: "tablist", "aria-label": "Right panel" })
        // The arrows, Home and End open the tab they move to; the page's own keys wait.
        .on(
          "keydown",
          (pressed) => {
            const to = rovedTo(KEYMAP.tabs, pressed, TABS.indexOf(model.tab), TABS.length);
            const tab = to === undefined ? undefined : TABS[to];
            return tab === undefined ? undefined : EditorMessage.PressedTabsKey({ tab });
          },
          { preventDefault: true },
        )
        .children(
          tabButton(h, model, "edit")
            .on("click", EditorMessage.ClickedEditTab())
            .children("Inspector"),
          tabButton(h, model, "transitions")
            .on("click", EditorMessage.ClickedTransitionsTab())
            .children("Transitions"),
          tabButton(h, model, "media")
            .on("click", EditorMessage.ClickedMediaTab())
            .children("Media"),
          tabButton(h, model, "chat")
            .on("click", EditorMessage.ClickedChatTab())
            .children("Ask Claude", agentWorking && h.span.class("dot", "live")),
        ),
      h.div
        .class("scroll", "pad")
        .attr("hidden", model.tab === "edit" ? undefined : "")
        .attrs(tabPanelAttrs("edit"))
        .children(
          agentWorking &&
            h.p
              .class("lock")
              .children(
                "Claude is changing the script. Editing by hand is paused until it is done.",
              ),
          chosen !== undefined && voicePanel(h, model, chosen),
          scene !== undefined &&
            h.fieldset.disabled(agentWorking).children(
              SceneForm(h, {
                key: String(model.selectedScene),
                props: {
                  name: state.name,
                  scene,
                  index: model.selectedScene,
                  shots: state.shots,
                  clips: state.clips,
                  uploading: model.uploads > 0,
                  notes: notesOf(model).scenes[model.selectedScene] ?? [],
                  ...(model.picked === null ? {} : { picked: model.picked }),
                },
                onEmit: {
                  RequestedChange: ({ scene: next }) =>
                    EditorMessage.RequestedChangeSceneForm({ scene: next }),
                  RequestedUpload: ({ file }) => EditorMessage.ChoseSceneFormFile({ file }),
                  RejectedFile: ({ reason }) => EditorMessage.RejectedSceneFormFile({ reason }),
                },
                slots: {
                  actions: [askChips(h, model, scene)],
                  layers: [layersList(h, model, scene, `form-${model.selectedScene}`)],
                },
              }),
            ),
        ),
      h.div
        .class("scroll", "pad")
        .attr("hidden", model.tab === "transitions" ? undefined : "")
        .attrs(tabPanelAttrs("transitions"))
        .children(
          scene !== undefined &&
            model.draft !== null &&
            h.fieldset.disabled(agentWorking).children(
              layersList(h, model, scene, `transitions-${model.selectedScene}`),
              Transitions(h, {
                key: String(model.selectedScene),
                props: {
                  scene,
                  index: model.selectedScene,
                  step: stepAt(model.program, model.draft, model.selectedScene, model.time).step,
                  ...(model.picked?.edit === undefined ? {} : { picked: model.picked.edit }),
                },
                onEmit: {
                  RequestedChange: ({ scene: next }) =>
                    EditorMessage.RequestedChangeTransitions({ scene: next }),
                },
              }),
            ),
        ),
      h.div
        .class("scroll", "pad", "media")
        .attr("hidden", model.tab === "media" ? undefined : "")
        .attrs(tabPanelAttrs("media"))
        .children(
          // Mounted only while open, so the thumbnails load when they are looked at.
          model.tab === "media" &&
            h.fieldset.disabled(agentWorking).children(
              Media(h, {
                props: {
                  name: state.name,
                  ...(scene === undefined ? {} : { scene }),
                  shots: state.shots,
                  images: state.images,
                  clips: state.clips,
                  uploading: model.uploads > 0,
                },
                onEmit: {
                  RequestedChange: ({ scene: next }) =>
                    EditorMessage.RequestedChangeMedia({ scene: next }),
                  RequestedPick: ({ place }) => EditorMessage.RequestedPickMedia({ place }),
                  RequestedUpload: ({ file }) => EditorMessage.RequestedUploadMedia({ file }),
                  Rejected: ({ reason }) => EditorMessage.RejectedMedia({ reason }),
                },
              }),
            ),
        ),
      h.div
        .class("scroll", "chat")
        .attr("hidden", model.tab === "chat" ? undefined : "")
        .attrs(tabPanelAttrs("chat"))
        .children(
          Chat(h, {
            props: {
              name: state.name,
              canUndo: state.history.undo > 0,
              busy,
              ...chatContext(model, scene),
              ...(seed === null || seedHeld ? {} : { seed }),
              initialModel: remembered.chatModel,
              initialLevel: remembered.chatLevels[state.name] ?? "edit",
            },
            onEmit: {
              Updated: ({ state: next }) => EditorMessage.UpdatedChatVideo({ state: next }),
              Changed: () => EditorMessage.ChangedChatScript(),
              Started: () => EditorMessage.StartedChatAgent(),
              Settled: () => EditorMessage.SettledChatAgent(),
              Cleared: () => EditorMessage.ClearedChat(),
            },
          }),
        ),
    );
});
