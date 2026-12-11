// The recording booth. You read one part in one take; the server finds each sentence in the take
// and cuts it out. Everything here is reachable from the keyboard, because your eyes are on the
// text and your hands are not on a mouse.
import { Command, Component, Mount, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { PartView } from "./domain/Editor.ts";
import { LineState, TakeResult, VideoState } from "./domain/State.ts";
import { EditorClient } from "./services/EditorClient.ts";
import {
  Preference,
  Preferences,
  WritePreference,
  writePreference,
} from "./services/Preferences.ts";
import { KEYMAP, shortcutRows } from "./keys.logic.ts";
import { Microphone, Studio } from "./Studio.ts";
import "./Teleprompter.css";

export const TeleprompterProps = Schema.Struct({
  state: VideoState,
  parts: Schema.Array(PartView),
  // The part the booth opens on.
  start: Schema.Number,
  // The microphone picked last time ("" for the system default) and the text size: seeds.
  initialMic: Schema.String,
  // Whether the last take filmed you too.
  initialCamera: Schema.optionalKey(Schema.Boolean),
  initialSize: Schema.Number,
  initialSentence: Schema.optionalKey(Schema.Number),
});
export type TeleprompterProps = typeof TeleprompterProps.Type;

// What the booth is doing. Ready, Review and Failed wait for you; the others run on their own.
export const Booth = Schema.Union([
  Schema.TaggedStruct("Ready", {}),
  Schema.TaggedStruct("CountingDown", { count: Schema.Number }),
  Schema.TaggedStruct("Recording", { elapsed: Schema.Number }),
  Schema.TaggedStruct("Cutting", {}),
  Schema.TaggedStruct("Review", { results: Schema.Array(TakeResult) }),
  Schema.TaggedStruct("Failed", { message: Schema.String }),
]);
export type Booth = typeof Booth.Type;

// Asking: the browser has not answered yet. With `thenRecord`, the take starts once it has.
// The microphone is held while it is Asking or Open.
const Mic = Schema.Union([
  Schema.TaggedStruct("Asking", { thenRecord: Schema.Boolean }),
  Schema.TaggedStruct("Open", {}),
  Schema.TaggedStruct("Missing", {}),
]);
export type Mic = typeof Mic.Type;

// Through: the part plays on, sentence after sentence.
const Playback = Schema.Union([
  Schema.TaggedStruct("Silent", {}),
  Schema.TaggedStruct("Playing", { position: Schema.Number, through: Schema.Boolean }),
]);
export type Playback = typeof Playback.Type;

// How loud you were lately, as the advice under the meter says it.
export const Loudness = Schema.Literals(["silent", "quiet", "good", "loud"]);
export type Loudness = typeof Loudness.Type;

export const TeleprompterModel = Schema.Struct({
  part: Schema.Number,
  // The microphone picked in the list; "" for the system default.
  device: Schema.String,
  // On: the take films you with the camera too, and the video shows you over its scenes.
  camera: Schema.Boolean,
  size: Schema.Number,
  // Counts the takes started since the booth opened, so each one runs its own clock and guide.
  take: Schema.Number,
  mic: Mic,
  devices: Schema.Array(Microphone),
  booth: Booth,
  playback: Playback,
  // The sentence you are on while a take records, -1 otherwise.
  sentence: Schema.optionalKey(Schema.Number),
  guide: Schema.Number,
  loudness: Loudness,
});
export type TeleprompterModel = typeof TeleprompterModel.Type;

const selectedSentence = (props: TeleprompterProps, model: TeleprompterModel) =>
  model.sentence ?? (props.state.video.manual ? 0 : -1);

function nextRecording(props: TeleprompterProps, model: TeleprompterModel) {
  const selected = selectedSentence(props, model);
  for (const part of props.parts) {
    if (part.index < model.part) continue;
    if (selected < 0) {
      if (part.index > model.part && part.recorded < part.lines.length)
        return { part: part.index, sentence: -1 };
      continue;
    }
    const sentence = part.lines.findIndex(
      (line, i) => (part.index > model.part || i > selected) && !line.hasRecorded,
    );
    if (sentence >= 0) return { part: part.index, sentence };
  }
  return undefined;
}

export const TeleprompterMessage = UiSchema.TaggedEnum({
  PickedSentence: { sentence: Schema.Number },
  PickedMicrophone: { device: Schema.String },
  ToggledCamera: { checked: Schema.Boolean },
  OpenedMic: { devices: Schema.Array(Microphone) },
  RefusedMic: {},
  PressedSpace: {},
  ClickedRecord: {},
  Ticked: { seconds: Schema.Number },
  MovedGuide: { line: Schema.Number },
  PressedNextLine: {},
  PressedPreviousLine: {},
  SucceededStartRecorder: {},
  FailedStartRecorder: {},
  SucceededUploadTake: { results: Schema.Array(TakeResult), state: VideoState },
  FailedUploadTake: { message: Schema.String },
  RequestedDiscard: {},
  SucceededUndoTake: { state: VideoState },
  FailedUndoTake: { message: Schema.String },
  RequestedPart: { part: Schema.Number },
  RequestedKeep: {},
  RequestedClose: {},
  // The button that plays the whole part, or stops it.
  ClickedHearPart: {},
  // L, or "Play the take": the part from its first sentence.
  RequestedPlayPart: {},
  ClickedSentence: { position: Schema.Number },
  CompletedPlayLine: {},
  RequestedSmallerText: {},
  RequestedLargerText: {},
  ChangedLoudness: { loudness: Loudness },
});
export type TeleprompterMessage = typeof TeleprompterMessage.Type;

export const TeleprompterEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  // A take was cut or undone; this is the video's state now.
  Updated: { state: VideoState },
});
export type TeleprompterEvents = typeof TeleprompterEvents.Type;

