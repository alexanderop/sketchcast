// The media panel: the open video's pictures and recordings as cards. A card is clicked to put
// its file into the selected scene, or a picture is dragged onto a whiteboard on the picture.
// "Add files", or files dropped anywhere on the panel, go up the way every upload of the editor
// does, and appear here once they are stored.
import { Mount, UiSchema } from "@effect/ui";
import { FileDrop as KitFileDrop, FileDropRejectReason } from "@effect/ui-kit";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { SceneData } from "./domain/Draft.ts";
import { CLIP_TYPES, SHOT_TYPES, libraryRefusalOf } from "./drop.logic.ts";
import {
  applyFile,
  blockedOf,
  carriedOf,
  detailOf,
  groupsOf,
  ratioOf,
  shortName,
  sizeOf,
  takesOf,
  urlOf,
  usedIn,
  type MediaFile,
  type MediaGroup,
} from "./Media.logic.ts";
import { PICTURE } from "./Transitions.logic.ts";
import * as UI from "./ui/Controls.ts";
import "./Media.css";

const MediaProps = Schema.Struct({
  // The video, whose folder the files are in.
  name: Schema.String,
  // The selected scene; none when nothing is selected.
  scene: Schema.optional(SceneData),
  shots: Schema.Array(Schema.String),
  images: Schema.Array(Schema.String),
  clips: Schema.Array(Schema.String),
  // A file is going up.
  uploading: Schema.Boolean,
});
export type MediaProps = typeof MediaProps.Type;

const Size = Schema.Struct({
  width: Schema.Number,
  height: Schema.Number,
  seconds: Schema.optionalKey(Schema.Number),
});

// What the browser measured of each file once its thumbnail loaded, by path. Nobody stores it.
const MediaModel = Schema.Struct({ sizes: Schema.Record(Schema.String, Size) });
type MediaModel = typeof MediaModel.Type;

const Files = Schema.Array(Schema.instanceOf(File));

const MediaMessage = UiSchema.TaggedEnum({
  ClickedCard: { path: Schema.String },
  MeasuredFile: {
    path: Schema.String,
    width: Schema.Number,
    height: Schema.Number,
    seconds: Schema.optionalKey(Schema.Number),
  },
  PickedFileDrop: { files: Files },
  RejectedFileDrop: { files: Files, reason: FileDropRejectReason },
});

export const MediaEvents = UiSchema.TaggedEnum({
  RequestedChange: { scene: SceneData },
  // The thing a click added, to select it.
  RequestedPick: { place: Schema.String },
  // A file to keep in the video's folder. The owner uploads it.
  RequestedUpload: { file: Schema.instanceOf(File) },
  // A file was refused; `reason` is the sentence for the note that says why.
  Rejected: { reason: Schema.String },
});
export type MediaEvents = typeof MediaEvents.Type;

type Measured = Extract<typeof MediaMessage.Type, { readonly _tag: "MeasuredFile" }>;

// One listener on the panel for its thumbnails and its drags. A thumbnail that loads says how
// large its file is. A picture card that is dragged carries its file and its shape, read from its
// thumbnail, so the picture lands with the right height on the whiteboard.
export const CarryMedia = Mount.makeStream("CarryMedia", {}, (node: HTMLElement) =>
  Stream.callback<Measured>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const measure = (el: Element) => {
          const path = el instanceof HTMLElement ? el.dataset["path"] : undefined;
          if (path === undefined) return;
          if (el instanceof HTMLImageElement && el.naturalWidth > 0)
            Queue.offerUnsafe(
              queue,
              MediaMessage.MeasuredFile({
                path,
                width: el.naturalWidth,
                height: el.naturalHeight,
              }),
            );
          if (el instanceof HTMLVideoElement && el.videoWidth > 0)
            Queue.offerUnsafe(
              queue,
              MediaMessage.MeasuredFile({
                path,
                width: el.videoWidth,
                height: el.videoHeight,
                ...(Number.isFinite(el.duration) ? { seconds: el.duration } : {}),
              }),
            );
        };
        const loaded = (event: Event) => {
          if (event.target instanceof Element) measure(event.target);
        };
        const start = (event: DragEvent) => {
          const card =
            event.target instanceof Element
              ? event.target.closest<HTMLElement>("[data-drag='picture']")
              : null;
          const path = card?.dataset["path"];
          if (!card || !path || !event.dataTransfer) return;
          const image = card.querySelector("img");
          const ratio =
            image && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 0;
          event.dataTransfer.setData(PICTURE, carriedOf(path, ratio));
          event.dataTransfer.effectAllowed = "copy";
        };
        // Loads do not bubble, so they are heard on the way down.
        node.addEventListener("load", loaded, true);
        node.addEventListener("loadedmetadata", loaded, true);
        node.addEventListener("dragstart", start);
        node.querySelectorAll("img[data-path], video[data-path]").forEach(measure);
        return () => {
          node.removeEventListener("load", loaded, true);
          node.removeEventListener("loadedmetadata", loaded, true);
          node.removeEventListener("dragstart", start);
        };
      }),
      (remove) => Effect.sync(remove),
    ),
  ),
);

