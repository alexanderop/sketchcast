// The left panel (the script as a list of scenes), the middle one (the picture), the three edges
// between the panels and the docked timeline.
import { clock60, counted } from "./App.logic.ts";
import { DropOverlay } from "./DropOverlay.ts";
import { QuickInput, EditorDef, EditorMessage, type EditorModel } from "./Editor.def.ts";
import {
  timelineKey,
  actionsOfModel,
  auditioningOf,
  isBusy,
  keysActive,
  notesOf,
  partsOf,
  previewRange,
  playingPartOf,
  scenesOf,
  sceneIndexAt,
  selectedSceneOf,
  tallOf,
  toFixOf,
  voiceSignature,
} from "./Editor.logic.ts";
import { groupsOf } from "./Media.logic.ts";
import { Monitor } from "./Monitor.ts";
import { Outline } from "./Outline.ts";
import { regionAttrs } from "./regions.logic.ts";
import { Resizer } from "./Resizer.ts";
import { INSPECTOR, SCENE_LIST, TIMELINE } from "./Resizer.logic.ts";
import { Shortcuts } from "./Shortcuts.ts";
import { Timeline } from "./Timeline.ts";
import { VideoSettings } from "./VideoSettings.ts";
import type { DraftVideo } from "./domain/Draft.ts";
import type { VideoState } from "./domain/State.ts";
import { Tip } from "./ui/Tip.ts";
import * as UI from "./ui/Controls.ts";
import * as Layout from "./ui/Layout.ts";