export const MIC_BLOCKED =
  "The browser could not open a microphone. Allow microphone access for this page in the address bar, then press Space.";
export const MIC_LOST =
  "The microphone stopped working. Check that it is connected, then press Space to try again.";
const EMPTY_TAKE = "The take is empty. Record it again.";
const COUNT_MS = 650;
const CLOCK_MS = 100;

/** How long a sentence takes in the draft voice, in seconds. */
export const draftSeconds = (line: Pick<LineState, "say" | "seconds">) =>
  line.seconds || line.say.split(/\s+/).length / 2.7;

/** The booth waits for you, so you can move, listen and start a take. */
const isIdle = (booth: Booth) =>
  booth._tag === "Ready" || booth._tag === "Review" || booth._tag === "Failed";

const READY: Booth = { _tag: "Ready" };
const SILENT: Playback = { _tag: "Silent" };

const linesOf = (props: TeleprompterProps, part: number) => props.parts[part]?.lines ?? [];

// Starts the take: records it, then the server cuts it into sentences.
export class StartRecorder extends Command.Service<StartRecorder>()("teleprompter/StartRecorder", {
  success: TeleprompterMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const studio = yield* Studio;
      return () =>
        studio.startTake.pipe(
          Effect.match({
            onSuccess: () => TeleprompterMessage.SucceededStartRecorder(),
            onFailure: () => TeleprompterMessage.FailedStartRecorder(),
          }),
        );
    }),
  );
}

// Stops the recorder and sends the take to the server, which answers with each sentence found.
export class UploadTake extends Command.Service<UploadTake>()("teleprompter/UploadTake", {
  args: { name: Schema.String, part: Schema.Number, sentence: Schema.optionalKey(Schema.Number) },
  success: TeleprompterMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const studio = yield* Studio;
      const client = yield* EditorClient;
      return ({ name, part, sentence }) =>
        Effect.flatMap(studio.stopTake, (audio) =>
          audio.size === 0
            ? Effect.succeed(TeleprompterMessage.FailedUploadTake({ message: EMPTY_TAKE }))
            : client.uploadTake({ name, part, audio, sentence }).pipe(
                Effect.match({
                  onSuccess: ({ results, state }) =>
                    TeleprompterMessage.SucceededUploadTake({ results, state }),
                  onFailure: ({ message }) => TeleprompterMessage.FailedUploadTake({ message }),
                }),
              ),
        );
    }),
  );
}

export class UndoTake extends Command.Service<UndoTake>()("teleprompter/UndoTake", {
  args: { name: Schema.String, part: Schema.Number },
  success: TeleprompterMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const client = yield* EditorClient;
      return ({ name, part }) =>
        client.undoTake({ name, part }).pipe(
          Effect.match({
            onSuccess: (state) => TeleprompterMessage.SucceededUndoTake({ state }),
            onFailure: ({ message }) => TeleprompterMessage.FailedUndoTake({ message }),
          }),
        );
    }),
  );
}

