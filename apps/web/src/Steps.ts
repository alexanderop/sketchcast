// The path a video takes, as one row in the header. The next step is the only filled button; the
// others stay clickable, because a voice can be made again and a render redone at any time.
import { UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Schema from "effect/Schema";

import { Step, StepId } from "./domain/Steps.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import "./Steps.css";

const StepsProps = Schema.Struct({
  compact: Schema.optionalKey(Schema.Boolean),
  steps: Schema.Array(Step),
  // A slow job runs: every step waits, and the details make room for its label.
  busy: Schema.Boolean,
});
export type StepsProps = typeof StepsProps.Type;

// Which step's tooltip shows, by step id. Nothing outside cares, so it stays here.
const StepsModel = Schema.Struct({ tip: Schema.NullOr(Schema.String) });

export const StepsMessage = UiSchema.TaggedEnum({
  ClickedStep: { id: StepId },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
});

// The owner runs the step. It asks, so the owner can refuse while a job runs.
export const StepsEvents = UiSchema.TaggedEnum({ Chose: { id: StepId } });
export type StepsEvents = typeof StepsEvents.Type;

const nameOf = (step: Step) =>
  [step.label, step.says, step.done && "done", step.next && "next step"].filter(Boolean).join(", ");

export const Steps = Html.component({
  name: "Steps",
  restore: false,
  props: StepsProps,
  model: StepsModel,
  message: StepsMessage,
  events: StepsEvents,
}).make({
  init: () => ({ tip: null }),
  update: {
    ClickedStep: ($, { id }) => $.emit(StepsEvents.Chose({ id })),
    RequestedOpenTip: ($, { key }) => $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
  },
  view: (h, model) =>
    h.ol
      .attr("data-c", "Steps")
      .class(h.props.busy && "busy")
      .attr("aria-label", "Steps")
      .children(
        h.props.steps.map((step) =>
          h.li.key(step.id).children(
            Tip(
              h,
              h.button
                .class(
                  "btn",
                  (h.props.compact ? step.id === "export" : step.next) ? "solid" : "ghost",
                )
                .attr("aria-label", nameOf(step))
                .attr("aria-current", step.next ? "step" : undefined)
                .disabled(h.props.busy || step.blocked)
                .on("click", StepsMessage.ClickedStep({ id: step.id }))
                .children(
                  !h.props.compact &&
                    step.done &&
                    h.span.class("check").attr("aria-hidden", "true").children("✓"),
                  h.span
                    .class("label")
                    .children(h.props.compact && step.id === "record" ? "Record" : step.label),
                  !h.props.compact &&
                    h.span.class("detail").attr("aria-hidden", "true").children(step.detail),
                ),
              {
                key: step.id,
                text: step.action,
                describes: true,
                open: model.tip === step.id,
                onRequestedOpen: StepsMessage.RequestedOpenTip({ key: step.id }),
                onRequestedClose: StepsMessage.RequestedCloseTip({ key: step.id }),
              },
            ),
          ),
        ),
      ),
});
