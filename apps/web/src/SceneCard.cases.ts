// Every kind of scene as a card, at the outline's thumbnail size, for /__workbench/SceneCards/all.
import { Html } from "@effect/ui/html";
import { Case } from "@effect/ui/testing";
import * as Schema from "effect/Schema";

import { SceneData } from "./domain/Draft.ts";
import { SceneCard } from "./SceneCard.ts";

export const scenes: ReadonlyArray<SceneData> = [
  {
    type: "code",
    code: "const count = ref(0)\nwatch(count, log)\ncount.value++",
    focus: [2],
    verdict: { ok: true, text: "Works" },
  },
  { type: "statement", text: "Signals are not new. They are old." },
  { type: "keyword", text: "defineModel" },
  { type: "shot", image: "shots/missing.png", focus: { x: 0.1, y: 0.2, w: 0.5, h: 0.2 } },
  { type: "clip", video: "clips/missing.webm" },
  {
    type: "blocks",
    layout: "split",
    blocks: [{ block: "code", code: "let a = 1\nlet b = 2" }],
  },
  { type: "blocks", blocks: [{ block: "terminal", lines: ["$ pnpm add vue", "done"] }] },
  { type: "blocks", blocks: [{ block: "chart", bars: [{ label: "before" }, { label: "after" }] }] },
  {
    type: "sketch",
    rows: [
      [
        { id: "a", text: "State" },
        { id: "b", text: "View", box: true },
      ],
      { nodes: [{ id: "c", text: "Update", accent: true }] },
    ],
  },
];

const SceneCardsProps = Schema.Struct({ scenes: Schema.Array(SceneData) });

export const SceneCards = Html.component({
  name: "SceneCards",
  restore: false,
  props: SceneCardsProps,
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    h.div
      .attr("data-c", "SceneCards")
      .style({
        display: "grid",
        gridTemplateColumns: "repeat(3, 176px)",
        gap: "12px",
        padding: "16px",
      })
      .children(
        h.props.scenes.map((scene, index) =>
          h.div
            .key(String(index))
            .style({
              aspectRatio: "16 / 9",
              borderRadius: "6px",
              border: "1px solid var(--line)",
              overflow: "hidden",
            })
            .children(SceneCard(h, { name: "fixture", scene })),
        ),
      ),
});

export const SceneCardsCases = Case.make(SceneCards, {
  all: { props: { scenes } },
});