/** Plays the voice a sentence has right now: your take after a recording, the draft before. */
export class PlayLine extends Command.Service<PlayLine>()("teleprompter/PlayLine", {
  args: { name: Schema.String, line: Schema.Number },
  success: TeleprompterMessage,
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const studio = yield* Studio;
      return ({ name, line }) =>
        Effect.flatMap(Clock.currentTimeMillis, (now) =>
          studio.play(`/media/${name}/voice/${line}?t=${now}`),
        ).pipe(Effect.as(TeleprompterMessage.CompletedPlayLine()));
    }),
  );
}

// The guide is only a guess. Arrow keys correct it by hand without touching the take.
export class JumpGuide extends Command.Service<JumpGuide>()("teleprompter/JumpGuide", {
  args: { to: Schema.Number },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const studio = yield* Studio;
      return ({ to }) => studio.jump(to);
    }),
  );
}

// Seconds that really passed between ticks: a timer can run late.
const ticks = (ms: number) =>
  Stream.unwrap(
    Effect.map(Clock.currentTimeMillis, (from) =>
      Stream.tick(ms).pipe(
        Stream.drop(1),
        Stream.mapEffect(() => Clock.currentTimeMillis),
        Stream.mapAccum(
          () => from,
          (last: number, now: number) =>
            [now, [TeleprompterMessage.Ticked({ seconds: (now - last) / 1000 })]] as const,
        ),
      ),
    ),
  );

// Holds the microphone (and the camera when it is on) for as long as it is listed, and says
// whether the browser gave it.
const holdMic = ([device, camera]: readonly [string, boolean]): Stream.Stream<
  TeleprompterMessage,
  never,
  Studio
> =>
  Stream.unwrap(
    Effect.gen(function* () {
      const studio = yield* Studio;
      return yield* studio.hold(device, camera).pipe(
        Effect.match({
          onSuccess: (devices): Stream.Stream<TeleprompterMessage> =>
            Stream.concat(Stream.make(TeleprompterMessage.OpenedMic({ devices })), Stream.never),
          onFailure: (): Stream.Stream<TeleprompterMessage> =>
            Stream.make(TeleprompterMessage.RefusedMic()),
        }),
      );
    }),
  );

const countIn = Stream.unwrap(
  Effect.gen(function* () {
    const studio = yield* Studio;
    return Stream.concat(Stream.fromEffectDrain(studio.resume), ticks(COUNT_MS));
  }),
);

const followVoice = (expected: ReadonlyArray<number>) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const studio = yield* Studio;
      return studio
        .follow(expected)
        .pipe(Stream.map((line) => TeleprompterMessage.MovedGuide({ line })));
    }),
  );

const loudnessOf = (loudest: number): Loudness =>
  loudest < 0.12 ? "silent" : loudest > 0.97 ? "loud" : loudest < 0.35 ? "quiet" : "good";

// Draws the input level on the meter every frame, outside the Model, and reports how loud you
// were lately only when that changes.
export const DrawLevel = Mount.makeStream("DrawLevel", {}, (node: HTMLElement) =>
  Stream.unwrap(
    Effect.gen(function* () {
      const studio = yield* Studio;
      const fill = node.querySelector<HTMLElement>(".fill");
      const hold = node.querySelector<HTMLElement>(".hold");
      const meter = { peak: 0, loudest: 0 };
      return studio.levels.pipe(
        Stream.map((level) => {
          meter.peak = Math.max(level, meter.peak * 0.97);
          meter.loudest = Math.max(level, meter.loudest * 0.999);
          node.setAttribute("aria-valuenow", String(Math.round(level * 100)));
          if (fill) fill.style.width = `${level * 100}%`;
          if (hold) hold.style.left = `${meter.peak * 100}%`;
          return loudnessOf(meter.loudest);
        }),
        Stream.changes,
      );
    }),
  ),
);

// Shows you as the camera sees you, while the booth holds it.
const ShowCamera = Mount.make("ShowCamera", {}, (node: HTMLVideoElement) =>
  Effect.gen(function* () {
    const studio = yield* Studio;
    yield* studio.preview(node);
    return Component.noop;
  }),
);

// Keeps the sentence you are on in view when a part is longer than the screen.
export const ScrollIntoView = Mount.make("ScrollIntoView", {}, (node: HTMLElement) =>
  Effect.sync(() => node.scrollIntoView({ block: "center", behavior: "smooth" })).pipe(
    Effect.as(Component.noop),
  ),
);

const STOPS = "button, select, input, textarea, a[href], [tabindex]:not([tabindex='-1'])";

