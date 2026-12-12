// The screenshot and the recording fields of SceneForm.
import { Mount } from "@effect/ui";

import { Camera } from "./Camera.ts";
import { CLIP_TYPES, SHOT_TYPES } from "./drop.logic.ts";
import { FileDrop } from "./FileDrop.ts";
import {
  SceneFormDef,
  SceneFormMessage,
  ShowClipFrame,
  TrackPicker,
  type SceneFormModel,
} from "./SceneForm.def.ts";
import { labelField } from "./SceneForm.fields.ts";
import { regionOf, textOf } from "./SceneForm.logic.ts";

const fileDrop = SceneFormDef.fragment((h, scene: "shot" | "clip") =>
  FileDrop(h, {
    key: scene,
    props: {
      scene,
      accept: scene === "shot" ? SHOT_TYPES : CLIP_TYPES,
      label:
        scene === "shot"
          ? "Drop a screenshot, or click to pick one"
          : "Drop a recording, or click to pick one",
      types: scene === "shot" ? "PNG, JPG, WebP" : "WebM, MP4, MOV",
      busy: h.props.uploading === true,
    },
    onEmit: {
      Chose: ({ file }) => SceneFormMessage.ChoseFileDrop({ file }),
      Rejected: ({ reason }) => SceneFormMessage.RejectedFileDrop({ reason }),
    },
  }),
);

// A file the video holds, as a `<select>` of its folder. A scene without one offers "choose…".
const fileSelect = SceneFormDef.fragment(
  (h, field: "image" | "video", folder: string, files: ReadonlyArray<string>) => {
    const value = textOf(h.props.scene, field);
    // A file of another folder, such as an illustration of images/ picked in the media panel.
    const other = value !== "" && !files.some((file) => `${folder}/${file}` === value);
    return h.select
      .value(value)
      .on("change", ({ value }) => SceneFormMessage.UpdatedField({ field, value }))
      .children(
        !value && h.option.key("").attr("value", "").children("choose…"),
        other && h.option.key(value).attr("value", value).children(value),
        files.map((file) => h.option.key(file).attr("value", `${folder}/${file}`).children(file)),
      );
  },
);

const pct = (share: number) => `${share * 100}%`;

export const shotFields = SceneFormDef.fragment((h, model: SceneFormModel) => {
  const scene = h.props.scene;
  const image = textOf(scene, "image");
  const zoom = regionOf(scene);
  // While a drag runs, the zoom it draws shows in place of the saved one.
  const region = model.region ?? zoom;
  return [
    h.div
      .class("inline")
      .children(
        h.label.children(h.span("Screenshot"), fileSelect(h, "image", "shots", h.props.shots)),
      ),
    fileDrop(h, "shot"),
    h.div.class("field").children(
      h.span("Zoom region ", h.em(zoom ? "drag to change" : "drag on the image to set")),
      image &&
        h.div
          .class("picker")
          .attr("data-field", "focus")
          .attr("tabindex", "-1")
          .onMount(
            TrackPicker().pipe(
              Mount.map((event) =>
                event._tag === "Pressed"
                  ? SceneFormMessage.PressedPicker({ x: event.x, y: event.y })
                  : event._tag === "Dragged"
                    ? SceneFormMessage.DraggedPicker({ x: event.x, y: event.y })
                    : SceneFormMessage.ReleasedPicker(),
              ),
            ),
          )
          .children(
            h.img.attrs({
              src: `/media/${h.props.name}/file/${image}`,
              alt: "",
              draggable: "false",
            }),
            region &&
              h.span.class("region").style({
                left: pct(region.x),
                top: pct(region.y),
                width: pct(region.w),
                height: pct(region.h),
              }),
          ),
      zoom &&
        h.button
          .attr("type", "button")
          .class("btn", "ghost", "small")
          .on("click", SceneFormMessage.ClickedRemoveZoom())
          .children("Remove the zoom"),
    ),
    labelField(h),
  ];
});

export const clipFields = SceneFormDef.fragment((h, model: SceneFormModel) => {
  const scene = h.props.scene;
  const video = textOf(scene, "video");
  const region = model.region ?? regionOf(scene);
  const from = Number(scene["from"] ?? 0);
  const sound = scene["sound"] === true;
  return [
    h.div
      .class("inline")
      .children(
        h.label.children(h.span("Recording"), fileSelect(h, "video", "clips", h.props.clips)),
      ),
    fileDrop(h, "clip"),
    h.button
      .attr("type", "button")
      .class("btn", "ghost", "small")
      .on("click", SceneFormMessage.ClickedCamera())
      .children(model.filming ? "Close the camera" : "Film yourself for this scene"),
    model.filming &&
      Camera(h, { onEmit: { Filmed: ({ file }) => SceneFormMessage.FilmedCamera({ file }) } }),
    video &&
      h.div.class("field").children(
        h.span(
          "Where it starts ",
          h.em(
            `${from.toFixed(1)} s of ${model.clipLength.toFixed(1)} s · drag to trim the beginning`,
          ),
        ),
        h.small("Drag on the recording to zoom into a region."),
        h.div
          .class("picker")
          .attr("data-field", "focus")
          .onMount(
            TrackPicker().pipe(
              Mount.map((event) =>
                event._tag === "Pressed"
                  ? SceneFormMessage.PressedPicker({ x: event.x, y: event.y })
                  : event._tag === "Dragged"
                    ? SceneFormMessage.DraggedPicker({ x: event.x, y: event.y })
                    : SceneFormMessage.ReleasedPicker(),
              ),
            ),
          )
          .children(
            h.video
              .class("trim")
              .attrs({
                src: `/media/${h.props.name}/file/${video}`,
                muted: "",
                playsinline: "",
                preload: "auto",
              })
              .onMount(
                ShowClipFrame({ from }).pipe(
                  Mount.map((duration) => SceneFormMessage.LoadedClip({ duration })),
                ),
              ),
            region &&
              h.span.class("region").style({
                left: pct(region.x),
                top: pct(region.y),
                width: pct(region.w),
                height: pct(region.h),
              }),
          ),
        regionOf(scene) &&
          h.button
            .attr("type", "button")
            .class("btn", "ghost", "small")
            .on("click", SceneFormMessage.ClickedRemoveZoom())
            .children("Remove the zoom"),
        h.input
          .attrs({
            type: "range",
            min: "0",
            max: String(Math.max(0, model.clipLength - 0.5)),
            step: "0.1",
            "aria-label": "Where the recording starts",
          })
          .value(String(from))
          .on("input", ({ value }) => SceneFormMessage.MovedTrimmer({ value })),
        h.small(
          "The scene is as long as its sentence. The recording plays from here; if it is shorter than the sentence it is slowed down to fit.",
        ),
      ),
    labelField(h),
    h.label.class("check").children(
      h.input
        .attr("type", "checkbox")
        .checked(sound)
        .on("change", ({ checked }) => SceneFormMessage.ToggledSound({ checked })),
      " Keep its own sound (filmed footage of you talking)",
    ),
    sound &&
      h.small(
        "The scene lasts as long as the footage and gets no voice. Write what you say in it above: it becomes the caption and the subtitle.",
      ),
    h.small(
      "Record a demo with ",
      h.code(`agent-browser record start videos/${h.props.name}/clips/demo.webm <url>`),
      ", or ask Claude to.",
    ),
  ];
});
