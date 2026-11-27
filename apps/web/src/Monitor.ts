// The program monitor. It plays the video live, as the script stands right now: picture, voice and
// sound, with no render. While it stands still you can click anything on the picture to select it
// and double-click text to change it. The owner keeps the playhead and whether it plays; the
// frames follow those props, and the transport bar only asks.
import { Command, Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { keysOf } from "./actions.logic.ts";
import { DraftVideo, Picked, sceneAt, updateSceneAt } from "./domain/Draft.ts";
import { Program, ProgramFormat } from "./domain/State.ts";
import {
  fieldBox,
  type FrameMessage,
  postsFor,
  readField,
  regionBetween,
  SHOT,
  type Share,
  timecode,
  writeField,
} from "./Monitor.logic.ts";
import { EditorClient } from "./services/EditorClient.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import "./Monitor.css";

export const MonitorProps = Schema.Struct({
  name: Schema.String,
  // The draft as it is now. A change builds the picture again after a pause in the typing.
  video: DraftVideo,
  // The playhead in seconds, and whether it plays. The owner keeps both.
  time: Schema.Number,
  playing: Schema.Boolean,
  // The scene the inspector shows, across all parts.
  selectedScene: Schema.Number,
  // The vertical Short instead of the wide video.
  tall: Schema.Boolean,
  // Changes whenever a voice file of the video may have changed: a take was recorded, the AI
  // voice was made, or a sentence switched between the two. The picture is timed to the voice
  // and names its files, so it is built again.
  voice: Schema.String,
  // What is selected, marked on the picture.
  picked: Schema.optionalKey(Picked),
});
export type MonitorProps = typeof MonitorProps.Type;

const FrameIndex = Schema.Literals([0, 1]);

const Box = Schema.Struct({
  left: Schema.Number,
  top: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
});

const Region = Schema.Struct({
  x: Schema.Number,
  y: Schema.Number,
  w: Schema.Number,
  h: Schema.Number,
});

// The text box over an element of the picture while it is being typed into.
const Field = Schema.Struct({
  scene: Schema.Number,
  edit: Schema.String,
  line: Schema.optionalKey(Schema.Number),
  value: Schema.String,
  mono: Schema.Boolean,
  left: Schema.Number,
  top: Schema.Number,
  width: Schema.Number,
  size: Schema.Number,
});
type Field = typeof Field.Type;

export const MonitorModel = Schema.Struct({
  // The version in the front frame, null until the first one is drawn.
  shown: Schema.NullOr(Program),
  front: FrameIndex,
  // How many versions took over the front frame: the frames are told again on each.
  version: Schema.Number,
  pages: Schema.Tuple([Schema.String, Schema.String]),
  // A newer version that loads in the back frame and takes over once it is ready.
  next: Schema.NullOr(Program),
  // Why the newest draft cannot be drawn. The last good picture stays.
  failed: Schema.String,
  // The draft and the shape last asked for, as keys, so a change can tell what changed.
  asked: Schema.String,
  shape: Schema.String,
  field: Schema.NullOr(Field),
  // The scene whose zoom region is being dragged on the picture.
  zooming: Schema.NullOr(Schema.Number),
  tip: Schema.NullOr(Schema.String),
});
export type MonitorModel = typeof MonitorModel.Type;

export const MonitorMessage = UiSchema.TaggedEnum({
  ChangedDraft: { key: Schema.String, shape: Schema.String },
  CompletedWaitBeforeBuild: {},
  SucceededBuildProgram: { program: Program },
  FailedBuildProgram: { message: Schema.String },
  // From the frames: a page is ready, and what the front one reports.
  LoadedPage: { frame: FrameIndex },
  ReportedTime: { time: Schema.Number },
  ReportedPlaying: { playing: Schema.Boolean },
  ClickedPicture: {
    scene: Schema.Number,
    edit: Schema.optionalKey(Schema.String),
    line: Schema.optionalKey(Schema.Number),
    alt: Schema.Boolean,
  },
  DoubleClickedPicture: {
    scene: Schema.Number,
    edit: Schema.String,
    line: Schema.optionalKey(Schema.Number),
    box: Box,
    size: Schema.Number,
    screenWidth: Schema.Number,
  },
  UpdatedField: { value: Schema.String },
  PressedFieldKey: { key: Schema.String },
  BlurredField: {},
  DraggedRegion: { focus: Region },
  ClickedDoneZooming: {},
  ClickedToggle: {},
  ClickedStep: { frames: Schema.Number },
  ClickedJump: { by: Schema.Number },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
});
export type MonitorMessage = typeof MonitorMessage.Type;

export const MonitorEvents = UiSchema.TaggedEnum({
  // A new build is on screen.
  Built: { program: Program },
  // While playing: where the playhead is on this animation frame.
  Advanced: { time: Schema.Number },
  // Playback got to the end and stopped.
  ReachedEnd: {},
  // The transport bar asks; the owner does the arithmetic and answers with `time` and `playing`.
  RequestedToggle: {},
  RequestedStep: { frames: Schema.Number },
  RequestedJump: { by: Schema.Number },
  RequestedSeek: { time: Schema.Number },
  // Something on the picture was clicked. `quiet` when the cursor must stay on the picture.
  Picked: {
    scene: Schema.Number,
    edit: Schema.optionalKey(Schema.String),
    line: Schema.optionalKey(Schema.Number),
    quiet: Schema.optionalKey(Schema.Boolean),
    alt: Schema.optionalKey(Schema.Boolean),
  },
  // An edit made on the picture: text typed into an element, a zoom region dragged.
  RequestedChange: { video: DraftVideo },
});
export type MonitorEvents = typeof MonitorEvents.Type;

// Typing is one build: the picture is built once the draft holds still this long.
const PAUSE = Duration.millis(350);

export const WaitBeforeBuild = Command.make("WaitBeforeBuild", { mode: "switch" }, () =>
  Effect.as(Effect.sleep(PAUSE), MonitorMessage.CompletedWaitBeforeBuild()),
);

// Only the newest build counts: a new one interrupts the one still going.
export class BuildProgram extends Command.Service<BuildProgram>()("monitor/BuildProgram", {
  args: { name: Schema.String, draft: DraftVideo, format: ProgramFormat },
  success: MonitorMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, draft, format }) =>
        client.buildProgram(name, { draft, format }).pipe(
          Effect.match({
            onSuccess: (program) => MonitorMessage.SucceededBuildProgram({ program }),
            onFailure: ({ message }) => MonitorMessage.FailedBuildProgram({ message }),
          }),
        );
    }),
  );
}

