// Edit a blocks scene by hand: the pieces on screen, and what happens to them in each sentence.
// Every choice is a control, so nobody has to write JSON. It never changes the scene it is given:
// each edit asks the owner to take the new scene (`RequestedChange`).
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Select } from "@effect/ui-kit";
import { CANVAS_COLORS, isHexColor } from "@sketchcast/core/canvasLook";
import { BLOCKS } from "@sketchcast/core/catalog";
import { lengthOf } from "@sketchcast/core/pace";
import * as Schema from "effect/Schema";

import {
  addBar,
  addBlock,
  addBlockStep,
  addItemOf,
  addMove,
  COLORS,
  ITEM_KINDS,
  itemsOf,
  opacitiesFor,
  placeKeysFor,
  takesColor,
  easePath,
  easeUseOf,
  hexOf,
  placeHint,
  renameItem,
  resizeWords,
  setItemField,
  setItemNumber,
  percentOfShare,
  shareOfPercent,
  setItemsStyle,
  styleApplies,
  wordsSizeOf,
  WORDS_STEP,
  EASES,
  howsFor,
  isPaced,
  partnersFor,
  setMoveHow,
  setMoveOption,
  setMovePlace,
  barsOf,
  barValueOf,
  blocksOf,
  blockStepsOf,
  changeMove,
  moveBlock,
  movesFor,
  removeBar,
  removeBlock,
  removeBlockStep,
  removeMove,
  renameBlock,
  rowsFromText,
  rowsOf,
  setBar,
  setBlockField,
  setBlockStepSay,
  setLayout,
  setMoveTo,
  toggleMoveLine,
  useOfMove,
  type AnyBlock,
  type AnyMove,
} from "./BlocksForm.logic.ts";
import { fieldOf, SceneData } from "./domain/Draft.ts";
import {
  DRAWN,
  removeThing,
  reorderItems,
  setMoveAfter,
  thingsOf,
  type Thing,
} from "./Place.logic.ts";
import { LANGS } from "./SceneForm.logic.ts";
import { LIMITS, wordsIn } from "./scenes.ts";
import "./BlocksForm.css";
import { Icon } from "./ui/Icon.ts";

const BlocksFormProps = Schema.Struct({
  scene: SceneData,
  // The screenshots of the video, for an image block.
  shots: Schema.Array(Schema.String),
  // The field the picture's selection names, such as `item:box`: its card is marked.
  picked: Schema.optionalKey(Schema.String),
});
export type BlocksFormProps = typeof BlocksFormProps.Type;

// The text fields of a block. `items` and `lines` are one row per line; an emptied `unit`,
// `best` or `side` goes away.
const BlockField = Schema.Literals([
  "code",
  "lang",
  "text",
  "items",
  "lines",
  "unit",
  "best",
  "side",
  "image",
]);
type BlockField = typeof BlockField.Type;
const OPTIONAL: ReadonlySet<BlockField> = new Set(["unit", "best", "side"]);

const ItemField = Schema.Literals(["text", "lang", "image", "color"]);
const ItemNumber = Schema.Literals(["x", "y", "w", "h", "turn"]);
// What the "turn °" field holds.
const TURN_TITLE = "Rotation in degrees";
const ItemStyle = Schema.Literals([
  "color",
  "fill",
  "stroke",
  "textSize",
  "opacity",
  "corner",
  "rough",
  "font",
  "weight",
  "align",
  "mask",
]);
const ItemEffect = Schema.Literals(["shadow", "float"]);

const BlocksFormMessage = UiSchema.TaggedEnum({
  ClickedOneColumn: {},
  ClickedSideBySide: {},
  ChangedBlockName: { id: Schema.String, value: Schema.String },
  ClickedMoveBlockUp: { id: Schema.String },
  ClickedMoveBlockDown: { id: Schema.String },
  ClickedRemoveBlock: { id: Schema.String },
  ClickedAddBlock: { kind: Schema.String },
  UpdatedBlockField: { id: Schema.String, field: BlockField, value: Schema.String },
  ClickedTextStyle: { id: Schema.String, style: Schema.String },
  ClickedVerdictGood: { id: Schema.String },
  ClickedVerdictBad: { id: Schema.String },
  ToggledLogo: { id: Schema.String, checked: Schema.Boolean },
  UpdatedBarLabel: { id: Schema.String, index: Schema.Number, value: Schema.String },
  UpdatedBarValue: { id: Schema.String, index: Schema.Number, value: Schema.String },
  ClickedRemoveBar: { id: Schema.String, index: Schema.Number },
  ClickedAddBar: { id: Schema.String },
  UpdatedStepSay: { step: Schema.Number, value: Schema.String },
  ClickedAddMove: { step: Schema.Number },
  ClickedRemoveStep: { step: Schema.Number },
  ClickedAddStep: {},
  ChangedMoveBlock: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ChangedMoveKind: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ClickedRemoveMove: { step: Schema.Number, index: Schema.Number },
  ClickedMoveLine: { step: Schema.Number, index: Schema.Number, line: Schema.Number },
  UpdatedMoveTo: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ChangedMoveHow: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  ChangedMoveOption: {
    step: Schema.Number,
    index: Schema.Number,
    key: Schema.Literals(["with", "ease", "for"]),
    value: Schema.String,
  },
  UpdatedMoveAfter: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  // The feel of a move, picked from a list that draws each one's curve.
  RequestedOpenEase: { step: Schema.Number, index: Schema.Number },
  RequestedCloseEase: {},
  PickedEase: { step: Schema.Number, index: Schema.Number, value: Schema.String },
  UpdatedMovePlace: {
    step: Schema.Number,
    index: Schema.Number,
    key: Schema.Literals(["x", "y", "w", "h", "scale", "turn", "opacity", "color"]),
    value: Schema.String,
  },
  // The items of a canvas.
  ChangedItemName: { id: Schema.String, value: Schema.String },
  UpdatedItemField: { id: Schema.String, field: ItemField, value: Schema.String },
  UpdatedItemNumber: { id: Schema.String, field: ItemNumber, value: Schema.String },
  ChangedItemStyle: { id: Schema.String, key: ItemStyle, value: Schema.String },
  ToggledItemDash: { id: Schema.String, checked: Schema.Boolean },
  ToggledItemEffect: { id: Schema.String, key: ItemEffect, checked: Schema.Boolean },
  // A colour of its own, typed as hex digits. What is not six of them changes nothing.
  ChangedItemHex: { id: Schema.String, value: Schema.String },
  ClickedWordsSize: { id: Schema.String, by: Schema.Number },
  ClickedItemBack: { id: Schema.String },
  ClickedItemFront: { id: Schema.String },
  ClickedRemoveItem: { id: Schema.String },
  ClickedAddItem: { kind: Schema.String },
});
export type BlocksFormMessage = typeof BlocksFormMessage.Type;