// The booth covers the editor like a dialog: the focus moves into it, Tab stays inside, and the
// focus goes back to what had it when the booth closes.
export const HoldFocus = Mount.makeStream("HoldFocus", {}, (node: HTMLElement) =>
  Stream.callback<never>(() =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const opener = document.activeElement;
        const keepTabInside = (event: KeyboardEvent) => {
          if (event.key !== "Tab") return;
          const stops = [...node.querySelectorAll<HTMLElement>(STOPS)].filter(
            (stop) => !stop.matches(":disabled") && stop.checkVisibility(),
          );
          const at = document.activeElement;
          const inside = at !== node && node.contains(at);
          const edge = event.shiftKey ? stops[0] : stops.at(-1);
          if (inside && at !== edge) return;
          event.preventDefault();
          (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
        };
        node.addEventListener("keydown", keepTabInside);
        node.focus();
        return { opener, keepTabInside };
      }),
      ({ opener, keepTabInside }) =>
        Effect.sync(() => {
          node.removeEventListener("keydown", keepTabInside);
          if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
        }),
    ),
  ),
);

const TeleprompterDef = Html.component({
  name: "Teleprompter",
  restore: false,
  props: TeleprompterProps,
  model: TeleprompterModel,
  message: TeleprompterMessage,
  events: TeleprompterEvents,
});

const silence = TeleprompterDef.update(($) =>
  $.evolve({ playback: SILENT }).run(Command.interrupt(PlayLine)),
);

// A part stops at its end, and at the first sentence that has no voice yet.
const playFrom = (position: number, through: boolean) =>
  TeleprompterDef.update(($) => {
    const line = linesOf($.props, $.model.part)[position];
    if (!line || line.source === "none") return $.combine(silence);
    return $.evolve({ playback: { _tag: "Playing", position, through } }).run(
      PlayLine.make({ name: $.props.state.name, line: line.index }),
    );
  });

const startTake = TeleprompterDef.update(($) => {
  const { mic } = $.model;
  if (mic._tag !== "Open") return $.evolve({ mic: { _tag: "Asking", thenRecord: true } });
  return $.combine(silence).evolve({
    booth: { _tag: "CountingDown", count: 3 },
    take: (take) => take + 1,
  });
});

const goTo = (part: number) =>
  TeleprompterDef.update(($) =>
    part < 0 || part >= $.props.parts.length
      ? $.model
      : $.combine(silence).evolve({
          part,
          ...($.model.sentence === undefined
            ? {}
            : { sentence: $.props.state.video.manual ? 0 : -1 }),
          booth: READY,
        }),
  );

const resize = (by: number) =>
  TeleprompterDef.update(($) => {
    const size = Math.min(1.6, Math.max(0.6, Math.round(($.model.size + by) * 10) / 10));
    return $.evolve({ size }).run(writePreference(Preference.teleprompterSize, size));
  });

const moveGuide = (by: number) =>
  TeleprompterDef.update(($) => {
    if ($.model.booth._tag !== "Recording") return $.model;
    const last = linesOf($.props, $.model.part).length - 1;
    const to = Math.min(last, Math.max(0, $.model.guide + by));
    return $.evolve({ guide: to }).run(JumpGuide.make({ to }));
  });

const ticked = TeleprompterDef.update("Ticked", ($, { seconds }) => {
  const { booth } = $.model;
  if (booth._tag === "Recording")
    return $.evolve({ booth: { _tag: "Recording", elapsed: booth.elapsed + seconds } });
  if (booth._tag !== "CountingDown") return $.model;
  if (booth.count > 1) return $.evolve({ booth: { _tag: "CountingDown", count: booth.count - 1 } });
  return $.evolve({ booth: { _tag: "Recording", elapsed: 0 }, guide: 0 }).run(StartRecorder.make());
});

const openedMic = TeleprompterDef.update("OpenedMic", ($, { devices }) => {
  const { mic, booth } = $.model;
  if (mic._tag !== "Asking") return $.model;
  const opened = TeleprompterDef.update(($) =>
    $.evolve({ mic: { _tag: "Open" }, devices, booth: booth._tag === "Failed" ? READY : booth }),
  );
  return mic.thenRecord && isIdle(booth) ? $.combine(opened, startTake) : $.combine(opened);
});

// The class names the styles use for each state of the booth.
const PHASES: { readonly [Tag in Booth["_tag"]]: string } = {
  Ready: "setup",
  CountingDown: "countdown",
  Recording: "recording",
  Cutting: "cutting",
  Review: "review",
  Failed: "error",
};

const ADVICE: { readonly [L in Loudness]: string } = {
  silent: "Say a few words. The bar should reach the green zone.",
  loud: "Too loud: the bar hits the end. Move back a little or lower the input.",
  quiet: "A bit quiet. Move closer to the microphone.",
  good: "Level is good.",
};

