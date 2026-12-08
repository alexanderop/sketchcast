// The settings of the whole video, behind one gear: the title, the target length, sound and
// music, the words the AI voice needs help with, and the thumbnail and the Short. They open as a
// popover; Escape, a click outside and leaving the window ask to close it, and the focus goes back
// to the gear.
import { UiSchema } from "@effect/ui";
import { Popover } from "@effect/ui-kit";
import { Html, HtmlSubscription } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { FORMATS } from "./aiRequests.ts";
import { DraftVideo, setSetting } from "./domain/Draft.ts";
import { MadeAs } from "./domain/Editor.ts";
import { CAMERA_LOOKS, cameraOfChoice, choiceOfCamera } from "./Place.logic.ts";
import { wordsIn } from "./scenes.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import { pronounceWith, targetFrom, thumbnailWith } from "./VideoSettings.logic.ts";
import "./VideoSettings.css";

export const VideoSettingsProps = Schema.Struct({
  draft: DraftVideo,
  // The video's folder name, for the links to the made thumbnail and Short.
  name: Schema.String,
  // The screenshots in the video's folder, for the thumbnail's picture.
  shots: Schema.Array(Schema.String),
  // A slow job runs, or the script has problems: nothing new can be made from it.
  blocked: Schema.Boolean,
  // The made thumbnail's path in the folder, or "" before one is made.
  thumbnail: Schema.String,
  // The made Short's path in the folder (with a `?` version), or "" before one is made.
  short: Schema.String,
  // The panel is open. The owner keeps it, so the command palette can open it too.
  open: Schema.Boolean,
});
export type VideoSettingsProps = typeof VideoSettingsProps.Type;

// The word being added, and the part the Short is made from (0 is the whole video).
const VideoSettingsModel = Schema.Struct({
  tip: Schema.NullOr(Schema.String),
  word: Schema.String,
  spelling: Schema.String,
  shortPart: Schema.Number,
});

const Field = Schema.Literals(["text", "kicker", "image"]);

export const VideoSettingsMessage = UiSchema.TaggedEnum({
  RequestedOpenPanel: {},
  RequestedClosePanel: {},
  // A click into the monitor lands in its frame, which the page cannot see. The window loses
  // focus then, so that closes the panel too.
  BlurredWindow: {},
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  UpdatedTitle: { value: Schema.String },
  ToggledManual: { checked: Schema.Boolean },
  PickedFormat: { value: Schema.String },
  UpdatedTargetSeconds: { value: Schema.String },
  ToggledSound: { checked: Schema.Boolean },
  PickedCamera: { value: Schema.String },
  ToggledCaptions: { checked: Schema.Boolean },
  ChoseMusicFiles: { files: Schema.Array(Schema.instanceOf(File)) },
  ClickedRemoveMusic: {},
  UpdatedMusicVolume: { value: Schema.String },
  ChangedSpelling: { word: Schema.String, value: Schema.String },
  ClickedRemoveWord: { word: Schema.String },
  UpdatedNewWord: { value: Schema.String },
  UpdatedNewSpelling: { value: Schema.String },
  SubmittedWord: {},
  UpdatedThumbnail: { field: Field, value: Schema.String },
  ClickedMakeThumbnail: {},
  PickedShortPart: { value: Schema.String },
  ClickedMakeShort: {},
});

export const VideoSettingsEvents = UiSchema.TaggedEnum({
  RequestedOpen: {},
  RequestedClose: {},
  // The draft with one setting changed. The owner replaces its draft and saves.
  RequestedChange: { draft: DraftVideo },
  // A music file was picked. The owner uploads it and sets `music`.
  PickedMusic: { file: Schema.instanceOf(File) },
  RequestedRemoveMusic: {},
  RequestedThumbnail: {},
  // `part` counts from 1; 0 is the whole video.
  RequestedShort: { part: Schema.Number },
});
export type VideoSettingsEvents = typeof VideoSettingsEvents.Type;

const MUSIC_VOLUME = 0.14;
const fileOf = (path: string) => path.split("?")[0]!.replace("out/", "");

