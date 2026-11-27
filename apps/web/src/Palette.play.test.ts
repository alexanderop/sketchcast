import { Html } from "@effect/ui/html";
import { HtmlLocator, HtmlPlay } from "@effect/ui/html/testing";
import { TestHost } from "@effect/ui/testing";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { actionsOf } from "./actions.logic.ts";
import { PaletteSearch, PaletteSearchEvents } from "./Palette.ts";

const data = {
  parts: [
    {
      name: "Intro",
      scenes: [
        { type: "statement", say: "Signals are back." },
        { type: "code", say: "Here the store keeps the matcha." },
      ],
    },
  ],
  videos: ["showcase"],
  current: "showcase",
  busy: false,
  actions: actionsOf({
    hasVideo: true,
    busy: false,
    agentWorking: false,
    canUndo: true,
    canRedo: false,
    toFix: 0,
    tab: "edit",
    tall: false,
    steps: [],
  }),
};

// The kit's focus and scroll Commands need a host; this one does nothing, as the test reads
// events and attributes, not the browser's focus.
const NoopHtmlHost = Layer.succeed(Html.Host, {
  focus: () => {},
  blur: () => {},
  scrollIntoView: () => {},
  measure: () => ({ x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  select: () => {},
  requestSubmit: () => false,
  showPicker: () => false,
});

const box = HtmlLocator.role("combobox");

it.layer(Layer.mergeAll(TestHost.layer(), NoopHtmlHost), { buildPerTest: true })(
  "PaletteSearch with the kit's Combobox",
  (it) => {
    it.effect("typing highlights the first match, and Enter runs it", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(PaletteSearch, data);
        yield* play.type(box, "matcha");
        yield* play
          .expect(HtmlLocator.role("option", { name: /^2 · Code/ }))
          .toHaveAttribute("data-highlighted", "");
        yield* play.keydown(box, "Enter");
        assert.deepStrictEqual(play.root.emitted, [
          PaletteSearchEvents.Chose({ run: { _tag: "Scene", index: 1 } }),
        ]);
      }),
    );

    it.effect("the arrow keys move through every group, and Enter runs the highlighted row", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(PaletteSearch, data);
        yield* play.keydown(box, "ArrowDown");
        yield* play
          .expect(HtmlLocator.role("option", { name: /^1 · Statement/ }))
          .toHaveAttribute("data-highlighted", "");
        yield* play.keydown(box, "ArrowDown");
        yield* play.keydown(box, "ArrowDown");
        yield* play
          .expect(HtmlLocator.role("option", { name: /^Intro/ }))
          .toHaveAttribute("data-highlighted", "");
        yield* play.keydown(box, "Enter");
        assert.deepStrictEqual(play.root.emitted, [
          PaletteSearchEvents.Chose({ run: { _tag: "Scene", index: 0 } }),
        ]);
      }),
    );

    it.effect("Enter on a row that cannot run does nothing", () =>
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(PaletteSearch, data);
        yield* play.type(box, "redo");
        yield* play
          .expect(HtmlLocator.role("option", { name: /^Redo/ }))
          .toHaveAttribute("aria-disabled", "true");
        yield* play.keydown(box, "Enter");
        assert.deepStrictEqual(play.root.emitted, []);
      }),
    );
  },
);
