// The layers list of a blocks scene or a canvas: one row per thing, with when it is on the picture.
// A row selects its thing, also one that is hidden at the playhead and so cannot be clicked on the
// picture; the eye also moves the playhead to where the thing is seen whole. The owner keeps the
// selection and the playhead, so both are requests.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { SceneData } from "./domain/Draft.ts";
import { layersOf, type Layer } from "./Layers.logic.ts";
import "./Layers.css";

const LayersProps = Schema.Struct({
  scene: SceneData,
  // The playhead, in seconds into the video.
  time: Schema.Number,
  // When the scene's sentences start and when it ends; left out until the picture is built.
  timing: Schema.optionalKey(
    Schema.Struct({ starts: Schema.Array(Schema.Number), end: Schema.Number }),
  ),
  // What is selected, as the field it names, such as `item:box` or `item:box:text`.
  picked: Schema.optionalKey(Schema.String),
});
export type LayersProps = typeof LayersProps.Type;

const LayersMessage = UiSchema.TaggedEnum({
  ClickedLayer: { id: Schema.String },
  ClickedEye: { id: Schema.String },
});

export const LayersEvents = UiSchema.TaggedEnum({
  Picked: { place: Schema.String },
  RequestedShow: { place: Schema.String, time: Schema.Number },
});
export type LayersEvents = typeof LayersEvents.Type;

const LayersDef = Html.component({
  name: "Layers",
  restore: false,
  props: LayersProps,
  model: Schema.Struct({}),
  message: LayersMessage,
  events: LayersEvents,
});

const layersFrom = (props: LayersProps) =>
  layersOf(props.scene, props.timing, props.time, props.picked);

const eyeTitle = (layer: Layer) =>
  layer.show._tag === "Never"
    ? layer.show.why
    : layer.show._tag === "Here"
      ? `${layer.id} is on the picture now: select it`
      : `Move the playhead to where ${layer.id} is seen whole, and select it`;

const nameOf = (layer: Layer) =>
  [
    `${layer.kind} ${layer.id}`,
    layer.label,
    layer.when,
    layer.visible === false ? "not on the picture now" : "",
  ]
    .filter(Boolean)
    .join(", ");

const eye = LayersDef.fragment((h) =>
  h.svg
    .attr("viewBox", "0 0 16 16")
    .attr("aria-hidden", "true")
    .children(
      h.path.attr("d", "M1.5 8C3 5 5.3 3.5 8 3.5S13 5 14.5 8C13 11 10.7 12.5 8 12.5S3 11 1.5 8Z"),
      h.path.class("pupil").attr("d", "M8 6a2 2 0 1 1 0 4a2 2 0 1 1 0-4Z"),
    ),
);

const row = LayersDef.fragment((h, layer: Layer) =>
  h.li
    .key(layer.id)
    .attr("data-layer", layer.id)
    .class(layer.picked && "on", layer.visible === false && "off")
    .children(
      h.button
        .attr("type", "button")
        .class("pick")
        .attr("aria-label", nameOf(layer))
        .attr("aria-current", layer.picked ? "true" : undefined)
        .attr("title", `${layer.kind} ${layer.id}: ${layer.when}`)
        .on("click", LayersMessage.ClickedLayer({ id: layer.id }))
        .children(
          h.span.class("sign").attr("aria-hidden", "true").children(layer.sign),
          h.span.class("id").children(layer.id),
          h.span.class("label").children(layer.label),
          h.span.class("when").children(layer.when),
        ),
      // A thing that is never seen keeps its eye, so the eye can say why.
      h.button
        .attr("type", "button")
        .class("eye")
        .attr("aria-label", `Show ${layer.id}`)
        .attr("title", eyeTitle(layer))
        .attr("aria-disabled", layer.show._tag === "Never" ? "true" : undefined)
        .on("click", LayersMessage.ClickedEye({ id: layer.id }))
        .children(eye(h)),
    ),
);

export const Layers = LayersDef.make({
  init: () => ({}),
  update: ($, message) => {
    const layer = layersFrom($.props).find((each) => each.id === message.id);
    if (layer === undefined) return $.model;
    return LayersMessage.match(message, {
      ClickedLayer: () => $.emit(LayersEvents.Picked({ place: layer.place })),
      ClickedEye: () =>
        layer.show._tag === "Seek"
          ? $.emit(LayersEvents.RequestedShow({ place: layer.place, time: layer.show.time }))
          : layer.show._tag === "Here"
            ? $.emit(LayersEvents.Picked({ place: layer.place }))
            : $.model,
    });
  },
  view: (h) => {
    const layers = layersFrom(h.props);
    return h.div
      .attr("data-c", "Layers")
      .children(
        h.p
          .class("head")
          .children(
            h.span("Layers"),
            h.small(
              h.props.scene.type === "canvas"
                ? "In drawing order: the last one is in front."
                : "In the order of the layout.",
            ),
          ),
        h.ol.attr("aria-label", "Layers").children(layers.map((layer) => row(h, layer))),
      );
  },
});