// The owner replaces the scene in its draft and passes the new one back.
export const BlocksFormEvents = UiSchema.TaggedEnum({ RequestedChange: { scene: SceneData } });
export type BlocksFormEvents = typeof BlocksFormEvents.Type;

const BlocksFormDef = Html.component({
  name: "BlocksForm",
  restore: false,
  props: BlocksFormProps,
  // The move whose list of eases is open, as "step:index".
  model: Schema.Struct({ easeOpen: Schema.NullOr(Schema.String) }),
  message: BlocksFormMessage,
  events: BlocksFormEvents,
});

const fieldValue = (field: BlockField, value: string): unknown => {
  if (field === "items" || field === "lines") return rowsFromText(value);
  if (OPTIONAL.has(field) && value === "") return undefined;
  return value;
};

const lineCount = (text: string) => text.split("\n").length;

const header = BlocksFormDef.fragment((h, block: AnyBlock, at: number, count: number) =>
  h.div.class("bar").children(
    h.b(block.block),
    h.input
      .class("id", "mono")
      .attr("aria-label", "Block name")
      .value(block.id)
      .on("change", ({ value }) => BlocksFormMessage.ChangedBlockName({ id: block.id, value })),
    fieldOf(h.props.scene, "layout") === "split" &&
      h.select
        .attr("aria-label", "Side")
        .value(String(block["side"] ?? ""))
        .on("change", ({ value }) =>
          BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "side", value }),
        )
        .children(
          h.option.attr("value", "").children("auto"),
          h.option.attr("value", "left").children("left"),
          h.option.attr("value", "right").children("right"),
        ),
    h.span.class("grow"),
    h.button
      .attr("type", "button")
      .class("icon")
      .attr("aria-label", "Move block up")
      .disabled(at === 0)
      .on("click", BlocksFormMessage.ClickedMoveBlockUp({ id: block.id }))
      .children(Icon(h, "up")),
    h.button
      .attr("type", "button")
      .class("icon")
      .attr("aria-label", "Move block down")
      .disabled(at === count - 1)
      .on("click", BlocksFormMessage.ClickedMoveBlockDown({ id: block.id }))
      .children(Icon(h, "down")),
    h.button
      .attr("type", "button")
      .class("icon")
      .attr("aria-label", "Remove block")
      .disabled(count === 1)
      .on("click", BlocksFormMessage.ClickedRemoveBlock({ id: block.id }))
      .children(Icon(h, "close")),
  ),
);

// A textarea that holds one row per line: a list's items, a terminal's or a tree's lines.
const rowsArea = BlocksFormDef.fragment(
  (h, block: AnyBlock, field: "items" | "lines", code: boolean) => {
    const rows = (block[field] as ReadonlyArray<string> | undefined) ?? [];
    return h.textarea
      .class("mono", code && "code")
      .attr("data-field", `block:${block.id}:${field}`)
      .attr("rows", String(Math.max(2, rows.length)))
      .attr("spellcheck", "false")
      .value(rows.join("\n"))
      .on("input", ({ value }) =>
        BlocksFormMessage.UpdatedBlockField({ id: block.id, field, value }),
      );
  },
);

const langSelect = BlocksFormDef.fragment((h, block: AnyBlock) =>
  h.select
    .attr("aria-label", "Language")
    .value(String(block["lang"] ?? ""))
    .on("change", ({ value }) =>
      BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "lang", value }),
    )
    .children(LANGS.map((lang) => h.option.key(lang).attr("value", lang).children(lang))),
);

const textInput = BlocksFormDef.fragment((h, block: AnyBlock) =>
  h.input
    .attr("data-field", `block:${block.id}:text`)
    .value(String(block["text"] ?? ""))
    .on("input", ({ value }) =>
      BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "text", value }),
    ),
);

const codeBlock = BlocksFormDef.fragment((h, block: AnyBlock) => {
  const code = String(block["code"] ?? "");
  return [
    h.textarea
      .class("mono", "code")
      .attr("data-field", `block:${block.id}:code`)
      .attr("spellcheck", "false")
      .attr("rows", String(Math.max(2, lineCount(code))))
      .value(code)
      .on("input", ({ value }) =>
        BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "code", value }),
      ),
    langSelect(h, block),
  ];
});

const STYLES = ["loud", "hand", "mono"] as const;

const textBlock = BlocksFormDef.fragment((h, block: AnyBlock) => [
  textInput(h, block),
  h.div.class("chips").children(
    STYLES.map((style) =>
      h.button
        .key(style)
        .attr("type", "button")
        .class("chip", (block["style"] ?? "loud") === style && "on")
        .on("click", BlocksFormMessage.ClickedTextStyle({ id: block.id, style }))
        .children(style),
    ),
  ),
]);

const verdictBlock = BlocksFormDef.fragment((h, block: AnyBlock) => [
  h.div.class("chips").children(
    h.button
      .attr("type", "button")
      .class("chip", "good", block["ok"] === true && "on")
      .on("click", BlocksFormMessage.ClickedVerdictGood({ id: block.id }))
      .children("✓ good"),
    h.button
      .attr("type", "button")
      .class("chip", "bad", block["ok"] !== true && "on")
      .on("click", BlocksFormMessage.ClickedVerdictBad({ id: block.id }))
      .children("✕ bad"),
  ),
  textInput(h, block),
]);

