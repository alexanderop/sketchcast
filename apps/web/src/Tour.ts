// A short tour of the editor. One card points at the element of each step, found anywhere in the
// page by its `data-tour` attribute, with a ring on that element. The card does not trap the
// pointer: the editor stays usable under it, and a click elsewhere leaves the tour open.
import { Mount, Subscription, UiSchema } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { Positioning } from "@effect/ui-kit";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { isKey, KEYMAP } from "./keys.logic.ts";
import { selectorOf } from "./Tour.logic.ts";
import "./Tour.css";

// The shape of `TourStep` in `Tour.logic.ts`, as a Schema for props.
export const TourStep = Schema.Struct({
  id: Schema.String,
  target: Schema.String,
  title: Schema.String,
  body: Schema.String,
  side: Schema.Literals(["top", "right", "bottom", "left"]),
  align: Schema.Literals(["start", "center", "end"]),
});
export type TourStep = typeof TourStep.Type;

const TourProps = Schema.Struct({
  steps: Schema.Array(TourStep),
  // The owner opens the tour; it starts from the first step each time it opens.
  open: Schema.Boolean,
});
export type TourProps = typeof TourProps.Type;

const TourModel = Schema.Struct({
  index: Schema.Number,
  // Where the card ended up, as the positioner reported it.
  placement: Schema.NullOr(Positioning.Placement),
  // The focus is on a button of the card: Enter is that button's then.
  inCard: Schema.Boolean,
});
type TourModel = typeof TourModel.Type;

export const TourMessage = UiSchema.TaggedEnum({
  ClosedTour: {},
  ClickedNext: {},
  ClickedBack: {},
  ClickedSkip: {},
  PressedKey: { key: Schema.String },
  FocusedCard: {},
  BlurredCard: {},
  ChangedPlacement: { placement: Positioning.Placement },
});
export type TourMessage = typeof TourMessage.Type;

// Done or Skip, Escape, or Enter or the right arrow on the last step. `finished` is false when
// the tour was skipped. The owner closes it.
export const TourEvents = UiSchema.TaggedEnum({ RequestedClose: { finished: Schema.Boolean } });
export type TourEvents = typeof TourEvents.Type;

// The element the current step points at gets this attribute, styled in `Tour.css`.
const RING = "data-tour-on";