const view = TeleprompterDef.view((h, model) => {
  const { props } = h;
  const { booth } = model;
  const phase = PHASES[booth._tag];
  const idle = isIdle(booth);
  const part = props.parts[model.part]!;
  const lines = part.lines;
  const selected = selectedSentence(props, model);
  const results = booth._tag === "Review" ? booth.results : [];
  const playing = model.playback._tag === "Playing" ? model.playback.position : -1;
  // How long each sentence takes in the draft voice. It sets the target.
  const target = Math.round(lines.reduce((sum, line) => sum + draftSeconds(line) + 0.5, 0));
  const missed = results.filter((result) => !result.found).length;
  const next = nextRecording(props, model);
  const takeNumber =
    (props.state.takes[model.part] ?? 0) + (phase === "review" || phase === "cutting" ? 0 : 1);
  const advice = model.mic._tag !== "Open" ? "Waiting for the microphone…" : ADVICE[model.loudness];
  const still = (line: LineState) =>
    line.scene < props.state.stills
      ? `/media/${props.state.name}/still/${line.scene + 1}?v=${props.state.rendered}`
      : undefined;
  const sep = () => h.span.class("sep");

  return h.div
    .attr("data-c", "Teleprompter")
    .class(phase)
    .style({ "--size": String(model.size) })
    .attrs({
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `Record part ${model.part + 1}: ${part.name}`,
      tabindex: "-1",
    })
    .onMount(HoldFocus())
    .children(
      h.header(
        h.nav
          .class("parts")
          .attr("aria-label", "Parts")
          .children(
            props.parts.map((item) =>
              h.button
                .key(String(item.index))
                .class(
                  "tab",
                  item.index === model.part && "on",
                  item.recorded === item.lines.length && "done",
                  item.recorded > 0 && "some",
                )
                .disabled(!idle)
                .on("click", TeleprompterMessage.RequestedPart({ part: item.index }))
                .children(h.span.class("num").children(String(item.index + 1)), item.name),
            ),
          ),
        h.div
          .class("air")
          .attr("aria-live", "polite")
          .children(
            booth._tag === "Recording"
              ? [
                  h.span.class("lamp"),
                  ` REC ${booth.elapsed.toFixed(1)} s `,
                  h.span.class("of").children(`/ about ${target} s`),
                ]
              : `TAKE ${String(takeNumber).padStart(2, "0")}`,
          ),
        h.button
          .class("btn", "ghost")
          .disabled(!idle)
          .on("click", TeleprompterMessage.RequestedClose())
          .children("Close ", h.kbd("Esc")),
      ),

      h.aside(
        h.label.children(
          "Record",
          h.select
            .disabled(!idle)
            .on("change", ({ value }) =>
              TeleprompterMessage.PickedSentence({ sentence: Number(value) }),
            )
            .children(
              !props.state.video.manual &&
                h.option
                  .attr("value", "-1")
                  .selected(selected < 0)
                  .children("Whole part with automatic transcription"),
              lines.map((line, i) =>
                h.option
                  .key(String(line.index))
                  .attr("value", String(i))
                  .selected(selected === i)
                  .children(`Sentence ${i + 1}: ${line.say}`),
              ),
            ),
        ),
        h.h3("Microphone"),
        h.select
          .attr("aria-label", "Microphone")
          .disabled(!idle)
          .on("change", ({ value }) => TeleprompterMessage.PickedMicrophone({ device: value }))
          .children(
            h.option
              .key("")
              .attr("value", "")
              .selected(model.device === "")
              .children("System default"),
            model.devices.map((device) =>
              h.option
                .key(device.id)
                .attr("value", device.id)
                .selected(model.device === device.id)
                .children(device.label || "Microphone"),
            ),
          ),
        h.label.class("camera-toggle").children(
          h.input
            .attr("type", "checkbox")
            .attr("aria-label", "Film me with the camera")
            .disabled(!idle)
            .checked(model.camera)
            .on("change", ({ checked }) => TeleprompterMessage.ToggledCamera({ checked })),
          " Film me with the camera",
        ),
        model.camera &&
          model.mic._tag === "Open" &&
          h.video
            .key(`camera-${model.device}`)
            .class("camera-preview")
            .attrs({ muted: "", playsinline: "", autoplay: "" })
            .onMount(ShowCamera()),
        h.div
          .class("vu")
          .attrs({
            role: "meter",
            "aria-label": "Input level",
            "aria-valuenow": "0",
            "aria-valuemin": "0",
            "aria-valuemax": "100",
          })
          .onMount(
            DrawLevel().pipe(
              Mount.map((loudness) => TeleprompterMessage.ChangedLoudness({ loudness })),
            ),
          )
          .children(h.span.class("fill"), h.span.class("hold")),
        h.p.class("advice").children(advice),

        h.h3("Text size"),
        h.div
          .class("row")
          .children(
            h.button
              .class("btn")
              .attr("aria-label", "Smaller text")
              .on("click", TeleprompterMessage.RequestedSmallerText())
              .children("A−"),
            h.button
              .class("btn")
              .attr("aria-label", "Larger text")
              .on("click", TeleprompterMessage.RequestedLargerText())
              .children("A+"),
          ),

        h.h3("Before you record"),
        h.button
          .class("btn")
          .disabled(!idle)
          .on("click", TeleprompterMessage.ClickedHearPart())
          .children(playing >= 0 ? "Stop " : "Hear this part ", h.kbd("L")),
        h.ul
          .class("tips")
          .children(
            h.li(
              selected >= 0
                ? "Read the selected sentence, then stop the recording."
                : "Read the whole part in one go.",
            ),
            selected < 0 &&
              h.li("Leave a short pause between sentences. The highlight moves on when you pause."),
            selected < 0 && h.li("A slip is fine. Finish the part and record it again."),
          ),
      ),

      h.main(
        h.p
          .class("kicker")
          .children(`Part ${part.index + 1} of ${props.parts.length} · ${part.name}`),
        lines.map((line, i) => {
          if (selected >= 0 && i !== selected) return false;
          const result = phase === "review" ? results[selected >= 0 ? 0 : i] : undefined;
          const src = still(line);
          const now = model.guide === i || (selected === i && phase === "recording");
          const row = h.div
            .key(String(line.index))
            .class(
              "row-line",
              now && "now",
              model.guide > i && "past",
              result !== undefined && !result.found && "lost",
              result?.found === true && "got",
            );
          return (now ? row.onMount(ScrollIntoView()) : row).children(
            src !== undefined && h.img.class("frame").attrs({ src, alt: "" }),
            h.p.class("sentence").children(line.say),
            result !== undefined &&
              h.div.class("verdict").children(
                h.span.class("meta").children(result.found ? `${result.seconds} s` : "not found"),
                result.found &&
                  h.button
                    .class("btn")
                    .attr("aria-label", `Play sentence ${i + 1}`)
                    .on("click", TeleprompterMessage.ClickedSentence({ position: i }))
                    .children(playing === i ? "■" : "▶"),
              ),
          );
        }),
      ),

      h.footer(
        phase === "setup" &&
          h.p
            .class("status")
            .children(
              h.kbd("Space"),
              " start recording ",
              sep(),
              " ",
              h.kbd("←"),
              h.kbd("→"),
              " other part ",
              sep(),
              " ",
              h.kbd("L"),
              " hear it first",
            ),
        phase === "recording" &&
          h.p
            .class("status")
            .children(
              h.kbd("Space"),
              selected >= 0 ? " stop after this sentence " : " stop after the last sentence ",
              sep(),
              " ",
              h.kbd("↓"),
              " if the highlight falls behind",
            ),
        phase === "cutting" &&
          h.p
            .class("status", "working")
            .children(
              selected >= 0 ? "Saving your recording…" : "Finding your sentences in the take…",
            ),
        phase === "review" &&
          h.div.class("actions").children(
            h.p
              .class("status")
              .children(
                missed > 0
                  ? `${missed} of ${results.length} sentences were not found. They keep their old voice.`
                  : `All ${results.length} sentences are your voice now.`,
              ),
            h.button
              .class("btn")
              .on("click", TeleprompterMessage.RequestedPlayPart())
              .children("Play the take"),
            h.button
              .class("btn")
              .on("click", TeleprompterMessage.RequestedDiscard())
              .children("Discard ", h.kbd("⌫")),
            h.button
              .class("btn", "accent")
              .on("click", TeleprompterMessage.ClickedRecord())
              .children("Record again ", h.kbd("Space")),
            h.button
              .class("btn", "solid")
              .on("click", TeleprompterMessage.RequestedKeep())
              .children(
                next === undefined
                  ? "Keep and finish "
                  : next.part === model.part
                    ? `Keep, next sentence (${next.sentence + 1}) `
                    : next.part === model.part + 1
                      ? "Keep, next part "
                      : `Keep, go to part ${next.part + 1} `,
                h.kbd("↵"),
              ),
          ),
        booth._tag === "Failed" && h.p.class("status", "bad").children(booth.message),
      ),

      booth._tag === "CountingDown" &&
        h.div.class("count").attr("aria-live", "assertive").children(String(booth.count)),
    );
});

