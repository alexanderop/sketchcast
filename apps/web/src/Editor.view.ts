// The editor's view: the header, the three panels over the docked timeline, and what opens over
// them. The panels are in `Editor.panels.ts` and `Editor.inspector.ts`.
import { Component, Mount, type View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { clock60 } from "./App.logic.ts";
import { keysOf } from "./actions.logic.ts";
import { EditorDef, EditorMessage, type EditorModel } from "./Editor.def.ts";
import { storyboard, motionPanel } from "./Director.ts";
import { inspector } from "./Editor.inspector.ts";
import {
  timelineKey,
  actionsOfModel,
  busyLabel,
  isBusy,
  isEmptyLibrary,
  isUnreachable,
  namesOf,
  notesOf,
  pickerOptionsOf,
  partsOf,
  renderedOpenOf,
  savedLabel,
  stepsOfModel,
  waitedOf,
} from "./Editor.logic.ts";
import { dock, edges, picturePanel, scriptPanel } from "./Editor.panels.ts";
import { Library } from "./Library.ts";
import { NewVideo } from "./NewVideo.ts";
import { Notices } from "./Notices.ts";
import { Palette } from "./Palette.ts";
import { regionAttrs } from "./regions.logic.ts";
import { INSPECTOR, MONITOR_MIN, SCENE_LIST } from "./Resizer.logic.ts";
import { Steps } from "./Steps.ts";
import { Teleprompter } from "./Teleprompter.ts";
import { Tour } from "./Tour.ts";
import { TOUR_STEPS } from "./Tour.logic.ts";
import { Empty } from "./ui/Empty.ts";
import { Kbd } from "./ui/Kbd.ts";
import { Modal } from "./ui/Modal.ts";
import { Tip, TipGroup } from "./ui/Tip.ts";
import "./Editor.css";
import { Icon } from "./ui/Icon.ts";

// The rendered video stops at once when its sheet closes; the sheet fades out before it goes.
const PauseWhenClosed = Mount.make(
  "PauseWhenClosed",
  { args: { open: Schema.Boolean } },
  (node: HTMLVideoElement, _args, changes) =>
    Stream.runForEach(changes, ({ open }) =>
      Effect.sync(() => {
        if (!open) node.pause();
      }),
    ).pipe(Effect.as(Component.noop)),
);

const headerTip = <B extends View.PartTarget<"button" | "a">>(
  h: Html.H<EditorMessage>,
  model: EditorModel,
  key: string,
  text: string,
  trigger: B,
  extra: { readonly kbds?: ReadonlyArray<string>; readonly describes?: boolean } = {},
) =>
  Tip(h, trigger, {
    key,
    text,
    ...extra,
    open: model.tip === key,
    onRequestedOpen: EditorMessage.RequestedOpenTip({ key }),
    onRequestedClose: EditorMessage.RequestedCloseTip({ key }),
  });

const header = EditorDef.fragment((h, model: EditorModel) => {
  const { state } = model;
  const busy = isBusy(model);
  const busyText = busyLabel(model.activity);
  const names = namesOf(h.queries.videos);
  const summaries = h.queries.summaries;
  const options = pickerOptionsOf(
    names,
    summaries._tag === "Success" ? summaries.value : [],
    state === null ? undefined : { name: state.name, title: state.video.title },
  );
  const steps = state === null ? [] : stepsOfModel(model);
  return h.header.attrs(regionAttrs("top")).children(
    h.button
      .attr("type", "button")
      .class("brand")
      .attr("aria-label", "All videos")
      .on("click", EditorMessage.ClickedLibrary())
      .children(Icon(h, "back"), "sketchcast"),
    h.select
      .attr("aria-label", "Video")
      .value(state?.name ?? names[0] ?? "")
      .disabled(busy)
      .on("change", ({ value }) => EditorMessage.ChangedVideoSelect({ name: value }))
      .children(
        options.map(({ name, label }) =>
          h.option.key(name).attr("value", name).attr("title", name).children(label),
        ),
      ),
    headerTip(
      h,
      model,
      "palette",
      "Go to a scene, or run a command",
      h.button
        .class("find")
        .attr("data-tour", "keys")
        .attr("aria-label", "Go to a scene, or run a command")
        .attr("aria-keyshortcuts", "Meta+K Control+K")
        .on("click", EditorMessage.ClickedPaletteButton())
        .children(h.span.class("wide").children("Go to"), Kbd(h, "meta"), Kbd(h, "k")),
    ),
    headerTip(
      h,
      model,
      "undo",
      model.undoHint ? "Undo " + model.undoHint : "Undo",
      h.button
        .class("btn", "ghost")
        .disabled(busy || (!state?.history.undo && model.saving._tag === "Saved"))
        .attr("aria-label", "Undo")
        .on("click", EditorMessage.ClickedUndo())
        .children(Icon(h, "undo"), h.span.class("word").children(" Undo")),
      { kbds: keysOf("undo") },
    ),
    headerTip(
      h,
      model,
      "redo",
      "Redo",
      h.button
        .class("btn", "ghost")
        .disabled(busy || !state?.history.redo)
        .attr("aria-label", "Redo")
        .on("click", EditorMessage.ClickedRedo())
        .children(Icon(h, "redo"), h.span.class("word").children(" Redo")),
      { kbds: keysOf("redo") },
    ),
    h.span
      .class("meta", "saved", model.problems.length > 0 && "bad")
      .children(state === null ? "" : savedLabel(model)),
    h.span.class("grow"),
    busyText !== "" &&
      h.span.class("meta", "working").children(`${busyText}… ${waitedOf(model.activity)} s`),
    state !== null &&
      h.select
        .class("workspace-picker")
        .attr("aria-label", "Workspace")
        .value(model.workspace)
        .on("change", ({ value }) =>
          EditorMessage.ChoseWorkspace({
            workspace:
              value === "storyboard" ||
              value === "script" ||
              value === "design" ||
              value === "timing"
                ? value
                : "studio",
          }),
        )
        .children(
          (["studio", "script", "design", "timing", "storyboard"] as const).map((name) =>
            h.option
              .key(name)
              .attr("value", name)
              .children(name.charAt(0).toUpperCase() + name.slice(1)),
          ),
        ),
    h.button
      .class("btn", "ghost", "more-actions")
      .attr("aria-label", "More video actions")
      .attr("title", "New video, review, voice and render")
      .attr("popovertarget", "video-actions")
      .children("•••"),
    h.div
      .attr("id", "video-actions")
      .attr("popover", "auto")
      .class("video-actions")
      .children(
        h.button
          .class("btn", "ghost")
          .attr("popovertarget", "video-actions")
          .attr("popovertargetaction", "hide")
          .disabled(busy)
          .on("click", EditorMessage.RequestedNewVideo())
          .children("New video"),
        h.button
          .class("btn", "ghost")
          .attr("popovertarget", "video-actions")
          .attr("popovertargetaction", "hide")
          .attr("title", "Claude looks at every scene and fixes what looks wrong")
          .disabled(busy || !state || model.drafting.agentWorking)
          .on("click", EditorMessage.ClickedReview())
          .children("Review with Claude"),
        steps
          .filter((step) => step.id === "voice" || step.id === "render")
          .map((step) =>
            h.button
              .key(step.id)
              .class("btn", "ghost")
              .attr("popovertarget", "video-actions")
              .attr("popovertargetaction", "hide")
              .attr("aria-label", [step.label, step.says].join(", "))
              .attr("title", step.action)
              .disabled(busy || step.blocked)
              .on("click", EditorMessage.ChoseStep({ id: step.id }))
              .children(step.label, h.span.class("meta").children(step.detail)),
          ),
      ),
    // In a box of its own, so the tour can point at it.
    state !== null &&
      h.div
        .class("steps")
        .attr("data-tour", "steps")
        .children(
          Steps(h, {
            props: {
              steps: steps.filter((step) => step.id === "record" || step.id === "export"),
              busy,
              compact: true,
            },
            onEmit: { Chose: ({ id }) => EditorMessage.ChoseStep({ id }) },
          }),
        ),
  );
});

// No video to open: the server is away, or the library is empty.
const nothing = EditorDef.fragment((h, unreachable: boolean) =>
  h.main.class("nothing").children(
    unreachable
      ? Empty(h, {
          title: "The editor's server is not answering",
          description: [
            "It is started with ",
            h.code("pnpm editor"),
            ". The editor connects again by itself.",
          ],
        })
      : Empty(h, {
          title: "No videos yet",
          description: "A video starts with an idea: a topic, a release or an article.",
          actions: [
            h.button
              .class("btn", "solid")
              .on("click", EditorMessage.RequestedNewVideo())
              .children("New video"),
          ],
        }),
  ),
);

// The rendered file, for a last look before you export.
const renderedSheet = EditorDef.fragment((h, model: EditorModel) => {
  const { state } = model;
  const open = renderedOpenOf(model);
  const busy = isBusy(model);
  return Modal(h, {
    key: "rendered",
    open,
    title: "Rendered video",
    header: false,
    panelClass: "sheet-panel",
    onRequestedClose: EditorMessage.RequestedCloseRendered(),
    children: [
      state !== null &&
        state.rendered > 0 &&
        h.div.class("sheet").children(
          h.div.class("sheet-head").children(
            h.strong("Rendered video"),
            state.file !== undefined &&
              h.span
                .class("meta")
                .children(
                  `${clock60(state.file.seconds)} · ${state.file.megabytes} MB · 1080p · 30 fps`,
                ),
            state.stale && h.span.class("stale").children("Out of date"),
            h.span.class("grow"),
            !state.stale &&
              h.a
                .class("btn")
                .attr("target", "_blank")
                .attr("rel", "noopener")
                .attr("href", "/finish/" + encodeURIComponent(state.name))
                .children("Open finishing editor"),
            state.stale &&
              h.button
                .class("btn")
                .disabled(busy)
                .on("click", EditorMessage.ClickedRenderAgain())
                .children("Render again"),
            h.button
              .class("btn", "solid")
              .disabled(busy)
              .on("click", EditorMessage.ClickedExport())
              .children("Export MP4"),
            h.button
              .class("btn", "ghost")
              .on("click", EditorMessage.RequestedCloseRendered())
              .children("Close"),
          ),
          // The video has the focus when the sheet opens, so Space plays and pauses it.
          h.video
            .key(String(state.rendered))
            .attr("src", `/media/${state.name}/video?v=${state.rendered}`)
            .attr("controls", "")
            .attr("autoplay", "")
            .attr("autofocus", "")
            .onMount(PauseWhenClosed({ open })),
          model.warnings.length > 0 &&
            h.ul
              .class("warnings")
              .children(model.warnings.map((warning) => h.li.key(warning).children(warning))),
        ),
    ],
  });
});

export const editorView = EditorDef.view((h, model) => {
  const { state, draft } = model;
  const videos = h.queries.videos;
  const summaries = h.queries.summaries;
  // The plain address is the library; a video's address is the editor.
  const inLibrary = model.route._tag !== "Video";
  const busy = isBusy(model);
  const problems = notesOf(model)
    .video.filter((note) => note.kind === "problem")
    .map((note) => note.text);
  return TipGroup(
    h,
    h.div
      .attr("data-c", "Editor")
      .class("app", !inLibrary && model.focusMode && "focused")
      .style({
        "--tl":
          model.focusMode || model.timelineView === "collapsed"
            ? "48px"
            : model.timelineView === "compact"
              ? "120px"
              : `${model[timelineKey(model)]}px`,
        "--left": `${model.sceneListWidth}px`,
        "--right": `${model.inspectorWidth}px`,
        "--monitor": `${MONITOR_MIN}px`,
        "--left-min": `${SCENE_LIST.min}px`,
        "--right-min": `${INSPECTOR.min}px`,
      })
      .children(
        Notices(h, {
          props: { notices: model.notices },
          onEmit: {
            Dismissed: ({ id }) => EditorMessage.DismissedNotice({ id }),
            RequestedShowRender: () => EditorMessage.RequestedShowRenderNotices(),
          },
        }),
        inLibrary
          ? Library(h, {
              props: {
                videos: summaries._tag === "Success" ? summaries.value : [],
                loading: summaries._tag !== "Success" && summaries._tag !== "Failure",
                unreachable: summaries._tag === "Failure",
                lastVideo: model.lastVideo,
              },
              onEmit: {
                Picked: ({ name }) => EditorMessage.PickedLibraryVideo({ name }),
                RequestedNew: () => EditorMessage.RequestedNewVideo(),
              },
            })
          : header(h, model),
        !inLibrary &&
          h.div
            .class("workbench")
            .children(
              problems.length > 0 &&
                h.div
                  .class("banners")
                  .children(
                    problems.map((problem) =>
                      h.p.key(problem).class("banner", "bad").children(problem),
                    ),
                  ),
            ),
        inLibrary
          ? false
          : state !== null && draft !== null
            ? h.div
                .class(
                  "panels",
                  (model.focusMode || model.hideScript) && "no-script",
                  (model.focusMode || model.hideInspector) && "no-inspector",
                )
                .attr("data-workspace", model.workspace)
                .attr("data-timeline", model.focusMode ? "collapsed" : model.timelineView)
                .children(
                  model.workspace === "timing"
                    ? motionPanel(h, model, draft)
                    : scriptPanel(h, model, state, draft),
                  model.workspace === "storyboard"
                    ? storyboard(h, model, draft)
                    : picturePanel(h, model, state, draft),
                  inspector(h, model, state),
                  edges(h, model),
                  dock(h, model, state, draft),
                )
            : (isUnreachable(videos) || isEmptyLibrary(videos)) &&
              nothing(h, isUnreachable(videos)),
        NewVideo(h, model.drafting, busy),
        renderedSheet(h, model),
        state !== null &&
          model.recording !== null &&
          Teleprompter(h, {
            props: {
              state,
              parts: partsOf(model),
              start: model.recording,
              ...(model.selectedLine !== null &&
              state.lines[model.selectedLine]?.part === model.recording
                ? {
                    initialSentence: state.lines
                      .filter((line) => line.part === model.recording)
                      .findIndex((line) => line.index === model.selectedLine),
                  }
                : {}),
              initialMic: h.props.initialPreferences.mic,
              initialCamera: h.props.initialPreferences.camera,
              initialSize: h.props.initialPreferences.teleprompterSize,
            },
            onEmit: {
              RequestedClose: () => EditorMessage.RequestedCloseTeleprompter(),
              Updated: ({ state: next }) => EditorMessage.UpdatedTeleprompterVideo({ state: next }),
            },
          }),
        Tour(h, {
          props: { steps: TOUR_STEPS, open: model.touring },
          // Finished or skipped, the tour does not start by itself again.
          onEmit: { RequestedClose: () => EditorMessage.EndedTour() },
        }),
        Palette(h, {
          props: {
            open: model.paletteOpen,
            parts: draft?.parts ?? [],
            videos: namesOf(videos),
            ...(state === null ? {} : { current: state.name }),
            busy,
            actions: actionsOfModel(model),
          },
          onEmit: {
            RequestedClose: () => EditorMessage.RequestedClosePalette(),
            Chose: ({ run }) => EditorMessage.RanPaletteItem({ run }),
          },
        }),
      ),
  );
});
