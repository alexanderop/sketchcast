import { Case } from "@effect/ui/testing";

import { actionsOf } from "./actions.logic.ts";
import { Palette, PaletteSearch, PaletteSearchMessage } from "./Palette.ts";

const data = {
  parts: [
    {
      name: "The problem",
      scenes: [
        { type: "shot", say: "Here is the release page." },
        {
          type: "sketch",
          steps: [
            { say: "The store holds the state.", show: ["a"] },
            { say: "A message changes it.", show: ["b"] },
          ],
        },
      ],
    },
    { name: "Empty for now", scenes: [] },
    {
      name: "The fix",
      scenes: [{ type: "code", say: "Here the store keeps the matcha." }],
    },
  ],
  videos: ["showcase", "webmcp", "elm-architecture-in-vue"],
  current: "showcase",
  busy: false,
  actions: actionsOf({
    hasVideo: true,
    busy: false,
    agentWorking: false,
    canUndo: true,
    canRedo: false,
    toFix: 1,
    tab: "edit",
    tall: false,
    steps: [],
    scene: { index: 1, total: 3 },
  }),
};

// Each case is at /__workbench/Palette/<key> while `pnpm exec vp dev` runs.
export const PaletteCases = Case.make(Palette, {
  open: { props: { ...data, open: true } },
  closed: { props: { ...data, open: false } },
});

// The list on its own, without the dialog, for the search states.
export const PaletteSearchCases = Case.make(PaletteSearch, {
  all: { props: data },
  found: {
    props: data,
    messages: [PaletteSearchMessage.RequestedInputValueSearch({ query: "store" })],
  },
  nothing: {
    props: data,
    messages: [PaletteSearchMessage.RequestedInputValueSearch({ query: "zebra" })],
  },
});