export const VideoSettings = Html.component({
  name: "VideoSettings",
  restore: false,
  props: VideoSettingsProps,
  model: VideoSettingsModel,
  message: VideoSettingsMessage,
  events: VideoSettingsEvents,
}).make({
  init: () => ({ tip: null, word: "", spelling: "", shortPart: 0 }),
  update: {
    RequestedOpenPanel: ($) => $.emit(VideoSettingsEvents.RequestedOpen()),
    RequestedClosePanel: ($) => $.emit(VideoSettingsEvents.RequestedClose()),
    BlurredWindow: ($) => ($.props.open ? $.emit(VideoSettingsEvents.RequestedClose()) : $.model),
    RequestedOpenTip: ($, { key }) => $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
    UpdatedTitle: ($, { value }) =>
      $.emit(VideoSettingsEvents.RequestedChange({ draft: { ...$.props.draft, title: value } })),
    ToggledManual: ($, { checked }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting($.props.draft, "manual", checked || undefined),
        }),
      ),
    // "both" is the script without a format.
    PickedFormat: ($, { value }) => {
      const format = Schema.decodeUnknownOption(MadeAs)(value);
      if (format._tag === "None") return $.model;
      return $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting(
            $.props.draft,
            "format",
            format.value === "both" ? undefined : format.value,
          ),
        }),
      );
    },
    UpdatedTargetSeconds: ($, { value }) => {
      const target = targetFrom(value);
      if (target === $.props.draft.targetSeconds) return $.model;
      return $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting($.props.draft, "targetSeconds", target),
        }),
      );
    },
    ToggledSound: ($, { checked }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting($.props.draft, "sound", checked ? undefined : false),
        }),
      ),
    PickedCamera: ($, { value }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting($.props.draft, "camera", cameraOfChoice($.props.draft.camera, value)),
        }),
      ),
    ToggledCaptions: ($, { checked }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting($.props.draft, "captions", checked ? undefined : false),
        }),
      ),
    ChoseMusicFiles: ($, { files: [file] }) =>
      file === undefined ? $.model : $.emit(VideoSettingsEvents.PickedMusic({ file })),
    ClickedRemoveMusic: ($) => $.emit(VideoSettingsEvents.RequestedRemoveMusic()),
    UpdatedMusicVolume: ($, { value }) => {
      const music = $.props.draft.music;
      if (music === undefined) return $.model;
      return $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting($.props.draft, "music", { ...music, volume: Number(value) }),
        }),
      );
    },
    ChangedSpelling: ($, { word, value }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting(
            $.props.draft,
            "pronounce",
            pronounceWith($.props.draft.pronounce, word, value),
          ),
        }),
      ),
    ClickedRemoveWord: ($, { word }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting(
            $.props.draft,
            "pronounce",
            pronounceWith($.props.draft.pronounce, word, undefined),
          ),
        }),
      ),
    UpdatedNewWord: ($, { value }) => $.evolve({ word: value }),
    UpdatedNewSpelling: ($, { value }) => $.evolve({ spelling: value }),
    SubmittedWord: ($) => {
      const word = $.model.word.trim();
      const spelling = $.model.spelling.trim();
      if (!word || !spelling) return $.model;
      return $.evolve({ word: "", spelling: "" }).emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting(
            $.props.draft,
            "pronounce",
            pronounceWith($.props.draft.pronounce, word, spelling),
          ),
        }),
      );
    },
    UpdatedThumbnail: ($, { field, value }) =>
      $.emit(
        VideoSettingsEvents.RequestedChange({
          draft: setSetting(
            $.props.draft,
            "thumbnail",
            thumbnailWith($.props.draft.thumbnail, field, value),
          ),
        }),
      ),
    ClickedMakeThumbnail: ($) =>
      $.props.blocked ? $.model : $.emit(VideoSettingsEvents.RequestedThumbnail()),
    PickedShortPart: ($, { value }) => $.evolve({ shortPart: Number(value) }),
    ClickedMakeShort: ($) =>
      $.props.blocked
        ? $.model
        : $.emit(VideoSettingsEvents.RequestedShort({ part: $.model.shortPart })),
  },
  view: (h, model) => {
    const { draft, name, shots, blocked, thumbnail, short } = h.props;
    const words = wordsIn(draft.thumbnail?.text ?? "");
    const media = (path: string) => `/media/${name}/file/${path}`;
    const panel = [
      h.section.children(
        h.h2("Video"),
        h.label.children(
          h.span("Title"),
          h.input
            .value(draft.title)
            .on("input", ({ value }) => VideoSettingsMessage.UpdatedTitle({ value })),
        ),
        h.label.children(
          h.span("Made as"),
          h.select
            .value(draft.format ?? "both")
            .on("change", ({ value }) => VideoSettingsMessage.PickedFormat({ value }))
            .children(
              FORMATS.map((each) =>
                h.option.key(each.value).attr("value", each.value).children(each.label),
              ),
            ),
        ),
        h.label.children(
          h.span("Target length (seconds)"),
          h.input
            .attrs({ type: "number", min: "1", step: "1" })
            .value(draft.targetSeconds === undefined ? "" : String(draft.targetSeconds))
            .on("input", ({ value }) => VideoSettingsMessage.UpdatedTargetSeconds({ value })),
        ),
        h.label.class("check").children(
          h.input
            .attr("type", "checkbox")
            .checked(draft.manual === true)
            .on("change", ({ checked }) => VideoSettingsMessage.ToggledManual({ checked })),
          " Manual narration (unrecorded sentences stay silent)",
        ),
        h.label.class("check").children(
          h.input
            .attr("type", "checkbox")
            .checked(draft.sound !== false)
            .on("change", ({ checked }) => VideoSettingsMessage.ToggledSound({ checked })),
          " Sound effects when things move",
        ),
      ),
      // You on camera, on every scene that does not say otherwise, and the words of a Short.
      h.section.children(
        h.h2("Camera and captions"),
        h.label.children(
          h.span.children(
            "Camera ",
            h.em(
              draft.format === "full"
                ? "when a take was filmed"
                : "in a Short, a bubble takes the lower half",
            ),
          ),
          h.select
            .value(choiceOfCamera(draft.camera) || "small circle")
            .on("change", ({ value }) => VideoSettingsMessage.PickedCamera({ value }))
            .children(
              CAMERA_LOOKS.map(([value, label]) =>
                h.option.key(value).attr("value", value).children(label),
              ),
            ),
        ),
        draft.format !== "full" &&
          h.label.class("check").children(
            h.input
              .attr("type", "checkbox")
              .checked(draft.captions !== false)
              .on("change", ({ checked }) => VideoSettingsMessage.ToggledCaptions({ checked })),
            " Captions in the Short (each sentence as text on the picture)",
          ),
      ),
      h.section.children(
        h.h2("Music"),
        h.p.class("music", "meta").children(
          draft.music ? draft.music.file.replace("music/", "") : "none",
          h.label.class("link").children(
            draft.music ? "change" : "add",
            h.input
              .attrs({ type: "file", accept: "audio/mpeg,audio/wav,audio/mp4", hidden: "" })
              .value("")
              .on("change", ({ files }) => VideoSettingsMessage.ChoseMusicFiles({ files })),
          ),
          draft.music !== undefined &&
            h.button
              .attr("type", "button")
              .class("link")
              .on("click", VideoSettingsMessage.ClickedRemoveMusic())
              .children("remove"),
        ),
        draft.music !== undefined &&
          h.label.children(
            h.span.children(
              "Music volume ",
              h.em(`${Math.round((draft.music.volume ?? MUSIC_VOLUME) * 100)}%`),
            ),
            h.input
              .attrs({ type: "range", min: "0.02", max: "0.5", step: "0.02" })
              .value(String(draft.music.volume ?? MUSIC_VOLUME))
              .on("input", ({ value }) => VideoSettingsMessage.UpdatedMusicVolume({ value })),
          ),
      ),
      h.section.class("says").children(
        h.h2("How the AI voice says a word"),
        Object.entries(draft.pronounce ?? {}).map(([word, spelling]) =>
          h.div
            .key(`word-${word}`)
            .class("say")
            .children(
              h.b(word),
              h.input
                .value(spelling)
                .attr("aria-label", `How to say ${word}`)
                .on("change", ({ value }) => VideoSettingsMessage.ChangedSpelling({ word, value })),
              h.button
                .attr("type", "button")
                .class("link")
                .attr("aria-label", `Remove ${word}`)
                .on("click", VideoSettingsMessage.ClickedRemoveWord({ word }))
                .children("✕"),
            ),
        ),
        h.form
          .class("say")
          .on("submit", VideoSettingsMessage.SubmittedWord())
          .children(
            h.input
              .attrs({ placeholder: "WebMCP", "aria-label": "Word" })
              .value(model.word)
              .on("input", ({ value }) => VideoSettingsMessage.UpdatedNewWord({ value })),
            h.input
              .attrs({ placeholder: "web M C P", "aria-label": "How to say it" })
              .value(model.spelling)
              .on("input", ({ value }) => VideoSettingsMessage.UpdatedNewSpelling({ value })),
            h.button
              .attr("type", "submit")
              .class("link")
              .disabled(!model.word.trim() || !model.spelling.trim())
              .children("add"),
          ),
      ),
      h.section.children(
        // A video made in one shape has no Short to cut: a Short-only video exports as one.
        h.h2(draft.format === undefined ? "Thumbnail and Short" : "Thumbnail"),
        h.label.children(
          h.span.children(
            "Thumbnail words ",
            h.em.class(words > 5 && "over").children(`${words} / 5`),
          ),
          h.input
            .value(draft.thumbnail?.text ?? "")
            .attr("placeholder", draft.title.split(/\s+/).slice(0, 5).join(" "))
            .on("input", ({ value }) =>
              VideoSettingsMessage.UpdatedThumbnail({ field: "text", value }),
            ),
        ),
        h.label.children(
          h.span.children("Small line above ", h.em("optional")),
          h.input
            .value(draft.thumbnail?.kicker ?? "")
            .disabled(!draft.thumbnail)
            .attr("placeholder", "NEW IN NUXT")
            .on("input", ({ value }) =>
              VideoSettingsMessage.UpdatedThumbnail({ field: "kicker", value }),
            ),
        ),
        h.label.children(
          h.span.children("Picture next to the words ", h.em("optional")),
          h.select
            .value(draft.thumbnail?.image ?? "")
            .disabled(!draft.thumbnail)
            .on("change", ({ value }) =>
              VideoSettingsMessage.UpdatedThumbnail({ field: "image", value }),
            )
            .children(
              h.option.key("none").attr("value", "").children("none"),
              shots.map((shot) => h.option.key(shot).attr("value", `shots/${shot}`).children(shot)),
            ),
        ),
        h.button
          .attr("type", "button")
          .class("btn")
          .disabled(blocked)
          .on("click", VideoSettingsMessage.ClickedMakeThumbnail())
          .children("Make thumbnail"),
        thumbnail !== "" &&
          h.a
            .attrs({
              href: media(thumbnail),
              download: "thumbnail.png",
              title: "Click to download",
            })
            .children(h.img.class("thumb").attrs({ src: media(thumbnail), alt: "The thumbnail" })),
        draft.format === undefined && [
          h.label.children(
            h.span.children("Vertical Short ", h.em("9:16, laid out again, with captions")),
            h.select
              .value(String(model.shortPart))
              .on("change", ({ value }) => VideoSettingsMessage.PickedShortPart({ value }))
              .children(
                h.option.key("whole").attr("value", "0").children("the whole video"),
                draft.parts.map((part, p) =>
                  h.option
                    .key(`part-${p}`)
                    .attr("value", String(p + 1))
                    .children(`part ${p + 1}: ${part.name}`),
                ),
              ),
          ),
          h.button
            .attr("type", "button")
            .class("btn")
            .disabled(blocked)
            .on("click", VideoSettingsMessage.ClickedMakeShort())
            .children("Make Short"),
          short !== "" &&
            h.a
              .class("link")
              .attrs({ href: media(short), download: fileOf(short) })
              .children(`Download ${fileOf(short)}`),
        ],
      ),
    ];
    return h.span.attr("data-c", "VideoSettings").children(
      Popover(h, {
        props: {
          open: h.props.open,
          side: "bottom",
          align: "end",
          sideOffset: 6,
          collisionPadding: 8,
        },
        onEmit: {
          RequestedOpen: () => VideoSettingsMessage.RequestedOpenPanel(),
          RequestedClose: () => VideoSettingsMessage.RequestedClosePanel(),
          Settled: () => undefined,
        },
        view: (popover) =>
          h.span.class("anchor").children(
            Tip(
              h,
              popover
                .trigger({ element: h.button.class("gear").attr("aria-label", "Video settings") })
                .children(
                  h.svg
                    .attrs({
                      viewBox: "0 0 20 20",
                      width: "17",
                      height: "17",
                      "aria-hidden": "true",
                    })
                    .children(
                      h.circle.attrs({
                        cx: "10",
                        cy: "10",
                        r: "7",
                        fill: "none",
                        stroke: "currentColor",
                        "stroke-width": "2.6",
                        "stroke-dasharray": "2.75 2.75",
                      }),
                      h.circle.attrs({
                        cx: "10",
                        cy: "10",
                        r: "5.2",
                        fill: "none",
                        stroke: "currentColor",
                        "stroke-width": "1.8",
                      }),
                      h.circle.attrs({ cx: "10", cy: "10", r: "1.8", fill: "currentColor" }),
                    ),
                ),
              {
                key: "gear",
                text: "Video settings",
                open: model.tip === "gear",
                onRequestedOpen: VideoSettingsMessage.RequestedOpenTip({ key: "gear" }),
                onRequestedClose: VideoSettingsMessage.RequestedCloseTip({ key: "gear" }),
              },
            ),
            popover
              .portal(h.dialog.class("portal"))
              ?.children(
                popover
                  .positioner(h.div.class("positioner"))
                  .children(
                    popover
                      .popup(h.div.class("settings").attr("aria-label", "Video settings"))
                      .children(panel),
                  ),
              ),
          ),
      }),
    );
  },
  subscriptions: ({ props }) => [
    props.open && HtmlSubscription.onWindow("blur", VideoSettingsMessage.BlurredWindow()),
  ],
});
