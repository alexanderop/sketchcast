import { Command, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Schema } from "effect";

export const CounterMessage = UiSchema.TaggedEnum({
  ClickedAdd: { amount: Schema.Number },
  ClickedResetAfterDelay: {},
  CompletedDelayReset: {},
});

export const DelayReset = Command.make("DelayReset", {}, () =>
  Effect.sleep("1 second").pipe(Effect.as(CounterMessage.CompletedDelayReset())),
);

export const EffectCounter = Html.component({
  name: "Counter",
  model: Schema.Struct({ count: Schema.Number, resetting: Schema.Boolean }),
  message: CounterMessage,
}).make({
  init: () => ({ count: 0, resetting: false }),
  update: {
    ClickedAdd: ($, { amount }) => $.evolve({ count: $.model.count + amount }),
    ClickedResetAfterDelay: ($) => {
      if ($.model.resetting) return $.model;
      return $.evolve({ resetting: true }).run(DelayReset.make());
    },
    CompletedDelayReset: () => ({ count: 0, resetting: false }),
  },
  view: (h, model) =>
    h.div.class("counter").children(
      h.output.attr("aria-label", "Count").children(String(model.count)),
      h.div.class("actions").children(
        h.button.class("increment").on("click", CounterMessage.ClickedAdd({ amount: 1 }))
          .children("+1"),
        h.button.class("reset").disabled(model.resetting)
          .on("click", CounterMessage.ClickedResetAfterDelay())
          .children(model.resetting ? "Resetting…" : "Reset in 1 second"),
      ),
      h.div.class(model.resetting ? "progress running" : "progress")
        .attr("aria-hidden", "true").children(h.span),
    ),
});
