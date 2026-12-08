// The transitions panel: one card per transition, each with a small picture of what it does that
// plays while the pointer is on it. A card is clicked to give it to what is selected, or dragged
// onto the picture or onto a scene in the timeline.
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { SceneData } from "./domain/Draft.ts";
import { entranceAt, thingAt } from "./Place.logic.ts";
import {
  ENTRANCE,
  INTO,
  activeOf,
  applyCard,
  blockedOf,
  cardsOf,
  type Card,
  type Group,
} from "./Transitions.logic.ts";
import "./Transitions.css";

const TransitionsProps = Schema.Struct({
  scene: SceneData,
  // The scene's place in the video, counted from 0: the first one has nothing to come in from.
  index: Schema.Number,
  // What is selected on the picture, as the field it names.
  picked: Schema.optional(Schema.String),
  // The sentence under the playhead, where a new entrance, exit or swap goes.
  step: Schema.Number,
});
export type TransitionsProps = typeof TransitionsProps.Type;

const GroupName = Schema.Literals(["scene", "in", "out", "swap"]);

const TransitionsMessage = UiSchema.TaggedEnum({
  ClickedCard: { group: GroupName, how: Schema.String },
});

export const TransitionsEvents = UiSchema.TaggedEnum({
  RequestedChange: { scene: SceneData },
});
export type TransitionsEvents = typeof TransitionsEvents.Type;

// A card that can be dragged says in `data-drag` where it goes. One listener on the panel reads it
// when a drag starts: a way in or out for the picture, a transition for a scene of the timeline.
export const CarryCards = Mount.make("CarryCards", {}, (node: HTMLElement) =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const start = (event: DragEvent) => {
        const card =
          event.target instanceof Element ? event.target.closest<HTMLElement>("[data-drag]") : null;
        const how = card?.dataset["how"];
        if (!card || !how || !event.dataTransfer) return;
        const group = card.dataset["drag"];
        if (group === "scene") event.dataTransfer.setData(INTO, how);
        else event.dataTransfer.setData(ENTRANCE, group === "out" ? `out:${how}` : how);
        event.dataTransfer.effectAllowed = "copy";
      };
      node.addEventListener("dragstart", start);
      return start;
    }),
    (start) => Effect.sync(() => node.removeEventListener("dragstart", start)),
  ).pipe(Effect.as(Component.noop)),
);

const TransitionsDef = Html.component({
  name: "Transitions",
  restore: false,
  props: TransitionsProps,
  model: Schema.Struct({}),
  message: TransitionsMessage,
  events: TransitionsEvents,
});

const LABELS = { scene: "between scenes", in: "in", out: "out", swap: "swap" } as const;

const NEEDS = {
  words: ["T", "Only for words: a text, code or a verdict"],
  shape: ["✎", "Only for a shape of a whiteboard"],
} as const;

// The small picture of a card. Two tiles where one thing gives way to another, one tile where
// something comes or goes, a word that is typed, a stroke that is drawn.
const demo = TransitionsDef.fragment((h, group: Group, how: string) => {
  // A shift: "take" slides over while "one" fades out and "ten" fades in.
  if (group === "swap" && how === "shift")
    return [
      h.i
        .key("a")
        .class("line", "a")
        .children(h.b.class("w", "x").children("one"), " ", h.b.class("w", "s").children("take")),
      h.i
        .key("b")
        .class("line", "b")
        .children(h.b.class("w", "s").children("take"), " ", h.b.class("w", "x").children("ten")),
    ];
  if (group === "scene" || group === "swap")
    return [
      h.i.key("a").class("tile", "a").children("A"),
      h.i.key("b").class("tile", "b").children("B"),
    ];
  if (how === "type") return h.i.class("word").children("EXAMPLE");
  if (how === "draw")
    return h.svg
      .attr("viewBox", "0 0 120 68")
      .attr("aria-hidden", "true")
      .children(
        h.path
          .attr(
            "d",
            "M22 18 C40 12 84 14 99 19 C103 30 102 42 98 51 C76 56 40 55 21 50 C17 40 18 28 22 18",
          )
          .attr("pathLength", "1"),
      );
  return h.i.class("tile", "a").children("A");
});