// Places the card next to the step's element, and while the card shows: rings that element,
// puts the focus on the card's main button for each step, and gives the focus back to where it
// was when the tour ends. Started from the palette, that place is in a dialog that is gone by
// then: the focus goes nowhere.
export const ShowTourStep = Mount.makeStream(
  "ShowTourStep",
  { args: { position: Positioning.TrackPositionArgs, target: Schema.String } },
  (node: HTMLElement, args, changes) =>
    Stream.callback<Positioning.Placement>((queue) =>
      Effect.gen(function* () {
        const document = node.ownerDocument;
        const before = document.activeElement;
        const returnTo = before instanceof HTMLElement && !node.contains(before) ? before : null;
        let ringed: Element | null = null;
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            ringed?.removeAttribute(RING);
            if (returnTo?.isConnected && returnTo.checkVisibility()) returnTo.focus();
            else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          }),
        );
        const positions = yield* Queue.unbounded<Positioning.TrackPositionArgs>();
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            ringed?.removeAttribute(RING);
            ringed = document.querySelector(`[data-tour="${CSS.escape(next.target)}"]`);
            ringed?.setAttribute(RING, "");
            node.querySelector<HTMLElement>("[data-tour-next]")?.focus();
            Queue.offerUnsafe(positions, next.position);
          }),
        ).pipe(Effect.forkScoped);
        yield* Stream.runForEach(
          Positioning.trackPosition(node, args.position, Stream.fromQueue(positions)),
          (placement) => Effect.sync(() => Queue.offerUnsafe(queue, placement)),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// The editor has one tour, so its arrow's id is fixed.
const ARROW = "tour-arrow";

// What the positioner is given for a step: next to its element, 10px off, clear of the window's
// edge by 12px, with the arrow pointing at the element.
export const positionOf = (step: TourStep) =>
  Positioning.trackArgs(
    { side: step.side, align: step.align, sideOffset: 10, collisionPadding: 12 },
    { side: step.side, anchorSelector: selectorOf(step), arrowId: ARROW },
  );

const clampIndex = (model: TourModel, steps: ReadonlyArray<TourStep>) =>
  Math.max(0, Math.min(model.index, steps.length - 1));

const TourDef = Html.component({
  name: "Tour",
  props: TourProps,
  model: TourModel,
  message: TourMessage,
  events: TourEvents,
  restore: () => ({ index: 0, placement: null, inCard: false }),
});

const forward = TourDef.update(($) => {
  const index = clampIndex($.model, $.props.steps);
  return index < $.props.steps.length - 1
    ? $.evolve({ index: index + 1 })
    : $.emit(TourEvents.RequestedClose({ finished: true }));
});

const back = TourDef.update(($) => {
  const index = clampIndex($.model, $.props.steps);
  return index > 0 ? $.evolve({ index: index - 1 }) : $.model;
});

const skip = TourDef.update(($) => $.emit(TourEvents.RequestedClose({ finished: false })));

export const Tour = TourDef.make({
  init: () => ({ index: 0, placement: null, inCard: false }),
  update: {
    ClosedTour: ($) => $.evolve({ index: 0, placement: null, inCard: false }),
    ClickedNext: forward,
    ClickedBack: back,
    ClickedSkip: skip,
    // The key as the subscription heard it, without modifiers: only the table's keys arrive.
    PressedKey: ($, { key }) => {
      const pressed = { key, shift: false, ctrl: false, meta: false, alt: false };
      if (isKey(KEYMAP.tour.back, pressed)) return $.combine(back);
      if (isKey(KEYMAP.tour.skip, pressed)) return $.combine(skip);
      return $.combine(forward);
    },
    FocusedCard: ($) => $.evolve({ inCard: true }),
    BlurredCard: ($) => $.evolve({ inCard: false }),
    ChangedPlacement: ($, { placement }) => $.evolve({ placement }),
  },
  // While the tour is open: → or Enter next, ← back, Escape skips. A key typed into a field is
  // left alone, and Enter on a button of the card is that button's. Heard before the editor's own
  // shortcuts, which see the cancelled default and leave the key.
  subscriptions: ({ props, model }) => [
    // Closed, by the owner or after a request, it starts from the first step next time.
    !props.open && Subscription.make("closed", Stream.make(TourMessage.ClosedTour())),
    props.open &&
      HtmlSubscription.onDocument(
        "keydown",
        (pressed) => {
          if (pressed.editable) return undefined;
          // Enter on a button of the card is that button's.
          if (pressed.key === "Enter" && model.inCard) return undefined;
          return Object.values(KEYMAP.tour).some((binding) => isKey(binding, pressed))
            ? TourMessage.PressedKey({ key: pressed.key })
            : undefined;
        },
        { capture: true, preventDefault: true },
      ),
  ],
  view: (h, model) => {
    const steps = h.props.steps;
    const index = clampIndex(model, steps);
    const step = steps[index];
    if (!h.props.open || step === undefined) return h.div.attr("data-c", "Tour");
    const position = positionOf(step);
    const side = model.placement?.side ?? step.side;
    const last = index === steps.length - 1;
    return h.div.attr("data-c", "Tour").children(
      h.div
        .class("positioner")
        .popover("manual", true)
        .attrs({
          style: Positioning.positionerStyle(position.positionMethod),
          "data-side": side,
          "data-align": model.placement?.align ?? step.align,
        })
        .onMount(
          ShowTourStep({ position, target: step.target }).pipe(
            Mount.map((placement) => TourMessage.ChangedPlacement({ placement })),
          ),
        )
        .children(
          h.section
            .class("card")
            .attrs({ role: "dialog", "aria-label": `Tour: ${step.title}` })
            .on("focusin", ({ within }) => (within ? undefined : TourMessage.FocusedCard()))
            .on("focusout", ({ within }) => (within ? undefined : TourMessage.BlurredCard()))
            .children(
              h.p.class("count").children(`${index + 1} of ${steps.length}`),
              h.h2(step.title),
              h.p.class("body").children(step.body),
              h.div.class("row").children(
                h.button
                  .class("btn", "ghost", "skip")
                  .on("click", TourMessage.ClickedSkip())
                  .children("Skip"),
                h.span.class("grow"),
                index > 0 &&
                  h.button.class("btn").on("click", TourMessage.ClickedBack()).children("Back"),
                h.button
                  .class("btn", "solid")
                  .attr("data-tour-next", "")
                  .on("click", TourMessage.ClickedNext())
                  .children(last ? "Done" : "Next"),
              ),
            ),
          h.span
            .class("arrow")
            .id(ARROW)
            .attrs({ "aria-hidden": "true", style: Positioning.arrowStyle(side) })
            .children(
              h.svg
                .attrs({ viewBox: "0 0 30 10", preserveAspectRatio: "none" })
                .children(h.polygon.attr("points", "0,0 30,0 15,10")),
            ),
        ),
    );
  },
});