const listBlock = BlocksFormDef.fragment((h, block: AnyBlock) => [
  rowsArea(h, block, "items", false),
  h.small(`One item per line, at most ${LIMITS.listItems}.`),
]);

const terminalBlock = BlocksFormDef.fragment((h, block: AnyBlock) => [
  rowsArea(h, block, "lines", true),
  h.small(
    "Start a line with ",
    h.code("$ "),
    " and it is typed like a command. Other lines are output.",
  ),
]);

const treeBlock = BlocksFormDef.fragment((h, block: AnyBlock) => [
  rowsArea(h, block, "lines", true),
  h.small("Two spaces per level. A name that ends in ", h.code("/"), " is a folder."),
]);

const chartBlock = BlocksFormDef.fragment((h, block: AnyBlock) => {
  const bars = barsOf(block);
  return [
    ...bars.map((bar, n) =>
      h.div
        .key(`bar-${n}`)
        .class("pair")
        .children(
          h.input
            .attr("aria-label", "Bar label")
            .attr("data-field", n === 0 ? `block:${block.id}:bars` : undefined)
            .value(bar.label)
            .on("input", ({ value }) =>
              BlocksFormMessage.UpdatedBarLabel({ id: block.id, index: n, value }),
            ),
          h.input
            .attrs({ type: "number", min: "0", step: "any", "aria-label": "Bar value" })
            .value(String(bar.value))
            .on("input", ({ value }) =>
              BlocksFormMessage.UpdatedBarValue({ id: block.id, index: n, value }),
            ),
          h.button
            .attr("type", "button")
            .class("icon")
            .attr("aria-label", "Remove bar")
            .disabled(bars.length <= 2)
            .on("click", BlocksFormMessage.ClickedRemoveBar({ id: block.id, index: n }))
            .children(Icon(h, "close")),
        ),
    ),
    h.div
      .key("chart-tools")
      .class("pair")
      .children(
        h.button
          .attr("type", "button")
          .class("chip")
          .disabled(bars.length >= LIMITS.bars)
          .on("click", BlocksFormMessage.ClickedAddBar({ id: block.id }))
          .children("+ bar"),
        h.input
          .attrs({ placeholder: "unit, like ' ms'", "aria-label": "Unit" })
          .value(String(block["unit"] ?? ""))
          .on("input", ({ value }) =>
            BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "unit", value }),
          ),
        h.select
          .attr("aria-label", "Which bar wins")
          .value(String(block["best"] ?? ""))
          .on("change", ({ value }) =>
            BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "best", value }),
          )
          .children(
            h.option.attr("value", "").children("no winner"),
            h.option.attr("value", "low").children("lowest wins"),
            h.option.attr("value", "high").children("highest wins"),
          ),
      ),
  ];
});

const imageBlock = BlocksFormDef.fragment((h, block: AnyBlock) => {
  const image = String(block["image"] ?? "");
  return [
    h.select
      .attr("aria-label", "Image")
      .value(image)
      .on("change", ({ value }) =>
        BlocksFormMessage.UpdatedBlockField({ id: block.id, field: "image", value }),
      )
      .children(
        !image && h.option.key("").attr("value", "").children("choose…"),
        h.props.shots.map((shot) =>
          h.option.key(shot).attr("value", `shots/${shot}`).children(shot),
        ),
      ),
    h.label.class("check").children(
      h.input
        .attr("type", "checkbox")
        .checked(block["logo"] === true)
        .on("change", ({ checked }) => BlocksFormMessage.ToggledLogo({ id: block.id, checked })),
      " small, as a logo",
    ),
  ];
});

const blockBody = BlocksFormDef.fragment((h, block: AnyBlock) => {
  switch (block.block) {
    case "code":
      return codeBlock(h, block);
    case "text":
      return textBlock(h, block);
    case "verdict":
      return verdictBlock(h, block);
    case "list":
      return listBlock(h, block);
    case "terminal":
      return terminalBlock(h, block);
    case "tree":
      return treeBlock(h, block);
    case "chart":
      return chartBlock(h, block);
    case "image":
      return imageBlock(h, block);
    default:
      return [];
  }
});

const counted = BlocksFormDef.fragment((h, over: boolean, text: string) =>
  h.em.class(over && "over").children(text),
);

const layoutField = BlocksFormDef.fragment((h) => {
  const split = fieldOf(h.props.scene, "layout") === "split";
  return h.div.class("field").children(
    h.span("Layout"),
    h.div.class("chips").children(
      h.button
        .attr("type", "button")
        .class("chip", !split && "on")
        .on("click", BlocksFormMessage.ClickedOneColumn())
        .children("one column"),
      h.button
        .attr("type", "button")
        .class("chip", split && "on")
        .on("click", BlocksFormMessage.ClickedSideBySide())
        .children("side by side"),
    ),
  );
});

const blocksField = BlocksFormDef.fragment((h) => {
  const blocks = blocksOf(h.props.scene);
  const picked = h.props.picked ?? "";
  return h.div.class("field").children(
    h.span(
      "On screen ",
      counted(h, blocks.length > LIMITS.blocks, `${blocks.length} / ${LIMITS.blocks} blocks`),
    ),
    blocks.map((block, b) =>
      h.div
        .key(block.id)
        .class(
          "card",
          (picked === `block:${block.id}` || picked.startsWith(`block:${block.id}:`)) && "on",
        )
        .attr("data-block", block.id)
        // A pick of the block itself, on the picture or in the layers, brings its card into view.
        .attr("data-field", `block:${block.id}`)
        .children(header(h, block, b, blocks.length), blockBody(h, block)),
    ),
    h.div.class("chips").children(
      BLOCKS.map((entry) =>
        h.button
          .key(entry.name)
          .attr("type", "button")
          .class("chip")
          .attr("title", entry.use)
          .disabled(blocks.length >= LIMITS.blocks)
          .on("click", BlocksFormMessage.ClickedAddBlock({ kind: entry.name }))
          .children(`+ ${entry.name}`),
      ),
    ),
  );
});

