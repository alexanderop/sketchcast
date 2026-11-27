// Edit a blocks scene by hand: the pieces on screen, and what happens to them in each sentence.
// Every choice is a control, so nobody has to write JSON. It never changes the scene it is given:
// each edit asks the owner to take the new scene (`RequestedChange`).
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { BLOCKS } from "@sketchcast/core/catalog";
import * as Schema from "effect/Schema";

import {
  addBar,
  addBlock,
  addBlockStep,
  addMove,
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
import { LANGS } from "./SceneForm.logic.ts";
import { LIMITS, wordsIn } from "./scenes.ts";
import "./BlocksForm.css";

const BlocksFormProps = Schema.Struct({
  scene: SceneData,
  // The screenshots of the video, for an image block.
  shots: Schema.Array(Schema.String),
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
});
export type BlocksFormMessage = typeof BlocksFormMessage.Type;

// The owner replaces the scene in its draft and passes the new one back.
export const BlocksFormEvents = UiSchema.TaggedEnum({ RequestedChange: { scene: SceneData } });
export type BlocksFormEvents = typeof BlocksFormEvents.Type;

const BlocksFormDef = Html.component({
  name: "BlocksForm",
  restore: false,
  props: BlocksFormProps,
  model: Schema.Struct({}),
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
      .children("↑"),
    h.button
      .attr("type", "button")
      .class("icon")
      .attr("aria-label", "Move block down")
      .disabled(at === count - 1)
      .on("click", BlocksFormMessage.ClickedMoveBlockDown({ id: block.id }))
      .children("↓"),
    h.button
      .attr("type", "button")
      .class("icon")
      .attr("aria-label", "Remove block")
      .disabled(count === 1)
      .on("click", BlocksFormMessage.ClickedRemoveBlock({ id: block.id }))
      .children("✕"),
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
            .children("✕"),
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
  return h.div.class("field").children(
    h.span(
      "On screen ",
      counted(h, blocks.length > LIMITS.blocks, `${blocks.length} / ${LIMITS.blocks} blocks`),
    ),
    blocks.map((block, b) =>
      h.div
        .key(block.id)
        .class("card")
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

const moveRow = BlocksFormDef.fragment((h, step: number, move: AnyMove, m: number) => {
  const blocks = blocksOf(h.props.scene);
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
          .on("change", ({ value }) => BlocksFormMessage.ChangedMoveKind({ step, index: m, value }))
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
          .children("✕"),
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
      h.small(useOfMove(move.do) ?? ""),
    );
});

const stepsField = BlocksFormDef.fragment((h) => {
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
          (step.moves ?? []).map((move, m) => moveRow(h, s, move, m)),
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
  init: () => ({}),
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
    });
  },
  view: (h) =>
    h.div.attr("data-c", "BlocksForm").children(layoutField(h), blocksField(h), stepsField(h)),
});
