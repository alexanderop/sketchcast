// The timeline's item bars: for the selected blocks scene or canvas, one bar per thing from the
// second it comes onto the picture to the second it is gone. A click selects the thing; dragging
// an end changes the move that brings it in or takes it out. The owner keeps the draft and the
// selection, so both are requests.
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { SceneData } from "./domain/Draft.ts";
import {
  barsOf,
  readoutOf,
  retimeEdge,
  settle,
  type Bar,
  type Edge,
  type Span,
} from "./ItemBars.logic.ts";
import "./ItemBars.css";

const Timing = Schema.Struct({ starts: Schema.Array(Schema.Number), end: Schema.Number });

export const ItemBarsProps = Schema.Struct({
  scene: SceneData,
  // Its place in the video, counted through all parts.
  index: Schema.Number,
  // When its sentences start and when it ends, in seconds into the video.
  timing: Timing,
  // Pixels per second, as the rest of the timeline.
  scale: Schema.Number,
  // What is selected, as the field it names, such as `item:box` or `item:box:text`.
  picked: Schema.optionalKey(Schema.String),
});
export type ItemBarsProps = typeof ItemBarsProps.Type;

const Side = Schema.Literals(["in", "out"]);

export const ItemBarsMessage = UiSchema.TaggedEnum({
  ClickedBar: { id: Schema.String },
  // An end was let go `seconds` into the video. One only clicked is a click on its bar.
  DroppedEdge: { id: Schema.String, side: Side, span: Schema.Number, seconds: Schema.Number },
});
export type ItemBarsMessage = typeof ItemBarsMessage.Type;

export const ItemBarsEvents = UiSchema.TaggedEnum({
  Picked: { place: Schema.String },
  RequestedChange: { scene: Schema.Number, data: SceneData },
});
export type ItemBarsEvents = typeof ItemBarsEvents.Type;

// One row per thing.
export const ROW = 16;

