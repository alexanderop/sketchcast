// ⌘K: one search box over the whole editor. Type a word from a sentence to find its scene, a part,
// another video, or a command. Enter runs the highlighted row, Escape asks to close it and the
// focus goes back to where it was. The owner decides whether it is open.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Combobox } from "@effect/ui-kit";
import * as Schema from "effect/Schema";

import { Action } from "./domain/Editor.ts";
import { DraftPart } from "./domain/Draft.ts";
import { PaletteRun, paletteGroupsOf, searchPalette, type Piece } from "./Palette.logic.ts";
import { Kbd } from "./ui/Kbd.ts";
import { Modal } from "./ui/Modal.ts";
import * as UI from "./ui/Controls.ts";
import "./Palette.css";

const paletteFields = {
  parts: Schema.Array(DraftPart),
  videos: Schema.Array(Schema.String),
  // The video that is open now.
  current: Schema.optional(Schema.String),
  // A slow job runs: another video cannot open meanwhile.
  busy: Schema.Boolean,
  actions: Schema.Array(Action),
};

// The list and its search box. It lives inside the dialog, so it mounts with an empty search each
// time the palette opens, and the search is its own.
const PaletteSearchProps = Schema.Struct(paletteFields);
export type PaletteSearchProps = typeof PaletteSearchProps.Type;

const PaletteSearchModel = Schema.Struct({ query: Schema.String });

export const PaletteSearchMessage = UiSchema.TaggedEnum({
  RequestedInputValueSearch: { query: Schema.String },
  PickedSearch: { value: Schema.NullOr(Schema.String) },
});

export const PaletteSearchEvents = UiSchema.TaggedEnum({ Chose: { run: PaletteRun } });
export type PaletteSearchEvents = typeof PaletteSearchEvents.Type;

const Marked = <M>(h: Html.H<M>, pieces: ReadonlyArray<Piece>) =>
  pieces.map((piece) => (piece.mark ? h.mark.children(piece.text) : piece.text));

export const PaletteSearch = Html.component({
  name: "PaletteSearch",
  restore: false,
  props: PaletteSearchProps,
  model: PaletteSearchModel,
  message: PaletteSearchMessage,
  events: PaletteSearchEvents,
}).make({
  init: () => ({ query: "" }),
  update: {
    RequestedInputValueSearch: ($, { query }) => $.evolve({ query }),
    PickedSearch: ($, { value }) => {
      const item = paletteGroupsOf($.props)
        .flatMap((group) => group.items)
        .find((each) => each.id === value);
      return item === undefined || item.disabled === true
        ? $.model
        : $.emit(PaletteSearchEvents.Chose({ run: item.run }));
    },
  },
  view: (h, model) => {
    const found = searchPalette(paletteGroupsOf(h.props), model.query);
    const rows = new Map(found.flatMap((group) => group.items).map((row) => [row.item.id, row]));
    const items = found.flatMap((group) =>
      group.items.map(({ item }) => ({
        value: item.id,
        label: item.label,
        group: group.id,
        ...(item.disabled === true ? { disabled: true } : {}),
      })),
    );
    const labels = new Map(found.map((group) => [group.id, group.label]));
    return h.div.attr("data-c", "PaletteSearch").children(
      Combobox(h, {
        props: {
          open: false,
          inline: true,
          inputValue: model.query,
          items,
          filteredItems: items,
          autoHighlight: true,
        },
        onEmit: {
          RequestedOpen: () => undefined,
          RequestedClose: () => undefined,
          Highlighted: () => undefined,
          Settled: () => undefined,
          // Picking a row asks to put its label in the box. The palette closes instead, and the
          // list keeps what it showed while it fades out.
          RequestedInputValue: ({ inputValue, reason }) =>
            reason === "item-press"
              ? undefined
              : PaletteSearchMessage.RequestedInputValueSearch({ query: inputValue }),
          Picked: ({ value }) =>
            PaletteSearchMessage.PickedSearch({ value: typeof value === "string" ? value : null }),
        },
        view: (combobox) =>
          h.div.class("root").children(
            h.div
              .class("field")
              .children(
                combobox.input(
                  UI.Input(h)
                    .attr("placeholder", "Go to a scene, or run a command…")
                    .attr("aria-label", "Search the scenes, parts, videos and commands")
                    .attr("autofocus", ""),
                ),
              ),
            h.div.class("content").children(
              combobox.list(h.div.class("viewport")).children(
                combobox.groups.map(({ key = "", items: options }) =>
                  combobox.group({ element: h.div.class("group").key(key), group: key }).children(
                    combobox
                      .groupLabel({ element: h.div.class("label"), group: key })
                      .children(labels.get(key) ?? ""),
                    options.map((option) => {
                      const row = rows.get(option.value);
                      if (row === undefined) return undefined;
                      return combobox
                        .item({ element: h.div.class("item"), value: option.value })
                        .children(
                          h.span
                            .class("wrapper")
                            .children(
                              h.span
                                .class("item-label")
                                .children(
                                  h.span.class("base").children(Marked(h, row.label)),
                                  row.suffix.length > 0 &&
                                    h.span.class("suffix").children(Marked(h, row.suffix)),
                                ),
                              row.description.length > 0 &&
                                h.span.class("description").children(Marked(h, row.description)),
                            ),
                          row.item.kbds !== undefined &&
                            row.item.kbds.length > 0 &&
                            h.span
                              .class("trailing")
                              .children(
                                h.span
                                  .class("kbds")
                                  .children(row.item.kbds.map((key) => Kbd(h, key))),
                              ),
                        );
                    }),
                  ),
                ),
              ),
              combobox
                .empty(h.div.class("empty"))
                .children(
                  `Nothing says “${model.query.trim()}”. Try a word from a sentence, or a command.`,
                ),
            ),
          ),
      }),
    );
  },
});

const PaletteProps = Schema.Struct({ open: Schema.Boolean, ...paletteFields });
export type PaletteProps = typeof PaletteProps.Type;

const PaletteMessage = UiSchema.TaggedEnum({
  RequestedCloseModal: {},
  ChoseSearch: { run: PaletteRun },
});

export const PaletteEvents = UiSchema.TaggedEnum({
  RequestedClose: {},
  // A row was chosen. The palette asks to close first, so what the row does (a popover, the
  // focus on a field) is not undone by the dialog going away.
  Chose: { run: PaletteRun },
});
export type PaletteEvents = typeof PaletteEvents.Type;

export const Palette = Html.component({
  name: "Palette",
  restore: false,
  props: PaletteProps,
  model: Schema.Struct({}),
  message: PaletteMessage,
  events: PaletteEvents,
}).make({
  init: () => ({}),
  update: {
    RequestedCloseModal: ($) => $.emit(PaletteEvents.RequestedClose()),
    ChoseSearch: ($, { run }) =>
      $.emit(PaletteEvents.RequestedClose()).emit(PaletteEvents.Chose({ run })),
  },
  view: (h) => {
    const { open, ...data } = h.props;
    return h.div.attr("data-c", "Palette").children(
      Modal(h, {
        open,
        title: "Go to a scene, or run a command",
        description: "Search the scenes by what they say, the parts, the videos and the commands.",
        header: false,
        place: "top",
        backdrop: "dim",
        panelClass: "panel",
        onRequestedClose: PaletteMessage.RequestedCloseModal(),
        children: [
          PaletteSearch(h, {
            props: data,
            onEmit: { Chose: ({ run }) => PaletteMessage.ChoseSearch({ run }) },
          }),
        ],
      }),
    );
  },
});