const USUAL_FEEL = "the usual feel";
const easeItems = [
  { value: "", label: USUAL_FEEL },
  ...EASES.map((ease) => ({ value: ease, label: ease })),
];

// A small drawing of how an ease goes: time to the right, the way gone upwards.
const easeCurve = BlocksFormDef.fragment((h, ease: string, move: AnyMove) =>
  h.svg
    .class("curve")
    .attrs({ viewBox: "0 0 28 18", width: "28", height: "18", "aria-hidden": "true" })
    .children(
      h.path.attr(
        "d",
        (EASES as ReadonlyArray<string>).includes(ease)
          ? easePath(ease as (typeof EASES)[number], easeUseOf(move))
          : "",
      ),
    ),
);

// The feel of a transition, as a list that shows each ease's curve beside its name.
const easeSelect = BlocksFormDef.fragment(
  (h, step: number, move: AnyMove, m: number, open: boolean) =>
    Select(h, {
      key: `ease-${step}-${m}`,
      props: { open, value: move.ease ?? "", items: easeItems, alignItemWithTrigger: false },
      onEmit: {
        RequestedOpen: () => BlocksFormMessage.RequestedOpenEase({ step, index: m }),
        RequestedClose: () => BlocksFormMessage.RequestedCloseEase(),
        Picked: ({ value }) =>
          BlocksFormMessage.PickedEase({ step, index: m, value: String(value ?? "") }),
        Settled: () => undefined,
      },
      view: (select) =>
        h.span.class("ease").children(
          select
            .trigger(
              h.button.attr("type", "button").attr("aria-label", "The feel of the transition"),
            )
            .class("ease-trigger")
            .children(
              move.ease ? easeCurve(h, move.ease, move) : undefined,
              select.value(h.span).children(move.ease ?? USUAL_FEEL),
              select.icon(h.span).children("▾"),
            ),
          select
            .positioner(h.div.class("ease-positioner"))
            .children(
              select
                .popup(h.div.class("ease-popup"))
                .children(
                  easeItems.map(({ value, label }) =>
                    select
                      .item({ element: h.div.class("ease-item"), value })
                      .children(
                        value ? easeCurve(h, value, move) : h.span.class("curve"),
                        select.itemText(h.div.class("ease-name")).children(label),
                      ),
                  ),
                ),
            ),
        ),
    }),
);

const moveRow = BlocksFormDef.fragment(
  (h, step: number, move: AnyMove, m: number, easeOpen: string | null) => {
    const blocks = thingsOf(h.props.scene);
    const hows = howsFor(h.props.scene, move);
    return h.div
      .key(`move-${m}`)
      .class("move")
      .children(
        h.div.class("pair").children(
          h.select
            .attr("aria-label", "Block")
            .value(move.on)
            .on("change", ({ value }) =>
              BlocksFormMessage.ChangedMoveBlock({ step, index: m, value }),
            )
            .children(
              blocks.map((block) =>
                h.option.key(block.id).attr("value", block.id).children(block.id),
              ),
            ),
          h.select
            .attr("aria-label", "What it does")
            .value(move.do)
            .on("change", ({ value }) =>
              BlocksFormMessage.ChangedMoveKind({ step, index: m, value }),
            )
            .children(
              movesFor(h.props.scene, move.on).map((entry) =>
                h.option
                  .key(entry.name)
                  .attr("value", entry.name)
                  .attr("title", entry.use)
                  .children(entry.name),
              ),
            ),
          h.button
            .attr("type", "button")
            .class("icon")
            .attr("aria-label", "Remove move")
            .on("click", BlocksFormMessage.ClickedRemoveMove({ step, index: m }))
            .children(Icon(h, "close")),
        ),
        move.do === "highlight" &&
          h.div.class("chips").children(
            rowsOf(h.props.scene, move.on).map((row, n) =>
              h.button
                .key(String(n))
                .attr("type", "button")
                .class("chip", "mono", move.lines?.includes(n + 1) && "on")
                .attr("title", row)
                .attr("aria-label", `Line ${n + 1}`)
                .on("click", BlocksFormMessage.ClickedMoveLine({ step, index: m, line: n + 1 }))
                .children(String(n + 1)),
            ),
          ),
        move.do === "morph" &&
          h.textarea
            .class("mono", "code")
            .attr("spellcheck", "false")
            .attr("rows", String(Math.max(2, lineCount(move.to ?? ""))))
            .attr("aria-label", "The code it changes into")
            .value(move.to ?? "")
            .on("input", ({ value }) => BlocksFormMessage.UpdatedMoveTo({ step, index: m, value })),
        move.do === "move" &&
          h.div.class("places").children(
            placeKeysFor(h.props.scene).map(([key, label, by]) =>
              h.label
                .key(key)
                .attr("title", key === "turn" ? TURN_TITLE : undefined)
                .children(
                  label,
                  h.input
                    .attrs({ type: "number", step: by, "aria-label": `Move to ${label}` })
                    .attr("placeholder", placeHint(h.props.scene, move.on, step, key))
                    .value(move.place?.[key] === undefined ? "" : String(move.place[key]))
                    .on("input", ({ value }) =>
                      BlocksFormMessage.UpdatedMovePlace({ step, index: m, key, value }),
                    ),
                ),
            ),
            takesColor(h.props.scene, move.on) &&
              h.label.key("color").children(
                "colour",
                h.select
                  .attr("aria-label", "Move to colour")
                  .value(move.place?.color ?? "")
                  .on("change", ({ value }) =>
                    BlocksFormMessage.UpdatedMovePlace({ step, index: m, key: "color", value }),
                  )
                  .children(
                    h.option
                      .attr("value", "")
                      .children(`as is (${placeHint(h.props.scene, move.on, step, "color")})`),
                    colorOptions(h, move.place?.color),
                  ),
              ),
          ),
        h.div.class("pair", "timing").children(
          move.do === "swap" &&
            h.label.class("after").children(
              "with",
              h.select
                .attr("aria-label", "The item that takes its place")
                .value(move.with ?? "")
                .on("change", ({ value }) =>
                  BlocksFormMessage.ChangedMoveOption({ step, index: m, key: "with", value }),
                )
                .children(
                  partnersFor(h.props.scene, move.on).map((id) =>
                    h.option.key(id).attr("value", id).children(id),
                  ),
                ),
            ),
          hows.length > 0 &&
            h.select
              .attr(
                "aria-label",
                move.do === "leave"
                  ? "How it goes out"
                  : move.do === "swap"
                    ? "How they swap"
                    : "How it comes in",
              )
              .value(move.how ?? "")
              .on("change", ({ value }) =>
                BlocksFormMessage.ChangedMoveHow({ step, index: m, value }),
              )
              .children(
                h.option.attr("value", "").children("the usual way"),
                hows.map((how) => h.option.key(how).attr("value", how).children(how)),
              ),
          h.label.class("after").children(
            "after",
            h.input
              .attrs({ type: "number", min: "0", max: "10", step: "0.05", placeholder: "0" })
              .attr("aria-label", "Seconds into the sentence")
              .value(move.after === undefined ? "" : String(move.after))
              .on("input", ({ value }) =>
                BlocksFormMessage.UpdatedMoveAfter({ step, index: m, value }),
              ),
            "s",
          ),
        ),
        isPaced(move) &&
          h.div.class("pair", "timing").children(
            h.label.class("after").children(
              "for",
              h.input
                .attrs({ type: "number", min: "0.1", max: "3", step: "0.05" })
                .attr("placeholder", String(lengthOf(move)))
                .attr("aria-label", "How long it takes, in seconds")
                .value(move.for === undefined ? "" : String(move.for))
                .on("input", ({ value }) =>
                  BlocksFormMessage.ChangedMoveOption({ step, index: m, key: "for", value }),
                ),
              "s",
            ),
            easeSelect(h, step, move, m, easeOpen === `${step}:${m}`),
          ),
        h.small(useOfMove(move.do) ?? ""),
      );
  },
);