export const scriptPanel = EditorDef.fragment(
  (h, model: EditorModel, state: VideoState, draft: DraftVideo) => {
    const notes = notesOf(model);
    const tips = notes.video.filter((note) => note.kind === "tip").map((note) => note.text);
    const toFix = toFixOf(model);
    const recorded = state.lines.filter((line) => line.source === "recorded").length;
    const busy = isBusy(model);
    const voices = model.program?.clips.filter((clip) => clip.kind === "voice");
    const voice = voices?.findLast(
      (clip) => clip.start <= model.time && model.time < clip.start + clip.length,
    );
    const line =
      voice?.line !== undefined
        ? state.lines[voice.line]
        : state.lines.findLast(
            (line) => line.start <= model.time && model.time < line.start + line.seconds,
          );
    const word =
      voice &&
      line?.words?.findLast((word) => voice.start + word.at / (voice.rate || 1) <= model.time);
    return Layout.Panel(h, "left")
      .attr("data-tour", model.hideScript ? undefined : "script")
      .attrs(regionAttrs("script"))
      .children(
        h.div.class("script-head").children(
          h.div.class("title-row").children(
            h.h1.attr("title", state.video.title).children(state.video.title),
            VideoSettings(h, {
              props: {
                draft,
                name: state.name,
                shots: state.shots,
                blocked: busy || model.problems.length > 0,
                thumbnail: model.thumbnail,
                short: model.short,
                open: model.settingsOpen,
              },
              onEmit: {
                RequestedOpen: () => EditorMessage.RequestedOpenVideoSettings(),
                RequestedClose: () => EditorMessage.RequestedCloseVideoSettings(),
                RequestedChange: ({ draft: next }) =>
                  EditorMessage.RequestedChangeVideoSettings({ draft: next }),
                PickedMusic: ({ file }) => EditorMessage.ChoseVideoSettingsMusic({ file }),
                RequestedRemoveMusic: () => EditorMessage.RequestedRemoveMusicVideoSettings(),
                RequestedThumbnail: () => EditorMessage.RequestedThumbnailVideoSettings(),
                RequestedShort: ({ part }) => EditorMessage.RequestedShortVideoSettings({ part }),
              },
            }),
          ),
          h.div.class("meta-row").children(
            h.span
              .class("meta")
              .children(
                `${scenesOf(draft).length} scenes · ${clock60(model.program?.total ?? state.total)}`,
              ),
            h.span
              .class("segments")
              .attr("title", `Your voice in ${recorded} of ${state.lines.length} sentences`)
              .attr("aria-hidden", "true")
              .children(
                state.lines.map((line) =>
                  h.span
                    .key(String(line.index))
                    .class(line.source)
                    .style({ flexGrow: String(Math.max(line.seconds, 1)) }),
                ),
              ),
          ),
        ),
        Layout.ScrollArea(h, "list")
          .attrs({ role: "region", "aria-label": "Script scenes" })
          .children(
            (tips.length > 0 || toFix.count > 0) &&
              h.div.class("advice-row").children(
                tips.length > 0 &&
                  h.details
                    .class("advice")
                    .children(
                      h.summary(counted(tips.length, "tip")),
                      h.ul(tips.map((tip) => h.li.key(tip).children(tip))),
                    ),
                toFix.count > 0 &&
                  h.button
                    .class("to-fix", toFix.kind)
                    .attr(
                      "title",
                      `Select the next scene with a problem or a tip (${counted(toFix.count, "scene")} marked)`,
                    )
                    .on("click", EditorMessage.ClickedNextToFix())
                    .children(
                      `${counted(toFix.count, "scene")} to fix`,
                      h.span.attr("aria-hidden", "true").children(" ›"),
                    ),
              ),
            model.workspace === "script" &&
              h.p
                .class("writing-help")
                .children(
                  "Click text to edit. For timed narration, click a word to seek or ✎ to edit. Enter splits unrecorded steps.",
                ),
            Outline(h, {
              props: {
                state,
                parts: partsOf(model),
                selected: model.selectedScene,
                busy,
                agentWorking: model.drafting.agentWorking,
                playingPart: playingPartOf(model),
                writing: model.workspace === "script",
                voiceClips: voices,
                wordTime: word && voice ? voice.start + word.at / (voice.rate || 1) : undefined,
                activeLine: model.playing ? line?.index : undefined,
                notes: notes.scenes,
              },
              onEmit: {
                RequestedMoveSentence: ({ _tag: _, ...move }) =>
                  EditorMessage.MovedOutlineSentence(move),
                RequestedMergeSentence: ({ _tag: _, ...merge }) =>
                  EditorMessage.MergedOutlineSentence(merge),
                RequestedWord: ({ line, time }) => EditorMessage.SoughtWord({ line, time }),
                RequestedPlaySentence: ({ line }) => EditorMessage.PlayedSentence({ line }),
                RequestedSelect: ({ scene }) =>
                  EditorMessage.SelectedOutlineScene({ index: scene }),
                RequestedAddScene: ({ part, at, kind }) =>
                  EditorMessage.RequestedAddOutlineScene({ part, at, kind }),
                RequestedRemoveScene: ({ scene }) =>
                  EditorMessage.RequestedRemoveOutlineScene({ index: scene }),
                RequestedMoveScene: ({ scene, by }) =>
                  EditorMessage.RequestedMoveOutlineScene({ index: scene, by }),
                RequestedCopyScene: ({ scene }) =>
                  EditorMessage.RequestedCopyOutlineScene({ index: scene }),
                RequestedAddPart: ({ after }) =>
                  EditorMessage.RequestedAddOutlinePart(after === undefined ? {} : { after }),
                RequestedRenamePart: ({ part, name }) =>
                  EditorMessage.RenamedOutlinePart({ part, name }),
                RequestedEditSentence: ({ scene, sentence, text }) =>
                  EditorMessage.EditedOutlineSentence({ scene, sentence, text }),
                RequestedRemovePart: ({ part }) =>
                  EditorMessage.RequestedRemoveOutlinePart({ part }),
                RequestedRecord: ({ part }) => EditorMessage.RequestedRecordOutlinePart({ part }),
                RequestedListen: ({ part }) => EditorMessage.RequestedListenOutlinePart({ part }),
                Chose: ({ does }) => EditorMessage.ChoseOutlineMenu({ does }),
              },
            }),
          ),
      );
  },
);

