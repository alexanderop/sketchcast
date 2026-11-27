import { Case } from "@effect/ui/testing";

import { Tour, TourMessage } from "./Tour.ts";
import { TOUR_STEPS } from "./Tour.logic.ts";

// Each case is at /__workbench/Tour/<key> while `pnpm exec vp dev` runs. The workbench has no
// `data-tour` elements, so the card sits at the top left with nothing ringed.
export const TourCases = Case.make(Tour, {
  first: { props: { steps: TOUR_STEPS, open: true } },
  middle: {
    props: { steps: TOUR_STEPS, open: true },
    messages: [TourMessage.ClickedNext(), TourMessage.ClickedNext()],
  },
  last: {
    props: { steps: TOUR_STEPS, open: true },
    model: { index: TOUR_STEPS.length - 1, placement: null, inCard: false },
  },
  closed: { props: { steps: TOUR_STEPS, open: false } },
});