// The place and size show as percent of the picture; the turn in degrees as stored.
const itemNumber = BlocksFormDef.fragment(
  (h, item: Thing, field: typeof ItemNumber.Type, label: string) => {
    const share = field !== "turn";
    return h.label.attr("title", share ? undefined : TURN_TITLE).children(
      label,
      h.input
        .attrs({ type: "number", step: share ? "0.1" : "1", "aria-label": label })
        .value(share ? percentOfShare(item[field]) : String(item[field] ?? 0))
        .on("input", ({ value }) =>
          BlocksFormMessage.UpdatedItemNumber({
            id: item.id,
            field,
            value: share ? shareOfPercent(value) : value,
          }),
        ),
    );
  },
);

// The palette, and the colour of its own the item has, if it has one.
const colorOptions = BlocksFormDef.fragment((h, current: unknown) => [
  ...COLORS.map((color) => h.option.key(color).attr("value", color).children(color)),
  isHexColor(current) &&
    h.option.key(current).attr("value", current).children(`own ${current.toLowerCase()}`),
]);

// A select of one free look, with the usual look first.
const lookSelect = BlocksFormDef.fragment(
  (
    h,
    item: Thing,
    key: "corner" | "rough" | "font" | "align" | "mask",
    label: string,
    options: ReadonlyArray<readonly [value: string, text: string]>,
  ) =>
    h.select
      .key(key)
      .attr("aria-label", label)
      .value(String(item[key] ?? ""))
      .on("change", ({ value }) => BlocksFormMessage.ChangedItemStyle({ id: item.id, key, value }))
      .children(
        options.map(([value, text]) => h.option.key(value).attr("value", value).children(text)),
      ),
);

// The free looks of an item, folded away: a colour of its own, round corners, the pen, the font
// and the effects. The chosen looks above stay the usual way to style an item.
const moreLooks = BlocksFormDef.fragment((h, item: Thing) => {
  const color = item["color"];
  const hex = isHexColor(color)
    ? color.toLowerCase()
    : (CANVAS_COLORS[String(color ?? "ink") as keyof typeof CANVAS_COLORS] ?? CANVAS_COLORS.ink);
  const check = (key: "shadow" | "float", label: string) =>
    h.label
      .key(key)
      .class("check")
      .children(
        h.input
          .attr("type", "checkbox")
          .attr("aria-label", label)
          .checked(item[key] === true)
          .on("change", ({ checked }) =>
            BlocksFormMessage.ToggledItemEffect({ id: item.id, key, checked }),
          ),
        ` ${label}`,
      );
  return h.details
    .key("more")
    .class("more")
    .children(
      h.summary("More"),
      styleApplies(item, "color") &&
        h.div
          .key("own")
          .class("pair")
          .children(
            h.input
              .class("own-color")
              .attr("type", "color")
              .attr("aria-label", "A colour of its own")
              .value(hex)
              .on("change", ({ value }) =>
                BlocksFormMessage.ChangedItemStyle({ id: item.id, key: "color", value }),
              ),
            // Typed freely: only its first value is given, and a new colour makes a new field.
            h.input
              .key(`hex-${isHexColor(color) ? color.toLowerCase() : ""}`)
              .class("mono", "hex")
              .attr("aria-label", "Hex colour")
              .attr("placeholder", "#rrggbb")
              .attr("spellcheck", "false")
              .attr("value", isHexColor(color) ? color.toLowerCase() : "")
              .on("change", ({ value }) =>
                BlocksFormMessage.ChangedItemHex({ id: item.id, value }),
              ),
          ),
      (styleApplies(item, "corner") || styleApplies(item, "rough")) &&
        h.div
          .key("pen")
          .class("pair")
          .children(
            styleApplies(item, "corner") &&
              lookSelect(h, item, "corner", "Corners", [
                ["", "square corners"],
                ["round", "round corners"],
                ["pill", "pill"],
              ]),
            styleApplies(item, "rough") &&
              lookSelect(h, item, "rough", "Pen", [
                ["", "the usual pen"],
                ["clean", "clean pen"],
                ["wild", "wild pen"],
              ]),
          ),
      styleApplies(item, "font") &&
        h.div
          .key("font")
          .class("pair")
          .children(
            lookSelect(h, item, "font", "Font", [
              ["", "hand font"],
              ["sans", "sans"],
              ["mono", "mono"],
              ["serif", "serif"],
            ]),
            styleApplies(item, "align") &&
              lookSelect(h, item, "align", "Line up the lines", [
                ["", "lines as written"],
                ["left", "left"],
                ["center", "centre"],
                ["right", "right"],
              ]),
            styleApplies(item, "weight") &&
              h.label
                .key("weight")
                .class("check")
                .children(
                  h.input
                    .attr("type", "checkbox")
                    .attr("aria-label", "Bold")
                    .checked(item["weight"] === "bold")
                    .on("change", ({ checked }) =>
                      BlocksFormMessage.ChangedItemStyle({
                        id: item.id,
                        key: "weight",
                        value: checked ? "bold" : "",
                      }),
                    ),
                  " bold",
                ),
          ),
      styleApplies(item, "mask") &&
        lookSelect(h, item, "mask", "Cut the picture", [
          ["", "the whole picture"],
          ["circle", "cut to a circle"],
          ["round", "round corners"],
        ]),
      h.div
        .key("effects")
        .class("pair")
        .children(check("shadow", "shadow"), check("float", "float")),
    );
});