const formatOf = (tall: boolean): ProgramFormat => (tall ? "tall" : "wide");

// A short stand-in for the whole draft, cached per draft: drafts are immutable, and the
// Subscription key is computed after every update, also on each frame of playback.
const hashes = new WeakMap<DraftVideo, string>();
const hashOf = (video: DraftVideo): string => {
  const cached = hashes.get(video);
  if (cached !== undefined) return cached;
  const json = JSON.stringify(video);
  let hash = 5381;
  for (let i = 0; i < json.length; i++) hash = ((hash << 5) + hash + json.charCodeAt(i)) | 0;
  const key = `${json.length}.${(hash >>> 0).toString(36)}`;
  hashes.set(video, key);
  return key;
};
export const shapeKey = (props: Pick<MonitorProps, "name" | "tall">) =>
  `${props.name}|${formatOf(props.tall)}`;
export const draftKey = (props: Pick<MonitorProps, "name" | "tall" | "video" | "voice">) =>
  `${shapeKey(props)}|${hashOf(props.video)}|${props.voice}`;

const buildFor = (props: MonitorProps) =>
  BuildProgram.make({ name: props.name, draft: props.video, format: formatOf(props.tall) });

const FrameState = Schema.Struct({
  front: FrameIndex,
  version: Schema.Number,
  total: Schema.Number,
  time: Schema.Number,
  playing: Schema.Boolean,
  picked: Schema.NullOr(Picked),
});