const shapeTip = EditorDef.fragment(
  (h, model: EditorModel, tall: boolean, text: string, label: string) => {
    const key = tall ? "tall" : "wide";
    const on = tallOf(model) === tall;
    return Tip(
      h,
      UI.Segment(h, on)
        .on("click", tall ? EditorMessage.ClickedTall() : EditorMessage.ClickedWide())
        .children(label),
      {
        key,
        text,
        describes: true,
        open: model.tip === key,
        onRequestedOpen: EditorMessage.RequestedOpenTip({ key }),
        onRequestedClose: EditorMessage.RequestedCloseTip({ key }),
      },
    );
  },
);

export const picturePanel = EditorDef.fragment(
  (h, model: EditorModel, state: VideoState, draft: DraftVideo) => {
    const scene = selectedSceneOf(model);
    const showing = model.playing
      ? Math.max(0, sceneIndexAt(model.program, model.time))
      : model.selectedScene;
    const duration = model.program?.scenes[showing]?.duration;
    return Layout.Panel(h, "middle")
      .attr("data-tour", "picture")
      .attrs(regionAttrs("picture"))
      .children(
        Layout.PanelHeader(h).children(
          h.button
            .class("panel-switch")
            .attr("aria-label", "Script panel")
            .attr("data-tour", model.hideScript ? "script" : undefined)
            .attr("title", "Toggle script")
            .attr("aria-pressed", String(!model.hideScript))
            .on("click", EditorMessage.ToggledScript())
            .children("Script"),
          // A video made in one shape only has nothing to switch to.
          draft.format === undefined
            ? UI.SegmentedControl(h, "Shape of the picture")
                .class("shape")
                .children(
                  shapeTip(h, model, false, "The wide video, as it renders", "16:9"),
                  shapeTip(
                    h,
                    model,
                    true,
                    "The same scenes, laid out as a vertical Short with captions",
                    "9:16 Short",
                  ),
                )
            : h.span
                .class("meta")
                .children(draft.format === "short" ? "9:16 Short only" : "16:9 only"),
          h.span
            .class("scene-position")
            .attr("title", "↑ Previous scene · ↓ Next scene")
            .children(
              `Scene ${showing + 1} of ${scenesOf(draft).length}${duration === undefined ? "" : ` · ${duration.toFixed(1)}s`}`,
            ),
          h.span.class("grow"),
          h.button
            .class("panel-switch", "focus-toggle")
            .attr("title", "Focus mode (F)")
            .attr("aria-label", "Focus mode")
            .on("click", EditorMessage.PressedShortcut({ id: "focusMode" }))
            .children("⛶"),
          UI.Select(h)
            .class("timeline-picker")
            .attr("aria-label", "Timeline size")
            .value(model.timelineView)
            .on("change", ({ value }) =>
              EditorMessage.ChoseTimelineView({
                view: value === "expanded" || value === "collapsed" ? value : "compact",
              }),
            )
            .children(
              h.option.attr("value", "collapsed").children("Scrubber"),
              h.option.attr("value", "compact").children("Compact timeline"),
              h.option.attr("value", "expanded").children("Full timeline"),
            ),
          h.button
            .class("panel-switch")
            .attr("aria-label", "Inspector panel")
            .attr("data-tour", "edit")
            .attr("title", "Inspector, transitions, media and Claude")
            .attr("aria-pressed", String(!model.hideInspector))
            .on("click", EditorMessage.ToggledInspector())
            .children("Inspector"),
          Shortcuts(h, {
            props: { actions: actionsOfModel(model), open: model.shortcutsOpen },
            onEmit: {
              RequestedOpen: () => EditorMessage.RequestedOpenShortcuts(),
              RequestedClose: () => EditorMessage.RequestedCloseShortcuts(),
              RequestedTour: () => EditorMessage.RequestedTourShortcuts(),
            },
          }),
        ),
        model.focusMode &&
          h.button
            .class("leave-focus", "panel-switch")
            .attr("aria-label", "Exit focus mode")
            .on("click", EditorMessage.PressedShortcut({ id: "focusMode" }))
            .children("Exit focus · F"),
        model.quickPrompt !== null &&
          h.form
            .class("quick-prompt")
            .on("submit", EditorMessage.SentQuickPrompt())
            .children(
              h.label.children(
                `Scene ${model.selectedScene + 1}${model.picked?.edit ? ` · ${model.picked.edit}` : ""}`,
                UI.Input(h)
                  .ref(QuickInput)
                  .attr("aria-label", "Ask about selection")
                  .attr("placeholder", "What would you like to change?")
                  .value(model.quickPrompt)
                  .on("input", ({ value }) => EditorMessage.ChangedQuickPrompt({ text: value }))
                  .on("keydown", ({ key }) =>
                    key === "Escape" ? EditorMessage.ClosedQuickPrompt() : undefined,
                  ),
              ),
              UI.Button(h)
                .attr("type", "submit")
                .disabled(!model.quickPrompt.trim() || model.drafting.agentWorking)
                .children("Suggest"),
              UI.Button(h)
                .attr("type", "button")
                .attr("aria-label", "Cancel suggestion")
                .on("click", EditorMessage.ClosedQuickPrompt())
                .children("×"),
            ),
        Monitor(h, {
          props: {
            name: state.name,
            focusMode: model.focusMode,
            replayScope: model.selectedLine === null ? "scene" : "sentence",
            canReplay: previewRange(model) !== undefined,
            looping: model.preview === "loop",
            pictures:
              groupsOf(state)
                .find((group) => group.kind === "picture")
                ?.files.map((file) => file.path) ?? [],
            video: draft,
            time: model.time,
            playing: model.playing,
            ...(model.preview === "off"
              ? {}
              : { range: previewRange(model), repeat: model.preview === "loop" }),
            selectedScene: model.selectedScene,
            tall: tallOf(model),
            voice: voiceSignature(state),
            ...(model.picked === null ? {} : { picked: model.picked }),
            ...(model.flash === null ? {} : { flash: model.flash }),
            keys: keysActive(model),
            initialGuides: h.props.initialPreferences.guides,
            initialSnap: h.props.initialPreferences.snap,
          },
          onEmit: {
            Built: ({ program }) => EditorMessage.BuiltMonitorProgram({ program }),
            Advanced: ({ time }) => EditorMessage.AdvancedMonitor({ time }),
            ReachedEnd: () => EditorMessage.ReachedMonitorEnd(),
            RequestedReplay: () => EditorMessage.ClickedReplay(),
            RequestedLoop: () => EditorMessage.ClickedLoop(),
            RequestedToggle: () => EditorMessage.RequestedToggleMonitor(),
            RequestedStep: ({ frames }) => EditorMessage.RequestedStepMonitor({ frames }),
            RequestedJump: ({ by }) => EditorMessage.RequestedJumpMonitor({ by }),
            RequestedSeek: ({ time }) => EditorMessage.RequestedSeekMonitor({ time }),
            Picked: ({ _tag: _, ...hit }) => EditorMessage.PickedMonitorTarget(hit),
            RequestedChange: ({ video }) => EditorMessage.RequestedChangeMonitor({ video }),
            RequestedTransitions: () => EditorMessage.ClickedTransitionsTab(),
            RequestedChat: () => EditorMessage.PressedShortcut({ id: "quickAsk" }),
            RequestedMediaTab: () => EditorMessage.RequestedMediaTabMonitor(),
          },
        }),
        DropOverlay(h, {
          props: {
            ...(scene === undefined ? {} : { sceneType: scene.type }),
            scene: model.selectedScene + 1,
          },
          onEmit: {
            Chose: ({ file }) => EditorMessage.ChoseDropFile({ file }),
            Rejected: ({ reason }) => EditorMessage.RejectedDropFile({ reason }),
          },
        }),
      );
  },
);