const MediaDef = Html.component({
  name: "Media",
  restore: false,
  props: MediaProps,
  model: MediaModel,
  message: MediaMessage,
  events: MediaEvents,
});

const ACCEPT = [...SHOT_TYPES.split(","), ...CLIP_TYPES.split(",")];

const thumbnail = MediaDef.fragment((h, file: MediaFile) => {
  const src = urlOf(h.props.name, file.path);
  return file.kind === "picture"
    ? h.img.attrs({
        src,
        alt: "",
        loading: "lazy",
        draggable: "false",
        "data-path": file.path,
      })
    : // A moment in, so the poster is a frame of the recording and not a black first one.
      h.video.attrs({
        src: `${src}#t=0.5`,
        preload: "metadata",
        muted: "",
        playsinline: "",
        "data-path": file.path,
      });
});

const card = MediaDef.fragment((h, file: MediaFile, sizes: MediaModel["sizes"]) => {
  const { scene } = h.props;
  const blocked = blockedOf(scene, file);
  const used = usedIn(scene, file.path);
  const size = sizeOf(sizes[file.path], file.kind);
  // Only a whiteboard takes a drop on the picture.
  const carried = blocked === undefined && scene?.type === "canvas";
  const button = h.button
    .key(file.path)
    .attr("type", "button")
    .class("card", used && "used", blocked !== undefined && "off")
    .attr("data-path", file.path)
    .attr("aria-label", file.name)
    .attr("aria-disabled", blocked === undefined ? undefined : "true")
    .attr(
      "title",
      [
        file.path,
        detailOf(sizes[file.path]),
        blocked ?? (carried ? "Click, or drag it onto the picture" : "Click to use it"),
      ]
        .filter((line) => line !== "")
        .join("\n"),
    )
    .on("click", MediaMessage.ClickedCard({ path: file.path }));
  return (carried ? button.attrs({ draggable: "true", "data-drag": "picture" }) : button).children(
    h.span
      .class("stage")
      .attr("aria-hidden", "true")
      .children(
        thumbnail(h, file),
        used && h.i.class("mark").attr("title", "Used in this scene").children("in use"),
      ),
    h.span
      .class("name")
      .children(
        h.span.class("file").children(shortName(file.name)),
        h.span.class("size").children(size),
      ),
  );
});

const group = MediaDef.fragment((h, each: MediaGroup, sizes: MediaModel["sizes"]) =>
  h.section
    .key(each.kind)
    .children(
      h.h3(each.title, h.span.class("count").children(String(each.files.length))),
      each.files.length === 0
        ? h.p
            .class("hint")
            .children(
              each.kind === "picture"
                ? "No pictures yet. Add a screenshot, or ask Claude to draw an illustration."
                : "No recordings yet. Add one, or record a demo with agent-browser.",
            )
        : h.div.class("grid").children(each.files.map((file) => card(h, file, sizes))),
    ),
);

export const Media = MediaDef.make({
  init: () => ({ sizes: {} }),
  update: {
    ClickedCard: ($, { path }) => {
      const file = groupsOf($.props)
        .flatMap((each) => each.files)
        .find((each) => each.path === path);
      const done = file && applyFile($.props.scene, file, ratioOf($.model.sizes[path]));
      if (done === undefined) return $.model;
      const changed = $.emit(MediaEvents.RequestedChange({ scene: done.scene }));
      return done.pick === undefined
        ? changed
        : changed.emit(MediaEvents.RequestedPick({ place: done.pick }));
    },
    MeasuredFile: ($, { _tag: _, path, ...size }) =>
      $.evolve({ sizes: (sizes) => ({ ...sizes, [path]: size }) }),
    // The kit already checked the types; the size is checked here.
    PickedFileDrop: ($, { files }) =>
      $.emit(
        ...files.map((file) => {
          const refused = libraryRefusalOf(file);
          return refused === undefined
            ? MediaEvents.RequestedUpload({ file })
            : MediaEvents.Rejected({ reason: refused });
        }),
      ),
    RejectedFileDrop: ($, { files: [file] }) =>
      file === undefined
        ? $.model
        : $.emit(
            MediaEvents.Rejected({
              reason: libraryRefusalOf(file) ?? "That file cannot be added here",
            }),
          ),
  },
  view: (h, model) =>
    KitFileDrop(h, {
      props: { accept: ACCEPT, multiple: true },
      onEmit: {
        Picked: ({ files }) => MediaMessage.PickedFileDrop({ files }),
        Rejected: ({ files, reason }) => MediaMessage.RejectedFileDrop({ files, reason }),
      },
      view: (fileDrop) =>
        fileDrop
          .root(h.div)
          .attr("data-c", "Media")
          .onMount(CarryMedia())
          .children(
            h.div.class("top").children(
              h.p.class("lead").children(takesOf(h.props.scene)),
              fileDrop
                .trigger(UI.Button(h, "default", "small"))
                .attr("title", "Pictures go to shots/, recordings to clips/. Or drop files here.")
                .children(h.props.uploading ? "Adding…" : "Add files"),
            ),
            groupsOf(h.props).map((each) => group(h, each, model.sizes)),
          ),
    }),
});