const card = TransitionsDef.fragment((h, group: Group, each: Card, place: string | undefined) => {
  const { scene, index } = h.props;
  const blocked = blockedOf(scene, index, place, group, each);
  const on = blocked === undefined && activeOf(scene, place, group) === each.how;
  const needs = each.needs && NEEDS[each.needs];
  const button = h.button
    .key(each.how)
    .attr("type", "button")
    .class("card", group, on && "on", blocked !== undefined && "off")
    .attr("data-how", each.how)
    .attr("aria-label", `${each.how}, ${LABELS[group]}`)
    .attr("aria-pressed", String(on))
    // A card that cannot be picked is disabled. It still plays under the pointer and says why
    // in its title.
    .disabled(blocked !== undefined)
    .attr("aria-disabled", blocked === undefined ? undefined : "true")
    .attr(
      "title",
      blocked ?? (group === "swap" ? "Click to use it" : "Click, or drag it where it should go"),
    )
    .on("click", TransitionsMessage.ClickedCard({ group, how: each.how }));
  const carried = blocked === undefined && group !== "swap";
  return (carried ? button.attrs({ draggable: "true", "data-drag": group }) : button).children(
    h.span
      .class("stage", `d-${each.how}`)
      .attr("aria-hidden", "true")
      .children(demo(h, group, each.how)),
    h.span
      .class("name")
      .children(each.how, needs && h.i.class("needs").attr("title", needs[1]).children(needs[0])),
  );
});

const section = TransitionsDef.fragment(
  (h, group: Group, title: string, hint: string, place: string | undefined) =>
    h.section
      .key(group)
      .children(
        h.h3(title),
        h.p.class("hint").children(hint),
        h.div.class("grid").children(cardsOf(group).map((each) => card(h, group, each, place))),
      ),
);

// Where a new way out goes: the sentence under the playhead, or the one the thing comes in, since it
// never leaves before it is there.
const leavesAt = (scene: SceneData, thing: string | undefined, step: number) => {
  const entrance = thing === undefined ? undefined : entranceAt(scene, thing);
  return entrance !== undefined && entrance.step >= step
    ? `It leaves in sentence ${entrance.step + 1}, once it has come in.`
    : `It leaves in sentence ${step + 1}, the one under the playhead.`;
};

export const Transitions = TransitionsDef.make({
  init: () => ({}),
  update: {
    ClickedCard: ($, { group, how }) => {
      const { scene, index, picked, step } = $.props;
      const next = applyCard(scene, index, picked, group, how, step);
      return next === scene ? $.model : $.emit(TransitionsEvents.RequestedChange({ scene: next }));
    },
  },
  view: (h) => {
    const { scene, picked, step, index } = h.props;
    const thing = thingAt(scene, picked);
    const name = thing ?? "The selected thing";
    return h.div
      .attr("data-c", "Transitions")
      .onMount(CarryCards())
      .children(
        h.p
          .class("lead")
          .children("Hover a card to see it. Click it, or drag it where it should go."),
        section(
          h,
          "scene",
          index === 0 ? "Scene 1 opens the video" : `Scene ${index + 1} comes in with`,
          index === 0
            ? "Nothing comes before it, so it has no way in. Drag a card onto a later scene in the timeline to give it to that one."
            : "From the scene before it. Drag a card onto a scene in the timeline to give it to that one.",
          picked,
        ),
        section(
          h,
          "in",
          `${name} comes in`,
          thing === undefined
            ? "Click something on the picture first."
            : "Click a card, or drag it onto something on the picture.",
          picked,
        ),
        section(
          h,
          "out",
          `${name} goes out`,
          `${leavesAt(scene, thing, step)} The card that is on takes it away again.`,
          picked,
        ),
        section(
          h,
          "swap",
          `${name} gives way to another`,
          "On a whiteboard. It swaps with the item after it; the inspector picks another.",
          picked,
        ),
      );
  },
});
