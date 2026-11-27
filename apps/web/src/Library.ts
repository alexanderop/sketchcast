// The home of the app: every video as a card that says what its next step is, the one to
// continue with on top, and filters by what there is to do. Opening a video and starting a new
// one are requests to the owner.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { VideoSummary } from "./domain/State.ts";
import {
  countsOf,
  dayOf,
  FILTERS,
  kindOf,
  lengthOf,
  pathOf,
  shownOf,
  stepOf,
  type FilterId,
} from "./Library.logic.ts";
import "./Library.css";

const LibraryProps = Schema.Struct({
  videos: Schema.Array(VideoSummary),
  // The list has not arrived yet, or the server did not answer.
  loading: Schema.Boolean,
  unreachable: Schema.Boolean,
  // The video open last time in this browser: the one to continue with.
  lastVideo: Schema.NullOr(Schema.String),
});
export type LibraryProps = typeof LibraryProps.Type;

const Filter = Schema.Literals(FILTERS.map((filter) => filter.id));

// What you filter and search for. Nothing outside cares, so it stays here.
const LibraryModel = Schema.Struct({ filter: Filter, search: Schema.String });

const LibraryMessage = UiSchema.TaggedEnum({
  ClickedFilter: { filter: Filter },
  TypedSearch: { text: Schema.String },
  ClickedVideo: { name: Schema.String },
  ClickedNew: {},
});

export const LibraryEvents = UiSchema.TaggedEnum({
  Opened: { name: Schema.String },
  RequestedNew: {},
});
export type LibraryEvents = typeof LibraryEvents.Type;

const STATUS: ReadonlyArray<FilterId> = ["record", "render", "problems"];
const STYLES: ReadonlyArray<FilterId> = ["explainer", "tutorial", "report"];

export const Library = Html.component({
  name: "Library",
  restore: false,
  props: LibraryProps,
  model: LibraryModel,
  message: LibraryMessage,
  events: LibraryEvents,
}).make({
  init: () => ({ filter: "all" as const, search: "" }),
  update: {
    ClickedFilter: ($, { filter }) => $.evolve({ filter }),
    TypedSearch: ($, { text }) => $.evolve({ search: text }),
    ClickedVideo: ($, { name }) => $.emit(LibraryEvents.Opened({ name })),
    ClickedNew: ($) => $.emit(LibraryEvents.RequestedNew()),
  },
  view: (h, model) => {
    const { videos, lastVideo } = h.props;
    const counts = countsOf(videos);
    const shown = shownOf(videos, model.filter, model.search);
    const last = videos.find((video) => video.name === lastVideo);
    const picture = (video: VideoSummary) =>
      video.still
        ? h.img.attrs({ src: `/media/${video.name}/still/1`, alt: "", loading: "lazy" })
        : h.span.class("blank").attr("aria-hidden", "true").children(video.title.slice(0, 1));
    const filterButton = (id: FilterId) => {
      const filter = FILTERS.find((each) => each.id === id)!;
      return h.button
        .key(id)
        .attr("type", "button")
        .class("nav", model.filter === id && "on")
        .attr("aria-label", `${filter.label}, ${counts[id]} video${counts[id] === 1 ? "" : "s"}`)
        .attr("aria-pressed", model.filter === id ? "true" : "false")
        .on("click", LibraryMessage.ClickedFilter({ filter: id }))
        .children(h.span(filter.label), h.small(String(counts[id])));
    };
    return h.div.attr("data-c", "Library").children(
      h.nav
        .class("side")
        .attr("aria-label", "Filters")
        .children(
          h.p.class("brand").children("sketchcast"),
          filterButton("all"),
          h.p.class("label").children("To do"),
          STATUS.map(filterButton),
          h.p.class("label").children("Style"),
          STYLES.map(filterButton),
        ),
      h.main.children(
        h.header.children(
          h.h1("Videos"),
          h.input
            .attr("type", "search")
            .attr("aria-label", "Search videos")
            .attr("placeholder", "Search")
            .value(model.search)
            .on("input", ({ value }) => LibraryMessage.TypedSearch({ text: value })),
          h.button
            .attr("type", "button")
            .class("btn", "solid")
            .on("click", LibraryMessage.ClickedNew())
            .children("+ New video"),
        ),
        last !== undefined &&
          model.search === "" &&
          model.filter === "all" &&
          h.button
            .attr("type", "button")
            .class("continue")
            .attr("aria-label", `Continue with ${last.title}`)
            .on("click", LibraryMessage.ClickedVideo({ name: last.name }))
            .children(
              picture(last),
              h.span.class("about").children(
                h.span.class("meta").children("Continue where you left off"),
                h.strong(last.title),
                h.span
                  .class("path")
                  .attr("aria-hidden", "true")
                  .children(
                    pathOf(last).map((state, index) => h.i.key(String(index)).class(state)),
                  ),
                h.span.class("meta").children(`Next: ${stepOf(last).label}`),
              ),
            ),
        h.props.unreachable
          ? h.p.class("empty").attr("role", "alert").children("The server is not answering.")
          : h.props.loading
            ? h.p.class("empty").children("Loading the videos…")
            : shown.length === 0
              ? h.p
                  .class("empty")
                  .children(
                    videos.length === 0
                      ? "No video yet. Start one with + New video."
                      : "No video matches.",
                  )
              : h.ul
                  .class("grid")
                  .attr("aria-label", "Videos")
                  .children(
                    shown.map((video) => {
                      const step = stepOf(video);
                      return h.li.key(video.name).children(
                        h.button
                          .attr("type", "button")
                          .class("card")
                          .attr("aria-label", `${video.title}, ${step.label}`)
                          .on("click", LibraryMessage.ClickedVideo({ name: video.name }))
                          .children(
                            h.span
                              .class("thumb")
                              .children(
                                picture(video),
                                h.span.class("kind").children(kindOf(video)),
                                h.span.class("length").children(lengthOf(video.seconds)),
                              ),
                            h.span
                              .class("body")
                              .children(
                                h.strong(video.title),
                                h.span
                                  .class("row")
                                  .children(
                                    h.span.class("status", step.kind).children(step.label),
                                    h.span.class("meta").children(dayOf(video.editedAt)),
                                  ),
                              ),
                          ),
                      );
                    }),
                  ),
      ),
    );
  },
});