// Every key works while the booth is open. A key pressed in the microphone list stays the list's.
const keys = (model: TeleprompterModel) => {
  const recording = model.booth._tag === "Recording";
  const idle = isIdle(model.booth);
  const table = KEYMAP.teleprompter;
  return [
    ...shortcutRows(table.record, TeleprompterMessage.PressedSpace()),
    ...(recording
      ? [
          ...shortcutRows(table.nextLine, TeleprompterMessage.PressedNextLine()),
          ...shortcutRows(table.previousLine, TeleprompterMessage.PressedPreviousLine()),
        ]
      : []),
    ...(idle
      ? [
          ...shortcutRows(table.close, TeleprompterMessage.RequestedClose()),
          ...shortcutRows(
            table.nextPart,
            TeleprompterMessage.RequestedPart({ part: model.part + 1 }),
          ),
          ...shortcutRows(
            table.previousPart,
            TeleprompterMessage.RequestedPart({ part: model.part - 1 }),
          ),
          ...shortcutRows(table.playPart, TeleprompterMessage.RequestedPlayPart()),
          ...shortcutRows(table.keep, TeleprompterMessage.RequestedKeep()),
          ...shortcutRows(table.discard, TeleprompterMessage.RequestedDiscard()),
          ...shortcutRows(table.larger, TeleprompterMessage.RequestedLargerText(), {
            repeat: true,
          }),
          ...shortcutRows(table.smaller, TeleprompterMessage.RequestedSmallerText(), {
            repeat: true,
          }),
        ]
      : []),
  ];
};

