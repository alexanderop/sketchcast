import { Select, SelectEvents } from "@effect/ui-kit";
import { HtmlLocator, HtmlScene } from "@effect/ui/html/testing";
import { Locator } from "@effect/ui/testing";
import { describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { blockScenes } from "./BlocksForm.cases.ts";
import { BlocksFormEvents } from "./BlocksForm.def.ts";
import { BlocksForm } from "./BlocksForm.ts";
import type { SceneData } from "./domain/Draft.ts";

const field = (name: string) => Locator.attr("data-field", name);
const button = (name: string | RegExp) => HtmlLocator.role("button", { name });
const combobox = (name: string) => HtmlLocator.role("combobox", { name });
const changed = (scene: SceneData) => BlocksFormEvents.RequestedChange({ scene });
const nth = (locator: Locator.Locator, n: number): Locator.Locator => ({
  description: `${locator.description} #${n}`,
  all: (root) => locator.all(root).slice(n, n + 1),
});
const form = (scene: SceneData, shots: ReadonlyArray<string> = ["release.png"]) =>
  HtmlScene.make(BlocksForm, { scene, shots });

// A scene with the first block's fields replaced.
const withBlock = <S extends { readonly blocks: ReadonlyArray<object> }>(
  scene: S,
  block: object,
) => ({
  ...scene,
  blocks: [block, ...scene.blocks.slice(1)],
});

const { code, text, verdict, list, terminal, tree, chart, image, morph, canvas } = blockScenes;

// A canvas with some fields of its items replaced, by id.
const withItems = (changes: Readonly<Record<string, object>>): SceneData => {
  const items = (canvas as { readonly items: ReadonlyArray<{ readonly id: string }> }).items;
  return {
    ...canvas,
    items: items.map((item) => ({ ...item, ...changes[item.id] })),
  } as SceneData;
};

describe("BlocksForm", () => {
  describe("the layout and the blocks", () => {
    it.effect("marks the card of the block selected on the picture or in the layers", () =>
      Effect.gen(function* () {
        const s = yield* HtmlScene.make(BlocksForm, {
          scene: code,
          shots: [],
          picked: "block:new:code",
        });
        s.expect(Locator.attr("data-block", "new"))
          .toHaveAttribute("class", "card on")
          .expect(Locator.attr("data-block", "old"))
          .toHaveAttribute("class", "card");
      }),
    );

    it.effect("switches between one column and side by side", () =>
      Effect.gen(function* () {
        const s = yield* form(code);
        const { layout: _layout, ...oneColumn } = code;
        s.click(button("one column"))
          .emitted(changed(oneColumn))
          .props({ scene: oneColumn, shots: [] })
          .expect(combobox("Side"))
          .toBeAbsent()
          .click(button("side by side"))
          .emitted(changed({ ...oneColumn, layout: "split" }));
      }),
    );

    it.effect("puts a block on a side in a split layout, or back to auto", () =>
      Effect.gen(function* () {
        const s = yield* form(code);
        const [old, next] = code.blocks;
        s.change(nth(combobox("Side"), 0), "left")
          .emitted(changed(withBlock(code, { ...old!, side: "left" })))
          .change(nth(combobox("Side"), 1), "")
          .emitted(changed({ ...code, blocks: [old!, { ...next!, side: undefined }].map(drop) }));
      }),
    );

    it.effect("moves, renames and removes a block", () =>
      Effect.gen(function* () {
        const s = yield* form(code);
        const [old, next] = code.blocks;
        s.expect(nth(button("Move block up"), 0))
          .toBeDisabled()
          .click(nth(button("Move block down"), 0))
          .emitted(changed({ ...code, blocks: [next!, old!] }))
          .change(nth(HtmlLocator.role("textbox", { name: "Block name" }), 1), "after")
          .emitted(
            changed({
              ...code,
              blocks: [old!, { ...next!, id: "after" }],
              steps: [
                code.steps[0]!,
                {
                  say: code.steps[1]!.say,
                  moves: [
                    { on: "after", do: "enter" },
                    { on: "old", do: "dim" },
                  ],
                },
              ],
            }),
          )
          .click(nth(button("Remove block"), 1))
          .emitted(
            changed({
              ...code,
              blocks: [old!],
              steps: [
                code.steps[0]!,
                { say: code.steps[1]!.say, moves: [{ on: "old", do: "dim" }] },
              ],
            }),
          );
      }),
    );

    it.effect("ignores a name that is taken", () =>
      Effect.gen(function* () {
        const s = yield* form(code);
        s.change(nth(HtmlLocator.role("textbox", { name: "Block name" }), 1), "old").check(
          ({ emitted }) => {
            if (emitted.length !== 0) throw new Error("a taken name changed the scene");
          },
        );
      }),
    );

    it.effect("adds a block from the catalogue, and stops at the limit", () =>
      Effect.gen(function* () {
        const s = yield* form(text);
        s.click(button("+ verdict"))
          .emitted(
            changed({
              ...text,
              blocks: [
                ...text.blocks,
                { id: "verdict", block: "verdict", ok: true, text: "one line" },
              ],
            }),
          )
          .props({ scene: { ...verdict, blocks: [...verdict.blocks, ...code.blocks] }, shots: [] })
          .expect(button("+ code"))
          .toBeDisabled();
      }),
    );
  });

  describe("each kind of block", () => {
    it.effect("code: edits the code and the language", () =>
      Effect.gen(function* () {
        const s = yield* form(morph);
        const block = morph.blocks[0]!;
        s.type(field("block:c:code"), "let a = 1")
          .emitted(changed(withBlock(morph, { ...block, code: "let a = 1" })))
          .change(combobox("Language"), "vue")
          .emitted(changed(withBlock(morph, { ...block, lang: "vue" })));
      }),
    );

    it.effect("text: edits the words and the style", () =>
      Effect.gen(function* () {
        const s = yield* form(text);
        const block = text.blocks[0]!;
        s.expect(button("hand"))
          .toHaveAttribute("class", "chip on")
          .type(field("block:t:text"), "Look")
          .emitted(changed(withBlock(text, { ...block, text: "Look" })))
          .click(button("mono"))
          .emitted(changed(withBlock(text, { ...block, style: "mono" })));
      }),
    );

    it.effect("verdict: flips between good and bad and edits the words", () =>
      Effect.gen(function* () {
        const s = yield* form(verdict);
        const block = verdict.blocks[0]!;
        s.click(nth(button("✓ good"), 0))
          .emitted(changed(withBlock(verdict, { ...block, ok: true })))
          .click(nth(button("✕ bad"), 1))
          .emitted(changed({ ...verdict, blocks: [block, { ...verdict.blocks[1]!, ok: false }] }))
          .type(field("block:bad:text"), "slow")
          .emitted(changed(withBlock(verdict, { ...block, text: "slow" })));
      }),
    );

    it.effect("list: one item per line", () =>
      Effect.gen(function* () {
        const s = yield* form(list);
        s.expect(field("block:l:items"))
          .toHaveValue("add_to_cart\nclear_cart\nlist_targets")
          .type(field("block:l:items"), "a\nb")
          .emitted(changed(withBlock(list, { ...list.blocks[0]!, items: ["a", "b"] })));
      }),
    );

    it.effect("terminal: one line per line", () =>
      Effect.gen(function* () {
        const s = yield* form(terminal);
        s.type(field("block:term:lines"), "$ pnpm test").emitted(
          changed(withBlock(terminal, { ...terminal.blocks[0]!, lines: ["$ pnpm test"] })),
        );
      }),
    );

    it.effect("tree: one line per line", () =>
      Effect.gen(function* () {
        const s = yield* form(tree);
        s.type(field("block:files:lines"), "src/\n  main.ts").emitted(
          changed(withBlock(tree, { ...tree.blocks[0]!, lines: ["src/", "  main.ts"] })),
        );
      }),
    );

    it.effect("chart: edits, adds and removes bars, the unit and the winner", () =>
      Effect.gen(function* () {
        const s = yield* form(chart);
        const block = chart.blocks[0]!;
        const [before, after] = block.bars;
        const { unit: _unit, ...noUnit } = block;
        s.type(field("block:size:bars"), "old")
          .emitted(
            changed(withBlock(chart, { ...block, bars: [{ ...before!, label: "old" }, after!] })),
          )
          .type(nth(HtmlLocator.role("spinbutton", { name: "Bar value" }), 1), "7.5")
          .emitted(
            changed(withBlock(chart, { ...block, bars: [before!, { ...after!, value: 7.5 }] })),
          )
          .expect(nth(button("Remove bar"), 0))
          .toBeDisabled()
          .click(button("+ bar"))
          .emitted(
            changed(
              withBlock(chart, { ...block, bars: [before!, after!, { label: "next", value: 1 }] }),
            ),
          )
          .type(HtmlLocator.role("textbox", { name: "Unit" }), "")
          .emitted(changed(withBlock(chart, noUnit)))
          .change(combobox("Which bar wins"), "high")
          .emitted(changed(withBlock(chart, { ...block, best: "high" })));
      }),
    );

    it.effect("image: picks a screenshot and shows it as a logo or not", () =>
      Effect.gen(function* () {
        const s = yield* form(image, ["release.png", "docs.png"]);
        const block = image.blocks[0]!;
        const { logo: _logo, ...noLogo } = block;
        s.change(combobox("Image"), "shots/docs.png")
          .emitted(changed(withBlock(image, { ...block, image: "shots/docs.png" })))
          .click(HtmlLocator.role("checkbox"))
          .emitted(changed(withBlock(image, noLogo)));
      }),
    );
  });

  describe("the look of a canvas item", () => {
    it.effect("sets the line, the dashes, the opacity and the size of the words inside", () =>
      Effect.gen(function* () {
        const s = yield* form(canvas);
        s.expect(nth(combobox("Line"), 2))
          .toBeAbsent()
          .change(nth(combobox("Line"), 0), "bold")
          .emitted(changed(withItems({ page: { stroke: "bold" } })))
          .click(nth(HtmlLocator.role("checkbox", { name: "dashed" }), 1))
          .emitted(changed(withItems({ call: { dash: true } })))
          .change(combobox("Size of the words inside"), "large")
          .emitted(changed(withItems({ page: { textSize: "large" } })))
          .change(nth(combobox("Opacity"), 2), "0.5")
          .emitted(changed(withItems({ note: { opacity: 0.5 } })));
      }),
    );

    it.effect(
      "keeps the free looks under More: a colour of its own, the pen, the font, effects",
      () =>
        Effect.gen(function* () {
          const s = yield* form(canvas);
          s.change(nth(HtmlLocator.role("textbox", { name: "Hex colour" }), 0), "FF8800")
            .emitted(changed(withItems({ page: { color: "#ff8800" } })))
            .change(nth(HtmlLocator.role("textbox", { name: "Hex colour" }), 0), "#ff88")
            .change(combobox("Corners"), "pill")
            .emitted(changed(withItems({ page: { corner: "pill" } })))
            .change(nth(combobox("Pen"), 1), "wild")
            .emitted(changed(withItems({ call: { rough: "wild" } })))
            .change(nth(combobox("Font"), 1), "serif")
            .emitted(changed(withItems({ note: { font: "serif" } })))
            .change(combobox("Line up the lines"), "right")
            .emitted(changed(withItems({ note: { align: "right" } })))
            .click(HtmlLocator.role("checkbox", { name: "Bold" }))
            .emitted(changed(withItems({ note: { weight: "bold" } })))
            .click(nth(HtmlLocator.role("checkbox", { name: "shadow" }), 0))
            .emitted(changed(withItems({ page: { shadow: true } })))
            .click(nth(HtmlLocator.role("checkbox", { name: "float" }), 2))
            .emitted(changed(withItems({ note: { float: true } })));
        }),
    );

    it.effect("shows the size of a text's words and steps it by its height", () =>
      Effect.gen(function* () {
        const s = yield* form(canvas);
        s.expect(Locator.text("Text size 63 px (set by height)"))
          .toExist()
          .click(button("Larger words"))
          .emitted(changed(withItems({ note: { h: 0.0745 } })));
      }),
    );
  });

  describe("steps and moves", () => {
    it.effect("edits what a step says, and adds and removes steps", () =>
      Effect.gen(function* () {
        const s = yield* form(morph);
        const [first, second, third] = morph.steps;
        s.type(HtmlLocator.role("textbox", { name: "Sentence 1" }), "Start here.")
          .emitted(changed({ ...morph, steps: [{ say: "Start here." }, second!, third!] }))
          .click(button("+ sentence"))
          .emitted(
            changed({
              ...morph,
              steps: [first!, second!, third!, { say: "Say what happens now." }],
            }),
          )
          .click(nth(button("Remove sentence"), 0))
          .emitted(changed({ ...morph, steps: [second!, third!] }));
      }),
    );

    it.effect("adds a move on the first block, and removes the last move with its list", () =>
      Effect.gen(function* () {
        const s = yield* form(morph);
        const [first, second, third] = morph.steps;
        s.click(nth(button("+ move"), 0))
          .emitted(
            changed({
              ...morph,
              steps: [{ ...first!, moves: [{ on: "c", do: "enter" }] }, second!, third!],
            }),
          )
          .click(nth(button("Remove move"), 0))
          .emitted(changed({ ...morph, steps: [first!, { say: second!.say }, third!] }));
      }),
    );

    it.effect("offers each block only the moves it can do", () =>
      Effect.gen(function* () {
        const s = yield* form(text);
        s.childEmit(Select, "kind-0-0", SelectEvents.RequestedOpen({ reason: "trigger-press" }))
          .expect(HtmlLocator.role("option", { name: /^reveal/ }))
          .toBeAbsent()
          .expect(HtmlLocator.role("option", { name: /^pop/ }))
          .toExist()
          .expect(HtmlLocator.role("option", { name: /^undim Undoes a dim/ }))
          .toExist();
      }),
    );

    it.effect("every move a block can do: enter, pop, dim, bright, leave, reveal", () =>
      Effect.gen(function* () {
        const s = yield* form(list);
        const step = (kind: string) => ({
          ...list,
          steps: [
            {
              say: list.steps[0]!.say,
              moves: [
                { on: "l", do: kind },
                { on: "l", do: "reveal" },
              ],
            },
          ],
        });
        let current = s;
        for (const kind of ["enter", "pop", "dim", "bright", "leave", "reveal"]) {
          current = current
            .childEmit(
              Select,
              "kind-0-0",
              SelectEvents.Picked({ value: kind, reason: "item-press" }),
            )
            .emitted(changed(step(kind)));
        }
      }),
    );

    it.effect("a highlight starts on line 1 and toggles lines", () =>
      Effect.gen(function* () {
        const s = yield* form(morph);
        const [first, second, third] = morph.steps;
        s.childEmit(
          Select,
          "kind-1-0",
          SelectEvents.Picked({ value: "highlight", reason: "item-press" }),
        )
          .emitted(
            changed({
              ...morph,
              steps: [
                first!,
                { say: second!.say, moves: [{ on: "c", do: "highlight", lines: [1] }] },
                third!,
              ],
            }),
          )
          .click(HtmlLocator.role("button", { name: "Line 3" }))
          .emitted(
            changed({
              ...morph,
              steps: [
                first!,
                second!,
                { say: third!.say, moves: [{ on: "c", do: "highlight", lines: [1, 3] }] },
              ],
            }),
          );
      }),
    );

    it.effect("a morph starts from the block's code and edits what it changes into", () =>
      Effect.gen(function* () {
        const s = yield* form(morph);
        const [first, second, third] = morph.steps;
        s.childEmit(
          Select,
          "kind-2-0",
          SelectEvents.Picked({ value: "morph", reason: "item-press" }),
        )
          .emitted(
            changed({
              ...morph,
              steps: [
                first!,
                second!,
                { say: third!.say, moves: [{ on: "c", do: "morph", to: morph.blocks[0]!.code }] },
              ],
            }),
          )
          .type(HtmlLocator.role("textbox", { name: "The code it changes into" }), "x()")
          .emitted(
            changed({
              ...morph,
              steps: [
                first!,
                { say: second!.say, moves: [{ on: "c", do: "morph", to: "x()" }] },
                third!,
              ],
            }),
          );
      }),
    );

    it.effect("moving a move to a block that cannot do it makes it enter", () =>
      Effect.gen(function* () {
        const scene = { ...list, blocks: [...list.blocks, ...text.blocks] };
        const s = yield* form(scene);
        s.change(nth(combobox("Block"), 0), "t").emitted(
          changed({
            ...scene,
            steps: [
              {
                say: list.steps[0]!.say,
                moves: [
                  { on: "t", do: "enter" },
                  { on: "l", do: "reveal" },
                ],
              },
            ],
          }),
        );
      }),
    );
  });

  describe("the feel of a move", () => {
    it.effect("opens a list of eases and asks for the one picked", () =>
      Effect.gen(function* () {
        const s = yield* form(canvas);
        const steps = (
          canvas as {
            readonly steps: ReadonlyArray<{
              readonly say: string;
              readonly moves?: ReadonlyArray<object>;
            }>;
          }
        ).steps;
        const moves = steps[1]!.moves!;
        s.childEmit(Select, "ease-1-2", SelectEvents.RequestedOpen({ reason: "trigger-press" }))
          .childEmit(
            Select,
            "ease-1-2",
            SelectEvents.Picked({ value: "elastic", reason: "item-press" }),
          )
          .emitted(
            changed({
              ...canvas,
              steps: [
                steps[0]!,
                { ...steps[1]!, moves: [moves[0]!, moves[1]!, { ...moves[2]!, ease: "elastic" }] },
              ],
            } as SceneData),
          );
      }),
    );
  });
});

// A block without the keys set to `undefined`, as the form drops them.
function drop(block: object): object {
  return Object.fromEntries(Object.entries(block).filter(([, value]) => value !== undefined));
}
