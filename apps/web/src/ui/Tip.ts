// A tooltip on a button or a link, with the keys that do the same. It wraps the kit's
// `Tooltip`, so the caller owns whether it is open: one `tip: string | null` field in the Model
// (which tip shows, by key), set to the key on an open request and cleared with `closeTip`.
import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { Tooltip, TooltipProvider, type TooltipSide } from "@effect/ui-kit";

import { Kbd } from "./Kbd.ts";
import "./Tip.css";

export interface TipOptions<M> {
  // Names this tooltip among the caller's tooltips, and in the caller's `tip` field.
  readonly key: string;
  readonly text: string;
  readonly kbds?: ReadonlyArray<string> | undefined;
  readonly side?: TooltipSide | undefined;
  // The text adds to the trigger's own name, so a screen reader reads it as the description, and
  // the card has `role="tooltip"`. Leave it off when the text repeats the trigger's label.
  readonly describes?: boolean | undefined;
  // Usually `model.tip === key`.
  readonly open: boolean;
  readonly onRequestedOpen: M;
  readonly onRequestedClose: M;
}

const DELAY = 400;

// `trigger` is the caller's own button or link builder, with its class, handlers and children. It
// stays the caller's: its click sends the caller's message. The trigger and the card are wrapped
// in a `<span class="ui-tip-anchor">` with `display: contents`, so the layout is the trigger's,
// but a caller's child combinator (`li > button`) no longer reaches the trigger.
export const Tip = <M, B extends View.PartTarget<"button" | "a">>(
  h: Html.H<M>,
  trigger: B,
  options: TipOptions<M>,
) =>
  Tooltip(h, {
    key: options.key,
    props: {
      open: options.open,
      delay: DELAY,
      side: options.side ?? "bottom",
      sideOffset: 8,
      collisionPadding: 8,
      describesTrigger: options.describes === true,
    },
    onEmit: {
      RequestedOpen: () => options.onRequestedOpen,
      RequestedClose: () => options.onRequestedClose,
    },
    view: (tooltip) =>
      h.span
        .class("ui-tip-anchor")
        .children(
          tooltip.trigger(trigger),
          tooltip
            .positioner(h.div.class("ui-tip"))
            .children(
              tooltip
                .popup(h.div.class("ui-tip-card"))
                .children(
                  h.span.class("ui-tip-text").children(options.text),
                  options.kbds !== undefined &&
                    options.kbds.length > 0 &&
                    h.span
                      .class("ui-tip-keys")
                      .children((options.kbds ?? []).map((key) => Kbd(h, key))),
                ),
            ),
        ),
  });

// What the caller's `update` does with a close request, for a `tip: string | null` field: another
// tip may have opened since, and stays. An open request just sets `tip` to its key.
export const closeTip = (current: string | null, key: string): string | null =>
  current === key ? null : current;

// Once one tip of the group has shown, the next opens without the hover delay, for 300 ms after
// the last one closed. The editor's root wraps its view in one.
export const TipGroup = <M, R>(h: Html.H<M>, content: View.Content<M, R>) =>
  TooltipProvider(h, { props: { timeout: 300 }, view: () => content });
