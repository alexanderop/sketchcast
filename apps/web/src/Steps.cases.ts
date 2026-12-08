import { Case } from "@effect/ui/testing";

import type { Step } from "./domain/Steps.ts";
import { Steps, StepsMessage } from "./Steps.ts";

const steps: ReadonlyArray<Step> = [
  {
    id: "voice",
    label: "Voice",
    detail: "34/34",
    says: "34 of 34 sentences voiced",
    action: "Make the AI voice for every sentence",
    done: true,
    next: false,
    blocked: false,
  },
  {
    id: "record",
    label: "Record",
    detail: "12/34",
    says: "12 of 34 sentences recorded",
    action: "Record the next part with the teleprompter",
    done: false,
    next: true,
    blocked: false,
  },
  {
    id: "render",
    label: "Render",
    detail: "never",
    says: "not rendered yet",
    action: "Render the MP4",
    done: false,
    next: false,
    blocked: false,
  },
  {
    id: "export",
    label: "Export",
    detail: "",
    says: "",
    action: "Save the MP4 where you want it",
    done: false,
    next: false,
    blocked: true,
  },
];

// Each case is at /__workbench/Steps/<key> while `pnpm exec vp dev` runs.
export const StepsCases = Case.make(Steps, {
  recording: { props: { steps, busy: false, language: "en" } },
  busy: { props: { steps, busy: true, language: "en" } },
  tooltip: {
    props: { steps, busy: false, language: "en" },
    messages: [StepsMessage.RequestedOpenTip({ key: "record" })],
  },
});