const itemBody = BlocksFormDef.fragment((h, item: Thing) => {
  const kind = String(item["is"]);
  const words = String(item["text"] ?? "");
  const image = String(item["image"] ?? "");
  const field = (name: typeof ItemField.Type) => (value: string) =>
    BlocksFormMessage.UpdatedItemField({ id: item.id, field: name, value });
  const style = (key: typeof ItemStyle.Type) => (value: string) =>
    BlocksFormMessage.ChangedItemStyle({ id: item.id, key, value });
  const size = wordsSizeOf(item);
  return [
    kind === "code" &&
      h.textarea
        .key("code")
        .class("mono", "code")
        .attr("data-field", `item:${item.id}:code`)
        .attr("spellcheck", "false")
        .attr("rows", String(Math.max(2, lineCount(words))))
        .attr("aria-label", "Code")
        .value(words)
        .on("input", ({ value }) => field("text")(value)),
    kind === "code" &&
      h.select
        .key("lang")
        .attr("aria-label", "Language")
        .value(String(item["lang"] ?? "ts"))
        .on("change", ({ value }) => field("lang")(value))
        .children(LANGS.map((lang) => h.option.key(lang).attr("value", lang).children(lang))),
    (kind === "text" || kind === "rect" || kind === "ellipse") &&
      h.input
        .key("text")
        .attr("data-field", `item:${item.id}:text`)
        .attr("aria-label", kind === "text" ? "Text" : "Words inside")
        .attr("placeholder", kind === "text" ? "" : "words inside, if any")
        .value(words)
        .on("input", ({ value }) => field("text")(value)),
    kind === "image" &&
      h.select
        .key("image")
        .attr("aria-label", "Image")
        .value(image)
        .on("change", ({ value }) => field("image")(value))
        .children(
          !image && h.option.key("").attr("value", "").children("choose…"),
          h.props.shots.map((shot) =>
            h.option.key(shot).attr("value", `shots/${shot}`).children(shot),
          ),
        ),
    h.div
      .key("look")
      .class("pair")
      .children(
        styleApplies(item, "color") &&
          h.select
            .attr("aria-label", "Colour")
            .value(String(item["color"] ?? "ink"))
            .on("change", ({ value }) => field("color")(value))
            .children(colorOptions(h, item["color"])),
        styleApplies(item, "fill") &&
          h.select
            .attr("aria-label", "Fill")
            .value(item["fill"] === "solid" ? "solid" : item["fill"] === true ? "hatch" : "")
            .on("change", ({ value }) =>
              BlocksFormMessage.ChangedItemStyle({ id: item.id, key: "fill", value }),
            )
            .children(
              h.option.attr("value", "").children("no fill"),
              kind !== "pen" && h.option.attr("value", "hatch").children("hatched"),
              h.option.attr("value", "solid").children("solid"),
            ),
        h.select
          .class("opacity")
          .attr("aria-label", "Opacity")
          .value(item["opacity"] === undefined ? "" : String(item["opacity"]))
          .on("change", ({ value }) => style("opacity")(value))
          .children(
            h.option.attr("value", "").children("opacity 1"),
            opacitiesFor(item["opacity"]).map((share) =>
              h.option.key(String(share)).attr("value", String(share)).children(`opacity ${share}`),
            ),
          ),
      ),
    styleApplies(item, "stroke") &&
      h.div
        .key("pen")
        .class("pair")
        .children(
          h.select
            .attr("aria-label", "Line")
            .value(String(item["stroke"] ?? ""))
            .on("change", ({ value }) => style("stroke")(value))
            .children(
              h.option.attr("value", "").children("the usual line"),
              h.option.attr("value", "thin").children("thin line"),
              h.option.attr("value", "bold").children("bold line"),
            ),
          h.label.class("check").children(
            h.input
              .attr("type", "checkbox")
              .checked(item["dash"] === true)
              .on("change", ({ checked }) =>
                BlocksFormMessage.ToggledItemDash({ id: item.id, checked }),
              ),
            " dashed",
          ),
        ),
    styleApplies(item, "textSize") &&
      h.select
        .key("textSize")
        .attr("aria-label", "Size of the words inside")
        .value(String(item["textSize"] ?? ""))
        .on("change", ({ value }) => style("textSize")(value))
        .children(
          h.option.attr("value", "").children("words fitted to the shape"),
          h.option.attr("value", "small").children("smaller words"),
          h.option.attr("value", "large").children("larger words"),
        ),
    moreLooks(h, item),
    h.div
      .key("place")
      .class("places")
      .children(
        itemNumber(h, item, "x", "x %"),
        itemNumber(h, item, "y", "y %"),
        itemNumber(h, item, "w", "w %"),
        itemNumber(h, item, "h", "h %"),
        itemNumber(h, item, "turn", "turn °"),
      ),
    // A text or code is as large as it is tall, so its size is changed through `h`.
    size !== undefined &&
      h.div
        .key("size")
        .class("pair", "size")
        .children(
          h.span
            .class("meta")
            .attr("title", "A text is as large as it is tall: change h, or use A− and A+")
            .children(`Text size ${size} px (set by height)`),
          h.span.class("grow"),
          h.button
            .attr("type", "button")
            .class("chip", "mono")
            .attr("aria-label", "Smaller words")
            .attr("title", `${WORDS_STEP} px smaller`)
            .disabled(size <= 8)
            .on("click", BlocksFormMessage.ClickedWordsSize({ id: item.id, by: -WORDS_STEP }))
            .children("A−"),
          h.button
            .attr("type", "button")
            .class("chip", "mono")
            .attr("aria-label", "Larger words")
            .attr("title", `${WORDS_STEP} px larger`)
            .on("click", BlocksFormMessage.ClickedWordsSize({ id: item.id, by: WORDS_STEP }))
            .children("A+"),
        ),
  ];
});