export const TeleprompterNoDeps = TeleprompterDef.make({
  init: ($) =>
    $.set({
      part: $.props.start,
      ...($.props.initialSentence === undefined ? {} : { sentence: $.props.initialSentence }),
      device: $.props.initialMic,
      camera: $.props.initialCamera ?? false,
      size: $.props.initialSize,
      take: 0,
      mic: { _tag: "Asking", thenRecord: false },
      devices: [],
      booth: READY,
      playback: SILENT,
      guide: -1,
      loudness: "silent",
    }),
  update: {
    PickedSentence: ($, { sentence }) => $.evolve({ sentence }),
    PickedMicrophone: ($, { device }) =>
      isIdle($.model.booth)
        ? $.evolve({ device, mic: { _tag: "Asking", thenRecord: false } }).run(
            writePreference(Preference.mic, device),
          )
        : $.model,
    ToggledCamera: ($, { checked }) =>
      isIdle($.model.booth)
        ? $.evolve({ camera: checked, mic: { _tag: "Asking", thenRecord: false } }).run(
            writePreference(Preference.camera, checked),
          )
        : $.model,
    OpenedMic: openedMic,
    RefusedMic: ($) =>
      $.model.mic._tag === "Asking"
        ? $.evolve({ mic: { _tag: "Missing" }, booth: { _tag: "Failed", message: MIC_BLOCKED } })
        : $.model,
    PressedSpace: ($) => {
      if ($.model.booth._tag === "Recording")
        return $.evolve({ booth: { _tag: "Cutting" }, guide: -1 }).run(
          UploadTake.make({
            name: $.props.state.name,
            part: $.model.part,
            ...($.props.state.video.manual ||
            ($.model.sentence !== undefined && $.model.sentence >= 0)
              ? { sentence: $.model.sentence ?? 0 }
              : {}),
          }),
        );
      return isIdle($.model.booth) ? $.combine(startTake) : $.model;
    },
    ClickedRecord: ($) => (isIdle($.model.booth) ? $.combine(startTake) : $.model),
    Ticked: ticked,
    MovedGuide: ($, { line }) =>
      $.model.booth._tag === "Recording" ? $.evolve({ guide: line }) : $.model,
    PressedNextLine: ($) => $.combine(moveGuide(1)),
    PressedPreviousLine: ($) => $.combine(moveGuide(-1)),
    SucceededStartRecorder: ($) => $.model,
    FailedStartRecorder: ($) =>
      $.model.booth._tag === "Recording"
        ? $.evolve({
            mic: { _tag: "Missing" },
            booth: { _tag: "Failed", message: MIC_LOST },
            guide: -1,
          })
        : $.model,
    SucceededUploadTake: ($, { results, state }) =>
      $.model.booth._tag === "Cutting"
        ? $.evolve({ booth: { _tag: "Review", results } }).emit(
            TeleprompterEvents.Updated({ state }),
          )
        : $.model,
    FailedUploadTake: ($, { message }) =>
      $.model.booth._tag === "Cutting" ? $.evolve({ booth: { _tag: "Failed", message } }) : $.model,
    RequestedDiscard: ($) =>
      $.model.booth._tag === "Review"
        ? $.combine(silence).run(UndoTake.make({ name: $.props.state.name, part: $.model.part }))
        : $.model,
    SucceededUndoTake: ($, { state }) =>
      $.evolve({ booth: isIdle($.model.booth) ? READY : $.model.booth }).emit(
        TeleprompterEvents.Updated({ state }),
      ),
    FailedUndoTake: ($, { message }) =>
      isIdle($.model.booth) ? $.evolve({ booth: { _tag: "Failed", message } }) : $.model,
    RequestedPart: ($, { part }) => (isIdle($.model.booth) ? $.combine(goTo(part)) : $.model),
    RequestedKeep: ($) => {
      if ($.model.booth._tag !== "Review") return $.model;
      const next = nextRecording($.props, $.model);
      if (!next) return $.emit(TeleprompterEvents.RequestedClose());
      const moved = $.combine(goTo(next.part));
      return next.sentence < 0 ? moved : moved.evolve({ sentence: next.sentence });
    },
    RequestedClose: ($) =>
      isIdle($.model.booth) ? $.emit(TeleprompterEvents.RequestedClose()) : $.model,
    ClickedHearPart: ($) => {
      if (!isIdle($.model.booth)) return $.model;
      return $.model.playback._tag === "Playing"
        ? $.combine(silence)
        : $.combine(playFrom(0, true));
    },
    RequestedPlayPart: ($) => {
      if (!isIdle($.model.booth)) return $.model;
      const selected = selectedSentence($.props, $.model);
      return $.combine(playFrom(Math.max(0, selected), selected < 0));
    },
    ClickedSentence: ($, { position }) => {
      if ($.model.booth._tag !== "Review") return $.model;
      const { playback } = $.model;
      return playback._tag === "Playing" && playback.position === position
        ? $.combine(silence)
        : $.combine(playFrom(position, false));
    },
    CompletedPlayLine: ($) => {
      const { playback } = $.model;
      if (playback._tag !== "Playing") return $.model;
      return playback.through
        ? $.combine(playFrom(playback.position + 1, true))
        : $.evolve({ playback: SILENT });
    },
    RequestedSmallerText: ($) => $.combine(resize(-0.1)),
    RequestedLargerText: ($) => $.combine(resize(0.1)),
    ChangedLoudness: ($, { loudness }) => $.evolve({ loudness }),
  },
  subscriptions: ({ model, props }) => [
    (model.mic._tag === "Asking" || model.mic._tag === "Open") &&
      Subscription.make("HoldMic", [model.device, model.camera] as const, holdMic),
    model.booth._tag === "CountingDown" && Subscription.make("CountIn", model.take, () => countIn),
    model.booth._tag === "Recording" &&
      Subscription.make("RecordingClock", model.take, () => ticks(CLOCK_MS)),
    model.booth._tag === "Recording" &&
      Subscription.make("FollowVoice", model.take, () =>
        followVoice(linesOf(props, model.part).map(draftSeconds)),
      ),
    HtmlSubscription.shortcuts(keys(model)),
  ],
  view,
});

// Everything the booth runs. A test passes fakes of the devices, the server and the storage.
export const teleprompterLayer = <R = never>(
  studio: Layer.Layer<Studio>,
  client: Layer.Layer<EditorClient, never, R>,
  preferences: Layer.Layer<Preferences>,
) =>
  Layer.mergeAll(
    StartRecorder.layer,
    UploadTake.layer,
    UndoTake.layer,
    PlayLine.layer,
    JumpGuide.layer,
    WritePreference.layer,
  ).pipe(Layer.provideMerge(Layer.mergeAll(studio, client, preferences)));

// The editor's connection, passed on: the editor provides one for every component below it.
const editorsClient = Layer.effect(
  EditorClient,
  Effect.gen(function* () {
    return yield* EditorClient;
  }),
);

// The booth's devices are its own: they open with it and close with it.
export const Teleprompter = TeleprompterNoDeps.pipe(
  Component.provide(
    teleprompterLayer(Studio.layerBrowser, editorsClient, Preferences.layerBrowser),
  ),
);