// Pointer work on the bars: an end follows the pointer inside its limits, lands on a sentence's
// start when it comes close, and says where its move would be. It is moved here and not by the
// view, so a drag redraws nothing; the ends of a swap move together.
export const TrackItemDrag = Mount.makeStream(
  "TrackItemDrag",
  { args: { scale: Schema.Number, starts: Schema.Array(Schema.Number), end: Schema.Number } },
  (node: HTMLElement, args, changes) =>
    Stream.callback<ItemBarsMessage>((queue) =>
      Effect.gen(function* () {
        let { scale, starts, end } = args;
        const number = (grip: HTMLElement, key: string) => Number(grip.dataset[key]);
        const edgeOf = (grip: HTMLElement) => ({
          side: grip.dataset["side"] === "out" ? ("out" as const) : ("in" as const),
          lo: number(grip, "lo"),
          hi: number(grip, "hi"),
          takes: number(grip, "takes"),
        });
        let held:
          | { grip: HTMLElement; x: number; dx: number; seconds: number; with: HTMLElement[] }
          | undefined;
        const readout = () => node.querySelector<HTMLElement>(".readout");
        const reset = (grips: ReadonlyArray<HTMLElement>) => {
          for (const grip of grips) {
            const bar = grip.closest<HTMLElement>(".bar");
            bar?.style.removeProperty("translate");
            bar?.style.removeProperty("--dw");
            bar?.classList.remove("held");
          }
          readout()?.setAttribute("hidden", "");
        };
        const down = (event: PointerEvent) => {
          if (event.button !== 0 || !(event.target instanceof Element)) return;
          const grip = event.target.closest<HTMLElement>("[data-grip]");
          if (!grip) return;
          event.preventDefault();
          const key = grip.dataset["key"];
          // The other end of a swap is the same move, so its bar follows.
          const together = key
            ? [...node.querySelectorAll<HTMLElement>(`[data-grip][data-key="${key}"]`)]
            : [grip];
          held = { grip, x: event.clientX, dx: 0, seconds: number(grip, "handle"), with: together };
          grip.setPointerCapture(event.pointerId);
        };
        const move = (event: PointerEvent) => {
          if (!held) return;
          held.dx = event.clientX - held.x;
          const edge = edgeOf(held.grip);
          const handle = number(held.grip, "handle");
          held.seconds = settle(edge, { starts, end }, scale, handle + held.dx / scale);
          const shift = (held.seconds - handle) * scale;
          for (const grip of held.with) {
            const bar = grip.closest<HTMLElement>(".bar");
            if (!bar) continue;
            bar.classList.add("held");
            if (grip.dataset["side"] === "in") {
              bar.style.translate = `${shift}px 0`;
              bar.style.setProperty("--dw", `${-shift}px`);
            } else bar.style.setProperty("--dw", `${shift}px`);
          }
          const shown = readout();
          if (!shown) return;
          shown.textContent = readoutOf(edge, { starts, end }, held.seconds);
          shown.style.left = `${held.seconds * scale}px`;
          shown.style.top = `${held.grip.closest<HTMLElement>(".bar")?.offsetTop ?? 0}px`;
          shown.classList.toggle("left", edge.side === "out");
          shown.removeAttribute("hidden");
        };
        const up = () => {
          if (!held) return;
          const { grip, dx, seconds } = held;
          reset(held.with);
          held = undefined;
          const id = grip.dataset["id"] ?? "";
          Queue.offerUnsafe(
            queue,
            Math.abs(dx) < 3
              ? ItemBarsMessage.ClickedBar({ id })
              : ItemBarsMessage.DroppedEdge({
                  id,
                  side: edgeOf(grip).side,
                  span: number(grip, "span"),
                  seconds,
                }),
          );
        };
        yield* Effect.acquireRelease(
          Effect.sync(() => {
            node.addEventListener("pointerdown", down);
            node.addEventListener("pointermove", move);
            node.addEventListener("pointerup", up);
            node.addEventListener("pointercancel", up);
          }),
          () =>
            Effect.sync(() => {
              node.removeEventListener("pointerdown", down);
              node.removeEventListener("pointermove", move);
              node.removeEventListener("pointerup", up);
              node.removeEventListener("pointercancel", up);
            }),
        );
        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            ({ scale, starts, end } = next);
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

// The row scrolls up and down on its own. It brings the bar of the selected thing into view when
// the selection changes, and says how many bars are below its lower edge, which the row shows.
export const FollowBars = Mount.make(
  "FollowBars",
  { args: { picked: Schema.String } },
  (node: HTMLElement, _args, changes) =>
    Effect.gen(function* () {
      const hidden = () => {
        const bottom = node.scrollTop + node.clientHeight;
        const below = [...node.querySelectorAll<HTMLElement>(".bar")].filter(
          (bar) => bar.offsetTop + bar.offsetHeight / 2 > bottom,
        );
        const count = new Set(below.map((bar) => bar.dataset["bar"])).size;
        if (count) node.dataset["more"] = `${count} more ▾`;
        else delete node.dataset["more"];
      };
      const reveal = () => {
        const bar = node.querySelector<HTMLElement>(".bar.on");
        if (bar) {
          // Room is left under it for the tag that counts the bars further down.
          const [top, bottom] = [bar.offsetTop - 2, bar.offsetTop + bar.offsetHeight + ROW];
          if (top < node.scrollTop) node.scrollTop = top;
          else if (bottom > node.scrollTop + node.clientHeight)
            node.scrollTop = bottom - node.clientHeight;
        }
        hidden();
      };
      yield* Effect.acquireRelease(
        Effect.sync(() => {
          const observer = new ResizeObserver(hidden);
          observer.observe(node);
          node.addEventListener("scroll", hidden, { passive: true });
          return observer;
        }),
        (observer) =>
          Effect.sync(() => {
            observer.disconnect();
            node.removeEventListener("scroll", hidden);
          }),
      );
      return yield* Stream.runForEach(changes, () => Effect.sync(reveal)).pipe(
        Effect.as(Component.noop),
      );
    }),
);

const ItemBarsDef = Html.component({
  name: "ItemBars",
  restore: false,
  props: ItemBarsProps,
  model: Schema.Struct({}),
  message: ItemBarsMessage,
  events: ItemBarsEvents,
});

const px = (value: number) => `${value}px`;

const edgeTitle = (bar: Bar, edge: Edge) => {
  const fixed = edge.lo === edge.hi;
  const what = edge.side === "in" ? "comes in" : "goes out";
  if (fixed) return `${bar.id} ${what}: ${edge.says}. There is no room to move it.`;
  return `${bar.id} ${what}: ${edge.says}. Drag to change when it ${what}${
    edge.step === undefined
      ? ""
      : edge.side === "in"
        ? ", to the scene's start to have it there from the start"
        : ", to the scene's end to keep it to the end"
  }.`;
};

const grip = ItemBarsDef.fragment((h, bar: Bar, edge: Edge, span: number) =>
  h.span
    .class("grip", edge.side, edge.lo === edge.hi && "fixed")
    .attrs({
      "data-grip": "",
      "data-id": bar.id,
      "data-side": edge.side,
      "data-span": String(span),
      "data-handle": String(edge.handle),
      "data-lo": String(edge.lo),
      "data-hi": String(edge.hi),
      "data-takes": String(edge.takes),
    })
    // The two ends of a swap are one move, so both carry its key.
    .attr("data-key", edge.step === undefined ? undefined : `${edge.step}-${edge.index}`)
    .attr("title", edgeTitle(bar, edge))
    .attr("aria-hidden", "true"),
);

const stretch = ItemBarsDef.fragment(
  (h, bar: Bar, span: Span, s: number, lane: number, scale: number) =>
    h.div
      .key(`${bar.id}-${s}`)
      .class("bar", bar.kind, bar.picked && "on")
      .attr("data-bar", bar.id)
      .style({
        left: px(span.start * scale),
        top: px(2 + lane * ROW),
        "--w": px(Math.max(4, (span.end - span.start) * scale)),
        "--in": px(span.in.length * scale),
        "--out": px(span.out.length * scale),
      })
      .children(
        h.button
          .attr("type", "button")
          .class("body")
          .attr("aria-label", bar.name)
          .attr("aria-pressed", String(bar.picked))
          .attr(
            "title",
            `${bar.name}. Click to select it; drag an end to change when it comes or goes.`,
          )
          .on("click", ItemBarsMessage.ClickedBar({ id: bar.id }))
          .children(
            h.span.class("sign").attr("aria-hidden", "true").children(bar.sign),
            h.span.class("id").children(bar.id),
          ),
        bar.marks
          .filter((mark) => mark.at >= span.start && mark.at <= span.end)
          .map((mark, m) =>
            h.i
              .key(`mark-${m}`)
              .class("mark", mark.does)
              .style({ left: px((mark.at - span.start) * scale) })
              .attr("title", `${mark.does} at ${mark.at.toFixed(2)} s`)
              .attr("aria-hidden", "true"),
          ),
        grip(h, bar, span.in, s),
        grip(h, bar, span.out, s),
      ),
);

export const ItemBars = ItemBarsDef.make({
  init: () => ({}),
  update: ($, message) =>
    ItemBarsMessage.match(message, {
      ClickedBar: ({ id }) => {
        const bar = barsOf($.props.scene, $.props.timing, undefined).find((each) => each.id === id);
        return bar === undefined ? $.model : $.emit(ItemBarsEvents.Picked({ place: bar.place }));
      },
      DroppedEdge: ({ id, side, span, seconds }) => {
        const data = retimeEdge($.props.scene, $.props.timing, id, side, span, seconds);
        return data === $.props.scene
          ? $.model
          : $.emit(ItemBarsEvents.RequestedChange({ scene: $.props.index, data }));
      },
    }),
  view: (h) => {
    const { scene, timing, scale, picked } = h.props;
    const bars = barsOf(scene, timing, picked);
    const start = timing.starts[0] ?? 0;
    return h.div
      .attr("data-c", "ItemBars")
      .style({ "--hint": px(start * scale) })
      .onMount(FollowBars({ picked: picked ?? "" }))
      .children(
        h.div
          .class("rows")
          .attr("role", "group")
          .attr("aria-label", "Item bars")
          .style({ height: px(bars.length * ROW + 4) })
          .onMount(TrackItemDrag({ scale, starts: timing.starts, end: timing.end }))
          .children(
            // The scene, and a line where each of its sentences starts.
            h.span
              .class("span")
              .style({ left: px(start * scale), width: px((timing.end - start) * scale) }),
            timing.starts.map((at, s) =>
              h.span
                .key(`sentence-${s}`)
                .class("sentence")
                .style({ left: px(at * scale) })
                .attr("data-sentence", String(s + 1)),
            ),
            bars.flatMap((bar, lane) =>
              bar.spans.map((span, s) => stretch(h, bar, span, s, lane, scale)),
            ),
            h.output.class("readout").attr("hidden", ""),
          ),
      );
  },
});