// The items of a canvas, from the one at the back to the one in front.
const itemsField = BlocksFormDef.fragment((h) => {
  const items = itemsOf(h.props.scene);
  const picked = h.props.picked ?? "";
  return h.div.class("field").children(
    h.span(
      "On the picture ",
      counted(
        h,
        items.length > LIMITS.canvasItems,
        `${items.length} / ${LIMITS.canvasItems} items`,
      ),
    ),
    h.small(
      "Drag, resize and turn them on the picture. The tools beside it draw new ones, and the delete key removes the selected one.",
    ),
    items.map((item, n) =>
      h.div
        .key(item.id)
        .class(
          "card",
          (picked === `item:${item.id}` || picked.startsWith(`item:${item.id}:`)) && "on",
        )
        .attr("data-item", item.id)
        // A pick of the item itself, on the picture or in the layers, brings its card into view.
        .attr("data-field", `item:${item.id}`)
        .children(
          h.div.class("bar").children(
            h.b(String(item["is"])),
            h.input
              .class("id", "mono")
              .attr("aria-label", "Item name")
              .value(item.id)
              .on("change", ({ value }) =>
                BlocksFormMessage.ChangedItemName({ id: item.id, value }),
              ),
            h.span.class("grow"),
            h.button
              .attr("type", "button")
              .class("icon")
              .attr("aria-label", "Send backward")
              .attr("title", "Send backward")
              .disabled(n === 0)
              .on("click", BlocksFormMessage.ClickedItemBack({ id: item.id }))
              .children(Icon(h, "up")),
            h.button
              .attr("type", "button")
              .class("icon")
              .attr("aria-label", "Bring forward")
              .attr("title", "Bring forward")
              .disabled(n === items.length - 1)
              .on("click", BlocksFormMessage.ClickedItemFront({ id: item.id }))
              .children(Icon(h, "down")),
            h.button
              .attr("type", "button")
              .class("icon")
              .attr("aria-label", "Remove item")
              .disabled(items.length === 1)
              .on("click", BlocksFormMessage.ClickedRemoveItem({ id: item.id }))
              .children(Icon(h, "close")),
          ),
          itemBody(h, item),
        ),
    ),
    h.div.class("chips").children(
      ITEM_KINDS.map((kind) =>
        h.button
          .key(kind)
          .attr("type", "button")
          .class("chip")
          .attr("title", DRAWN.includes(kind) ? "A shape drawn by the pen" : `A ${kind}`)
          .disabled(items.length >= LIMITS.canvasItems)
          .on("click", BlocksFormMessage.ClickedAddItem({ kind }))
          .children(`+ ${kind}`),
      ),
    ),
  );
});

const stepsField = BlocksFormDef.fragment((h, easeOpen: string | null) => {
  const steps = blockStepsOf(h.props.scene);
  return h.div.class("field").children(
    h.span(
      "Steps ",
      counted(
        h,
        steps.length > LIMITS.blockSteps,
        `${steps.length} / ${LIMITS.blockSteps}, one sentence each`,
      ),
    ),
    steps.map((step, s) =>
      h.div
        .key(`step-${s}`)
        .class("card")
        .children(
          h.span
            .class("meta")
            .children(
              `Step ${s + 1} says `,
              counted(
                h,
                wordsIn(step.say) > LIMITS.sayWords,
                `${wordsIn(step.say)} / ${LIMITS.sayWords}`,
              ),
            ),
          h.textarea
            .attr("rows", "2")
            .attr("aria-label", `Step ${s + 1} says`)
            .value(step.say)
            .on("input", ({ value }) => BlocksFormMessage.UpdatedStepSay({ step: s, value })),
          h.span.class("meta").children("and this happens"),
          (step.moves ?? []).map((move, m) => moveRow(h, s, move, m, easeOpen)),
          h.div.class("pair").children(
            h.button
              .attr("type", "button")
              .class("chip")
              .on("click", BlocksFormMessage.ClickedAddMove({ step: s }))
              .children("+ move"),
            h.span.class("grow"),
            steps.length > 1 &&
              h.button
                .attr("type", "button")
                .class("chip")
                .on("click", BlocksFormMessage.ClickedRemoveStep({ step: s }))
                .children("Remove step"),
          ),
        ),
    ),
    h.button
      .attr("type", "button")
      .class("chip", "start")
      .disabled(steps.length >= LIMITS.blockSteps)
      .on("click", BlocksFormMessage.ClickedAddStep())
      .children("+ step"),
  );
});