// How many of the front frame's own reports to remember, so the playhead it reported and the
// owner passed back is not sought again, even when other props changed in between.
const REMEMBERED = 16;

// Drives the two frames on the screen: tells them what the owner's playhead, playback and pick
// say, and reports what the pages inside say. A key pressed inside the picture is dispatched again
// as a `keydown` on `document`, so the editor's shortcuts hear it.
export const DriveFrames = Mount.makeStream(
  "DriveFrames",
  { args: FrameState },
  (node: HTMLElement, _args, changes) =>
    Stream.callback<MonitorMessage>((queue) =>
      Effect.gen(function* () {
        const frames = () => [...node.querySelectorAll("iframe")];
        let state: typeof FrameState.Type | undefined;
        let reported: Array<number> = [];
        const post = (frame: number, message: FrameMessage) =>
          frames()[frame]?.contentWindow?.postMessage(message, "*");
        const offer = (message: MonitorMessage) => Queue.offerUnsafe(queue, message);
        const onMessage = (event: MessageEvent) => {
          const data = event.data;
          if (data?.source !== "sketchcast") return;
          const from = frames().findIndex((frame) => frame.contentWindow === event.source);
          if (from < 0) return;
          if (data.type === "ready")
            return offer(MonitorMessage.LoadedPage({ frame: from === 0 ? 0 : 1 }));
          if (from !== state?.front) return;
          if (data.type === "time") {
            reported = [...reported.slice(1 - REMEMBERED), data.time];
            offer(MonitorMessage.ReportedTime({ time: data.time }));
          }
          if (data.type === "playing")
            offer(MonitorMessage.ReportedPlaying({ playing: data.playing }));
          if (data.type === "key")
            node.ownerDocument.dispatchEvent(
              new KeyboardEvent("keydown", {
                key: data.key,
                code: data.code,
                shiftKey: data.shiftKey,
                metaKey: data.metaKey,
                ctrlKey: data.ctrlKey,
                altKey: data.altKey,
                bubbles: true,
                cancelable: true,
              }),
            );
          const line = typeof data.line === "number" ? { line: data.line } : {};
          if (data.type === "click")
            offer(
              MonitorMessage.ClickedPicture({
                scene: data.scene,
                ...(typeof data.edit === "string" ? { edit: data.edit } : {}),
                ...line,
                alt: data.alt === true,
              }),
            );
          if (data.type === "dblclick" && typeof data.edit === "string" && data.box)
            offer(
              MonitorMessage.DoubleClickedPicture({
                scene: data.scene,
                edit: data.edit,
                ...line,
                box: data.box,
                size: data.size,
                screenWidth: node.clientWidth,
              }),
            );
        };
        const window = node.ownerDocument.defaultView;
        yield* Effect.acquireRelease(
          Effect.sync(() => window?.addEventListener("message", onMessage)),
          () =>
            Effect.sync(() => {
              window?.removeEventListener("message", onMessage);
              if (state !== undefined) post(state.front, { type: "pause" });
            }),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            for (const { frame, message } of postsFor(state, next, reported)) post(frame, message);
            state = next;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// The zoom region of a screenshot is dragged on the picture itself. The pointer is captured, so a
// drag that leaves the region still ends.
const TrackRegion = Mount.makeStream("TrackRegion", {}, (node: HTMLElement) =>
  Stream.callback<MonitorMessage>((queue) =>
    Effect.gen(function* () {
      let from: Share | undefined;
      const share = (event: PointerEvent): Share => {
        const box = node.getBoundingClientRect();
        const clamp = (value: number) => Math.min(1, Math.max(0, value));
        return {
          x: clamp((event.clientX - box.left) / box.width),
          y: clamp((event.clientY - box.top) / box.height),
        };
      };
      const onDown = (event: PointerEvent) => {
        // The Done button sits on the region and is pressed, not dragged.
        if (event.button !== 0 || (event.target as Element).closest("button")) return;
        event.preventDefault();
        node.setPointerCapture(event.pointerId);
        from = share(event);
      };
      const onMove = (event: PointerEvent) => {
        const focus = from && regionBetween(from, share(event));
        if (focus) Queue.offerUnsafe(queue, MonitorMessage.DraggedRegion({ focus }));
      };
      const onEnd = () => {
        from = undefined;
      };
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          node.addEventListener("pointerdown", onDown);
          node.addEventListener("pointermove", onMove);
          node.addEventListener("pointerup", onEnd);
          node.addEventListener("lostpointercapture", onEnd);
        }),
        () =>
          Effect.sync(() => {
            node.removeEventListener("pointerdown", onDown);
            node.removeEventListener("pointermove", onMove);
            node.removeEventListener("pointerup", onEnd);
            node.removeEventListener("lostpointercapture", onEnd);
          }),
      );
    }),
  ),
);

// The inline field opens with its text selected, ready to be typed over.
const SelectText = Mount.make("SelectText", {}, (node: HTMLInputElement) =>
  Effect.sync(() => {
    node.focus();
    node.select();
  }).pipe(Effect.as(Component.noop)),
);

type Step = { readonly start: number; readonly duration: number };
// The frame where a scene is complete, and the one where a screenshot stands flat and undimmed,
// which is the frame to draw a zoom region on.
const endOf = (scene: Step) => scene.start + scene.duration - 0.05;
const flatOf = (scene: Step) => scene.start + 0.52;

const MonitorDef = Html.component({
  name: "Monitor",
  props: MonitorProps,
  model: MonitorModel,
  message: MonitorMessage,
  events: MonitorEvents,
  // A build or a pause in flight does not survive a restore, and the pages come from a build.
  restore: false,
});

const back = (front: 0 | 1): 0 | 1 => (front === 0 ? 1 : 0);

export const MonitorNoDeps = MonitorDef.make({
  init: ($) =>
    $.set({
      shown: null,
      front: 0,
      version: 0,
      pages: ["", ""],
      next: null,
      failed: "",
      asked: draftKey($.props),
      shape: shapeKey($.props),
      field: null,
      zooming: null,
      tip: null,
    }).run(buildFor($.props)),
  update: {
    ChangedDraft: ($, { key, shape }) => {
      if (key === $.model.asked) return $.model;
      // A new video or a new shape is drawn at once; an edit waits for a pause in the typing.
      if (shape !== $.model.shape)
        return $.evolve({ asked: key, shape })
          .run(Command.interrupt(WaitBeforeBuild))
          .run(buildFor($.props));
      return $.evolve({ asked: key }).run(WaitBeforeBuild.make());
    },
    CompletedWaitBeforeBuild: ($) => $.run(buildFor($.props)),
    SucceededBuildProgram: ($, { program }) => {
      const pages: [string, string] = [...$.model.pages];
      pages[back($.model.front)] = program.html;
      return $.evolve({ next: program, failed: "", pages });
    },
    // Half-typed input often cannot be drawn.
    FailedBuildProgram: ($, { message }) => $.evolve({ failed: message }),
    // The new version takes the place of the old one; the frames follow from the new version.
    LoadedPage: ($, { frame }) => {
      const next = $.model.next;
      if (frame === $.model.front || next === null) return $.model;
      return $.evolve({ shown: next, next: null, front: frame, version: (n) => n + 1 }).emit(
        MonitorEvents.Built({ program: next }),
      );
    },
    ReportedTime: ($, { time }) =>
      $.props.playing ? $.emit(MonitorEvents.Advanced({ time })) : $.model,
    ReportedPlaying: ($, { playing }) =>
      !playing && $.props.playing ? $.emit(MonitorEvents.ReachedEnd()) : $.model,
    ClickedPicture: ($, { scene, edit, line, alt }) => {
      const zooming = edit === "focus" ? scene : null;
      const target = $.model.shown?.scenes[zooming ?? $.model.zooming ?? -1];
      const step = $.evolve({ field: null, zooming }).emit(
        MonitorEvents.Picked({
          scene,
          ...(edit === undefined ? {} : { edit }),
          ...(line === undefined ? {} : { line }),
          alt,
        }),
      );
      // Zooming stands the picture on the flat screenshot; leaving it shows the scene complete.
      if (target === undefined || zooming === $.model.zooming) return step;
      return step.emit(
        MonitorEvents.RequestedSeek({ time: zooming === null ? endOf(target) : flatOf(target) }),
      );
    },
    DoubleClickedPicture: ($, { scene, edit, line, box, size, screenWidth }) => {
      const found = readField($.props.video, scene, edit, line);
      if (found === undefined) return $.model;
      const field: Field = {
        scene,
        edit,
        ...(line === undefined ? {} : { line }),
        value: found.value,
        mono: found.mono,
        ...fieldBox(box, size, screenWidth),
      };
      // Typing happens here on the picture, so the inspector must not take the cursor away.
      return $.evolve({ field }).emit(
        MonitorEvents.Picked({
          scene,
          edit,
          ...(line === undefined ? {} : { line }),
          quiet: true,
        }),
      );
    },
    UpdatedField: ($, { value }) => {
      const field = $.model.field;
      if (field === null) return $.model;
      return $.evolve({ field: { ...field, value } }).emit(
        MonitorEvents.RequestedChange({
          video: writeField($.props.video, field.scene, field.edit, field.line, value),
        }),
      );
    },
    PressedFieldKey: ($) => $.evolve({ field: null }),
    BlurredField: ($) => $.evolve({ field: null }),
    DraggedRegion: ($, { focus }) => {
      const scene = $.model.zooming;
      if (scene === null) return $.model;
      return $.emit(
        MonitorEvents.RequestedChange({
          video: updateSceneAt($.props.video, scene, (target) => ({ ...target, focus })),
        }),
      );
    },
    ClickedDoneZooming: ($) => {
      const target = $.model.shown?.scenes[$.model.zooming ?? -1];
      const step = $.evolve({ zooming: null });
      return target === undefined
        ? step
        : step.emit(MonitorEvents.RequestedSeek({ time: endOf(target) }));
    },
    ClickedToggle: ($) =>
      $.evolve({ field: null, zooming: null }).emit(MonitorEvents.RequestedToggle()),
    ClickedStep: ($, { frames }) => $.emit(MonitorEvents.RequestedStep({ frames })),
    ClickedJump: ($, { by }) => $.emit(MonitorEvents.RequestedJump({ by })),
    RequestedOpenTip: ($, { key }) => $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
  },
  subscriptions: ({ props }) => [
    Subscription.make("draft", draftKey(props), (key) =>
      Stream.make(MonitorMessage.ChangedDraft({ key, shape: shapeKey(props) })),
    ),
  ],
  view: (h, model) => {
    const props = h.props;
    const scene = sceneAt(props.video, props.selectedScene);
    const focus = scene?.focus as { x: number; y: number; w: number; h: number } | undefined;
    const zooming =
      model.zooming !== null &&
      model.zooming === props.selectedScene &&
      !props.tall &&
      !props.playing &&
      scene?.type === "shot";
    const percent = (share: number) => `${share * 100}%`;
    const field = model.field;
    const key = (
      tipKey: string,
      label: string,
      kbds: ReadonlyArray<string>,
      message: MonitorMessage,
      text: string,
      play = false,
    ) =>
      Tip(
        h,
        h.button
          .class("key", play && "play")
          .attr("aria-label", label)
          .on("click", message)
          .children(text),
        {
          key: tipKey,
          text: label,
          kbds,
          side: "top",
          open: model.tip === tipKey,
          onRequestedOpen: MonitorMessage.RequestedOpenTip({ key: tipKey }),
          onRequestedClose: MonitorMessage.RequestedCloseTip({ key: tipKey }),
        },
      );
    return h.section.attr("data-c", "Monitor").children(
      h.div.class("fit").children(
        h.div
          .class("screen", props.tall && "tall")
          .onMount(
            DriveFrames({
              front: model.front,
              version: model.version,
              total: model.shown?.total ?? 0,
              time: props.time,
              playing: props.playing,
              picked: props.picked ?? null,
            }),
          )
          .children(
            h.iframe
              .key("a")
              .class(model.front === 0 && "front")
              .attrs({ srcdoc: model.pages[0], title: "Program monitor", allow: "autoplay" }),
            h.iframe
              .key("b")
              .class(model.front === 1 && "front")
              .attrs({
                srcdoc: model.pages[1],
                title: "Program monitor, next version",
                allow: "autoplay",
              }),
            zooming &&
              h.div
                .class("zoom")
                .style({
                  left: percent(SHOT.left),
                  top: percent(SHOT.top),
                  width: percent(SHOT.width),
                  height: percent(SHOT.height),
                })
                .onMount(TrackRegion())
                .children(
                  focus !== undefined &&
                    h.span.class("region").style({
                      left: percent(focus.x),
                      top: percent(focus.y),
                      width: percent(focus.w),
                      height: percent(focus.h),
                    }),
                  h.span
                    .class("tip")
                    .children(
                      "Drag to set the zoom region ",
                      h.button
                        .class("btn", "small")
                        .on("click", MonitorMessage.ClickedDoneZooming())
                        .children("Done"),
                    ),
                ),
            field !== null &&
              h.input
                .class("inline", field.mono && "mono")
                .style({
                  left: `${field.left}px`,
                  top: `${field.top}px`,
                  width: `${field.width}px`,
                  fontSize: `${field.size}px`,
                })
                .attr("aria-label", "Edit on the picture")
                .value(field.value)
                .on("input", ({ value }) => MonitorMessage.UpdatedField({ value }))
                // Enter and Escape close the field and stop there: they are not the editor's keys.
                .on(
                  "keydown",
                  ({ key: pressed, composing }) =>
                    !composing && (pressed === "Enter" || pressed === "Escape")
                      ? MonitorMessage.PressedFieldKey({ key: pressed })
                      : undefined,
                  { preventDefault: true },
                )
                .on("blur", MonitorMessage.BlurredField())
                .onMount(SelectText()),
            model.failed !== "" &&
              h.span.class("failed").attr("title", model.failed).children("cannot draw this yet"),
          ),
      ),
      h.div
        .class("transport")
        .children(
          h.span.class("timecode").children(timecode(props.time)),
          h.span.class("grow"),
          key(
            "previous",
            "Previous scene",
            keysOf("previousScene"),
            MonitorMessage.ClickedJump({ by: -1 }),
            "⏮",
          ),
          key(
            "back",
            "One frame back",
            keysOf("frameBack"),
            MonitorMessage.ClickedStep({ frames: -1 }),
            "◀",
          ),
          key(
            "play",
            props.playing ? "Pause" : "Play",
            keysOf("play"),
            MonitorMessage.ClickedToggle(),
            props.playing ? "❚❚" : "▶",
            true,
          ),
          key(
            "forward",
            "One frame forward",
            keysOf("frameForward"),
            MonitorMessage.ClickedStep({ frames: 1 }),
            "▶",
          ),
          key(
            "next",
            "Next scene",
            keysOf("nextScene"),
            MonitorMessage.ClickedJump({ by: 1 }),
            "⏭",
          ),
          h.span.class("grow"),
          h.span.class("timecode", "dim").children(timecode(model.shown?.total ?? 0)),
        ),
    );
  },
});

// The connection is the editor's: it provides one for every component below it.
export const Monitor = MonitorNoDeps.pipe(Component.provide(BuildProgram.layer));