// The edges between the panels. Each one remembers its size itself.
export const edges = EditorDef.fragment((h, model: EditorModel) => [
  Resizer(h, {
    key: "sceneList",
    props: {
      label: "Resize the scene list",
      orientation: "vertical",
      limits: SCENE_LIST,
      grows: 1,
      size: model.sceneListWidth,
      preference: "sceneListWidth",
    },
    onEmit: { RequestedSize: ({ size }) => EditorMessage.RequestedSizeSceneList({ size }) },
  }),
  Resizer(h, {
    key: "inspector",
    props: {
      label: "Resize the inspector",
      orientation: "vertical",
      limits: INSPECTOR,
      grows: -1,
      size: model.inspectorWidth,
      preference: "inspectorWidth",
    },
    onEmit: { RequestedSize: ({ size }) => EditorMessage.RequestedSizeInspector({ size }) },
  }),
  Resizer(h, {
    key: "timeline",
    props: {
      label: "Resize the timeline",
      orientation: "horizontal",
      limits: TIMELINE,
      grows: -1,
      size: model[timelineKey(model)],
      preference: timelineKey(model),
    },
    onEmit: { RequestedSize: ({ size }) => EditorMessage.RequestedSizeTimeline({ size }) },
  }),
]);

// The timeline sits in a box of its own, so the tour can point at it.
export const dock = EditorDef.fragment(
  (h, model: EditorModel, state: VideoState, draft: DraftVideo) => {
    const notes = notesOf(model);
    return (
      h.div
        .class("dock")
        .attr("data-tour", "timeline")
        // The timeline names its own region.
        .attr("data-region", "timeline")
        .children(
          Timeline(h, {
            key: state.name,
            props: {
              state,
              ...(model.program === null ? {} : { program: model.program }),
              scenes: scenesOf(draft),
              peaks: model.peaks,
              ...(model.selectedLine === null ? {} : { selectedLine: model.selectedLine }),
              selectedScene: model.selectedScene,
              notes: notes.scenes,
              parts: partsOf(model),
              busy: isBusy(model),
              agentWorking: model.drafting.agentWorking,
              auditioning: auditioningOf(model),
              playingPart: playingPartOf(model),
              time: model.time,
              playing: model.playing,
              tall: tallOf(model),
              density: model.focusMode ? "collapsed" : model.timelineView,
              initialZoom: model.zoom,
              ...(model.picked?.edit === undefined ? {} : { picked: model.picked.edit }),
              initialItemsOpen: h.props.initialPreferences.itemsOpen,
            },
            onEmit: {
              Zoomed: ({ zoom }) => EditorMessage.ZoomedTimeline({ zoom }),
              RequestedSeek: ({ seconds }) =>
                EditorMessage.RequestedSeekTimeline({ time: seconds }),
              RequestedHelp: () => EditorMessage.RequestedOpenShortcuts(),
              RequestedExpand: () => EditorMessage.ChoseTimelineView({ view: "expanded" }),
              RequestedSelectScene: ({ scene }) =>
                EditorMessage.SelectedTimelineScene({ index: scene }),
              RequestedSelectLine: ({ line }) => EditorMessage.SelectedTimelineLine({ line }),
              RequestedReorder: ({ from, before }) =>
                EditorMessage.RequestedPlaceTimelineScene({ from, before }),
              RequestedRemoveScene: ({ scene }) =>
                EditorMessage.RequestedRemoveTimelineScene({ index: scene }),
              ChoseMenuItem: ({ does }) => EditorMessage.ChoseTimelineMenu({ does }),
              RequestedMoveTiming: ({ _tag: _, ...timing }) =>
                EditorMessage.RequestedMoveTimingTimeline(timing),
              RequestedRemoveMove: ({ _tag: _, ...move }) =>
                EditorMessage.RequestedRemoveMoveTimeline(move),
              RequestedTransition: ({ scene, into }) =>
                EditorMessage.RequestedTransitionTimeline({ scene, into }),
              RequestedPick: ({ place }) => EditorMessage.RequestedPickTimeline({ place }),
              RequestedChangeScene: ({ scene, data }) =>
                EditorMessage.RequestedChangeSceneTimeline({ scene, data }),
            },
          }),
        )
    );
  },
);