export const BlocksForm = BlocksFormDef.make({
  init: () => ({ easeOpen: null }),
  update: ($, message) => {
    const emit = (scene: SceneData) => $.emit(BlocksFormEvents.RequestedChange({ scene }));
    const scene = $.props.scene;
    return BlocksFormMessage.match(message, {
      ClickedOneColumn: () => emit(setLayout(scene, false)),
      ClickedSideBySide: () => emit(setLayout(scene, true)),
      ChangedBlockName: ({ id, value }) => {
        const next = renameBlock(scene, id, value);
        return next === scene ? $.model : emit(next);
      },
      ClickedMoveBlockUp: ({ id }) => emit(moveBlock(scene, id, -1)),
      ClickedMoveBlockDown: ({ id }) => emit(moveBlock(scene, id, 1)),
      ClickedRemoveBlock: ({ id }) => emit(removeBlock(scene, id)),
      ClickedAddBlock: ({ kind }) => emit(addBlock(scene, kind, $.props.shots)),
      UpdatedBlockField: ({ id, field, value }) =>
        emit(setBlockField(scene, id, field, fieldValue(field, value))),
      ClickedTextStyle: ({ id, style }) => emit(setBlockField(scene, id, "style", style)),
      ClickedVerdictGood: ({ id }) => emit(setBlockField(scene, id, "ok", true)),
      ClickedVerdictBad: ({ id }) => emit(setBlockField(scene, id, "ok", false)),
      ToggledLogo: ({ id, checked }) =>
        emit(setBlockField(scene, id, "logo", checked || undefined)),
      UpdatedBarLabel: ({ id, index, value }) => emit(setBar(scene, id, index, { label: value })),
      UpdatedBarValue: ({ id, index, value }) =>
        emit(setBar(scene, id, index, { value: barValueOf(value) })),
      ClickedRemoveBar: ({ id, index }) => emit(removeBar(scene, id, index)),
      ClickedAddBar: ({ id }) => emit(addBar(scene, id)),
      UpdatedStepSay: ({ step, value }) => emit(setBlockStepSay(scene, step, value)),
      ClickedAddMove: ({ step }) => emit(addMove(scene, step)),
      ClickedRemoveStep: ({ step }) => emit(removeBlockStep(scene, step)),
      ClickedAddStep: () => emit(addBlockStep(scene)),
      ChangedMoveBlock: ({ step, index, value }) =>
        emit(changeMove(scene, step, index, "on", value)),
      ChangedMoveKind: ({ step, index, value }) =>
        emit(changeMove(scene, step, index, "do", value)),
      ClickedRemoveMove: ({ step, index }) => emit(removeMove(scene, step, index)),
      ClickedMoveLine: ({ step, index, line }) => emit(toggleMoveLine(scene, step, index, line)),
      UpdatedMoveTo: ({ step, index, value }) => emit(setMoveTo(scene, step, index, value)),
      ChangedMoveHow: ({ step, index, value }) => emit(setMoveHow(scene, step, index, value)),
      ChangedMoveOption: ({ step, index, key, value }) =>
        emit(setMoveOption(scene, step, index, key, value)),
      UpdatedMoveAfter: ({ step, index, value }) =>
        emit(setMoveAfter(scene, step, index, Number.parseFloat(value) || 0)),
      UpdatedMovePlace: ({ step, index, key, value }) =>
        emit(setMovePlace(scene, step, index, key, value)),
      RequestedOpenEase: ({ step, index }) => $.evolve({ easeOpen: `${step}:${index}` }),
      RequestedCloseEase: () => $.evolve({ easeOpen: null }),
      PickedEase: ({ step, index, value }) =>
        $.evolve({ easeOpen: null }).emit(
          BlocksFormEvents.RequestedChange({
            scene: setMoveOption(scene, step, index, "ease", value),
          }),
        ),
      ChangedItemName: ({ id, value }) => {
        const next = renameItem(scene, id, value);
        return next === scene ? $.model : emit(next);
      },
      UpdatedItemField: ({ id, field, value }) =>
        emit(
          setItemField(
            scene,
            id,
            field,
            (field === "color" && value === "ink") || (field === "text" && value === "")
              ? undefined
              : value,
          ),
        ),
      UpdatedItemNumber: ({ id, field, value }) => {
        const next = setItemNumber(scene, id, field, value);
        return next === scene ? $.model : emit(next);
      },
      ChangedItemStyle: ({ id, key, value }) => {
        const next = setItemsStyle(scene, [id], key, value);
        return next === scene ? $.model : emit(next);
      },
      ToggledItemDash: ({ id, checked }) => emit(setItemsStyle(scene, [id], "dash", checked)),
      ToggledItemEffect: ({ id, key, checked }) => {
        const next = setItemsStyle(scene, [id], key, checked);
        return next === scene ? $.model : emit(next);
      },
      ChangedItemHex: ({ id, value }) => {
        const hex = hexOf(value);
        const next = hex === undefined ? scene : setItemsStyle(scene, [id], "color", hex);
        return next === scene ? $.model : emit(next);
      },
      ClickedWordsSize: ({ id, by }) => {
        const next = resizeWords(scene, id, by);
        return next === scene ? $.model : emit(next);
      },
      ClickedItemBack: ({ id }) => emit(reorderItems(scene, [id], "backward")),
      ClickedItemFront: ({ id }) => emit(reorderItems(scene, [id], "forward")),
      ClickedRemoveItem: ({ id }) => emit(removeThing(scene, id)),
      ClickedAddItem: ({ kind }) => emit(addItemOf(scene, kind, $.props.shots)),
    });
  },
  view: (h, model) =>
    h.props.scene.type === "canvas"
      ? h.div.attr("data-c", "BlocksForm").children(itemsField(h), stepsField(h, model.easeOpen))
      : h.div
          .attr("data-c", "BlocksForm")
          .children(layoutField(h), blocksField(h), stepsField(h, model.easeOpen)),
});
