// The script as a list: parts, and the scenes inside them. Select a scene to edit it, or add, move,
// copy and delete scenes here. A right-click on a scene or a part offers the same and more.
import { Component, Mount, UiSchema } from "@effect/ui";
import { Html, HtmlCommand } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { deletesFocusedScene, keysOf } from "./actions.logic.ts";
import { isKeyName, KEYMAP } from "./keys.logic.ts";
import { markOf } from "./App.logic.ts";
import type { SceneData } from "./domain/Draft.ts";
import { MenuDo, Note, PartView } from "./domain/Editor.ts";
import { VideoState } from "./domain/State.ts";
import { partMenu, sceneMenu } from "./menus.logic.ts";
import { RightMenu, rightMenuOf } from "./RightMenu.ts";
import { SceneCard } from "./SceneCard.ts";
import { KIND_GROUPS, KINDS, labelOf, sentencesOf } from "./scenes.ts";
import { Empty } from "./ui/Empty.ts";
import { KindLook } from "./ui/KindLook.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import "./Outline.css";
import { Icon } from "./ui/Icon.ts";

export const OutlineProps = Schema.Struct({
  state: VideoState,
  parts: Schema.Array(PartView),
  // The selected scene, counted across all parts.
  selected: Schema.optional(Schema.Number),
  // A slow job runs: listening and recording wait.
  busy: Schema.Boolean,
  // The agent is running: the menu's "Ask Claude" items wait.
  agentWorking: Schema.Boolean,
  // The part whose voice plays, or -1.
  playingPart: Schema.Number,
  // What the check and the critic say, per scene.
  notes: Schema.Array(Schema.Array(Note)),
});
export type OutlineProps = typeof OutlineProps.Type;

const OutlineModel = Schema.Struct({
  tip: Schema.NullOr(Schema.String),
  // The part whose kind picker is open.
  adding: Schema.NullOr(Schema.Number),
  // A part name being typed, until the field reports the change.
  naming: Schema.NullOr(Schema.Struct({ part: Schema.Number, text: Schema.String })),
  // The right-click menu: which target it was last opened for, and whether it is open.
  menu: Schema.NullOr(Schema.Struct({ target: Schema.String, open: Schema.Boolean })),
});
type OutlineModel = typeof OutlineModel.Type;

export const OutlineMessage = UiSchema.TaggedEnum({
  ClickedScene: { scene: Schema.Number },
  PressedEnterOnScene: { scene: Schema.Number },
  PressedDeleteOnScene: { scene: Schema.Number },
  ClickedMoveScene: { scene: Schema.Number, by: Schema.Number },
  ClickedCopyScene: { scene: Schema.Number },
  ClickedRemoveScene: { scene: Schema.Number },
  ClickedListen: { part: Schema.Number },
  ClickedRecord: { part: Schema.Number },
  ClickedAddScene: { part: Schema.Number },
  ClickedKind: { part: Schema.Number, kind: Schema.Number },
  ClickedRemovePart: { part: Schema.Number },
  ClickedAddPart: {},
  UpdatedPartName: { part: Schema.Number, text: Schema.String },
  ChangedPartName: { part: Schema.Number, text: Schema.String },
  BlurredPartName: { part: Schema.Number },
  RequestedOpenTip: { key: Schema.String },
  RequestedCloseTip: { key: Schema.String },
  RequestedOpenMenu: { target: Schema.String },
  RequestedCloseMenu: {},
  ChoseMenuItem: { does: MenuDo },
});
export type OutlineMessage = typeof OutlineMessage.Type;

export const OutlineEvents = UiSchema.TaggedEnum({
  RequestedSelect: { scene: Schema.Number },
  RequestedAddScene: { part: Schema.Number, at: Schema.Number, kind: Schema.Number },
  RequestedRemoveScene: { scene: Schema.Number },
  RequestedMoveScene: { scene: Schema.Number, by: Schema.Number },
  RequestedCopyScene: { scene: Schema.Number },
  // Without `after`, the new part goes at the end.
  RequestedAddPart: { after: Schema.optional(Schema.Number) },
  RequestedRenamePart: { part: Schema.Number, name: Schema.String },
  RequestedRemovePart: { part: Schema.Number },
  RequestedRecord: { part: Schema.Number },
  RequestedListen: { part: Schema.Number },
  // A menu item the outline does not do itself, like asking Claude about a scene.
  Chose: { does: MenuDo },
});
export type OutlineEvents = typeof OutlineEvents.Type;

// The name field of the part being renamed from the menu.
const PartName = Html.ref("PartName", "input");

// A scene selected from elsewhere, like the timeline or the next scene to fix, comes into view.
// Not on the first render, as before.
export const KeepSelectedInView = Mount.make(
  "KeepSelectedInView",
  { args: { selected: Schema.NullOr(Schema.Number) } },
  (node: HTMLElement, _args, changes) =>
    Stream.runForEach(Stream.drop(changes, 1), ({ selected }) =>
      Effect.sync(() => {
        if (selected === null) return;
        node.querySelector(`[data-scene="${selected}"]`)?.scrollIntoView({ block: "nearest" });
      }),
    ).pipe(Effect.as(Component.noop)),
);

const sceneTarget = (scene: number) => `scene-${scene}`;
const partTarget = (part: number) => `part-${part}`;
const indexIn = (target: string, prefix: string) =>
  target.startsWith(prefix) ? Number(target.slice(prefix.length)) : undefined;

const totalOf = (props: OutlineProps) =>
  props.parts.reduce((sum, part) => sum + part.scenes.length, 0);

const menuOf = (props: OutlineProps, target: string) => {
  const scene = indexIn(target, "scene-");
  if (scene !== undefined) {
    const data = props.parts.flatMap((part) => part.scenes)[scene];
    return data === undefined
      ? []
      : sceneMenu({
          index: scene,
          scene: data,
          parts: props.parts,
          notes: props.notes[scene]?.length ?? 0,
          busy: props.busy,
          agentWorking: props.agentWorking,
        });
  }
  const part = props.parts[indexIn(target, "part-") ?? -1];
  return part === undefined
    ? []
    : partMenu({
        index: part.index,
        name: part.name,
        scenes: part.scenes.length,
        parts: props.parts.length,
        playing: props.playingPart === part.index,
        busy: props.busy,
      });
};

export const Outline = Html.component({
  name: "Outline",
  restore: false,
  props: OutlineProps,
  model: OutlineModel,
  message: OutlineMessage,
  events: OutlineEvents,
}).make({
  init: (): OutlineModel => ({ tip: null, adding: null, naming: null, menu: null }),
  update: {
    ClickedScene: ($, { scene }) => $.emit(OutlineEvents.RequestedSelect({ scene })),
    PressedEnterOnScene: ($, { scene }) => $.emit(OutlineEvents.RequestedSelect({ scene })),
    PressedDeleteOnScene: ($, { scene }) =>
      deletesFocusedScene({
        index: scene,
        selected: $.props.selected,
        total: totalOf($.props),
        agentWorking: $.props.agentWorking,
      })
        ? $.emit(OutlineEvents.RequestedRemoveScene({ scene }))
        : $.model,
    ClickedMoveScene: ($, { scene, by }) => $.emit(OutlineEvents.RequestedMoveScene({ scene, by })),
    ClickedCopyScene: ($, { scene }) => $.emit(OutlineEvents.RequestedCopyScene({ scene })),
    ClickedRemoveScene: ($, { scene }) => $.emit(OutlineEvents.RequestedRemoveScene({ scene })),
    ClickedListen: ($, { part }) => $.emit(OutlineEvents.RequestedListen({ part })),
    ClickedRecord: ($, { part }) => $.emit(OutlineEvents.RequestedRecord({ part })),
    ClickedAddScene: ($, { part }) =>
      $.evolve({ adding: (adding) => (adding === part ? null : part) }),
    ClickedKind: ($, { part, kind }) =>
      $.evolve({ adding: null }).emit(
        OutlineEvents.RequestedAddScene({
          part,
          at: $.props.parts[part]?.scenes.length ?? 0,
          kind,
        }),
      ),
    ClickedRemovePart: ($, { part }) => $.emit(OutlineEvents.RequestedRemovePart({ part })),
    ClickedAddPart: ($) => $.emit(OutlineEvents.RequestedAddPart({})),
    UpdatedPartName: ($, { part, text }) => $.evolve({ naming: { part, text } }),
    ChangedPartName: ($, { part, text }) =>
      $.evolve({ naming: null }).emit(OutlineEvents.RequestedRenamePart({ part, name: text })),
    BlurredPartName: ($, { part }) =>
      $.evolve({ naming: (naming) => (naming?.part === part ? null : naming) }),
    RequestedOpenTip: ($, { key }) => $.evolve({ tip: key }),
    RequestedCloseTip: ($, { key }) => $.evolve({ tip: (tip) => closeTip(tip, key) }),
    // A right-click selects the scene first, as Finder does, so the menu and the inspector agree.
    RequestedOpenMenu: ($, { target }) => {
      const scene = indexIn(target, "scene-");
      const opened = $.evolve({ menu: { target, open: true } });
      return scene !== undefined && $.props.selected !== scene
        ? opened.emit(OutlineEvents.RequestedSelect({ scene }))
        : opened;
    },
    RequestedCloseMenu: ($) =>
      $.evolve({ menu: (menu) => menu && { target: menu.target, open: false } }),
    ChoseMenuItem: ($, { does }) => {
      switch (does._tag) {
        case "AddScene":
          return $.emit(OutlineEvents.RequestedAddScene(does));
        case "MoveScene":
          return $.emit(OutlineEvents.RequestedMoveScene(does));
        case "CopyScene":
          return $.emit(OutlineEvents.RequestedCopyScene(does));
        case "RemoveScene":
          return $.emit(OutlineEvents.RequestedRemoveScene(does));
        case "Listen":
          return $.emit(OutlineEvents.RequestedListen(does));
        case "Record":
          return $.emit(OutlineEvents.RequestedRecord(does));
        case "AddPart":
          return $.emit(OutlineEvents.RequestedAddPart({ after: does.after }));
        case "RemovePart":
          return $.emit(OutlineEvents.RequestedRemovePart(does));
        case "RenamePart": {
          // Puts the focus into the part's name, with the name selected, to type a new one.
          const name = $.props.parts[does.part]?.name;
          if (name === undefined) return $.model;
          return $.evolve({ naming: { part: does.part, text: name } }).run(
            HtmlCommand.focus(PartName, () => Component.noop),
            HtmlCommand.select(PartName, () => Component.noop),
          );
        }
        default:
          return $.emit(OutlineEvents.Chose({ does }));
      }
    },
  },
  view: (h, model) => {
    const props = h.props;
    const total = totalOf(props);
    const tip = (key: string, text: string, kbds?: ReadonlyArray<string>) => ({
      key,
      text,
      ...(kbds === undefined ? {} : { kbds }),
      open: model.tip === key,
      onRequestedOpen: OutlineMessage.RequestedOpenTip({ key }),
      onRequestedClose: OutlineMessage.RequestedCloseTip({ key }),
    });
    const sourcesOf = (scene: number) =>
      props.state.lines.filter((line) => line.scene === scene).map((line) => line.source);

    return RightMenu(h, {
      props: {
        open: model.menu?.open === true,
        menu: model.menu === null ? [] : rightMenuOf(menuOf(props, model.menu.target)),
      },
      onEmit: {
        RequestedOpen: ({ target }) => OutlineMessage.RequestedOpenMenu({ target }),
        RequestedClose: () => OutlineMessage.RequestedCloseMenu(),
        Chose: ({ does }) => OutlineMessage.ChoseMenuItem({ does }),
      },
      view: (rightMenu) => {
        const sceneRow = (part: PartView, scene: SceneData, i: number) => {
          const index = part.first + i;
          const on = props.selected === index;
          const mark = markOf(props.notes[index]);
          const sources = sourcesOf(index);
          return rightMenu
            .target(h.div.key(String(index)).class("scene", on && "on"), sceneTarget(index))
            .attrs({
              "data-scene": String(index),
              role: "button",
              tabindex: "0",
              "aria-pressed": String(on),
            })
            .on("click", OutlineMessage.ClickedScene({ scene: index }))
            .on("keydown", ({ key }: { readonly key: string }) =>
              isKeyName(KEYMAP.outline.open, key)
                ? OutlineMessage.PressedEnterOnScene({ scene: index })
                : isKeyName(KEYMAP.outline.delete, key)
                  ? OutlineMessage.PressedDeleteOnScene({ scene: index })
                  : undefined,
            )
            .children(
              h.div.class("thumb").children(SceneCard(h, { name: props.state.name, scene })),
              h.div.class("text").children(
                h.div.class("head").children(
                  h.span.class("meta").children(
                    `${index + 1} · ${labelOf(scene.type)} `,
                    mark &&
                      h.span
                        .class("mark", mark.kind)
                        .attrs({ role: "img", "aria-label": mark.label, title: mark.label })
                        .children(h.i, mark.count > 1 ? String(mark.count) : ""),
                  ),
                  on &&
                    h.span
                      .class("tools")
                      // A click between the tools must not reach the card.
                      .on("click", () => undefined)
                      .children(
                        Tip(
                          h,
                          h.button
                            .class("tool")
                            .attr("aria-label", "Move scene up")
                            .disabled(index === 0)
                            .on("click", OutlineMessage.ClickedMoveScene({ scene: index, by: -1 }))
                            .children(Icon(h, "up")),
                          tip("up", "Move up", keysOf("moveSceneUp")),
                        ),
                        Tip(
                          h,
                          h.button
                            .class("tool")
                            .attr("aria-label", "Move scene down")
                            .disabled(index === total - 1)
                            .on("click", OutlineMessage.ClickedMoveScene({ scene: index, by: 1 }))
                            .children(Icon(h, "down")),
                          tip("down", "Move down", keysOf("moveSceneDown")),
                        ),
                        Tip(
                          h,
                          h.button
                            .class("tool")
                            .attr("aria-label", "Copy scene")
                            .on("click", OutlineMessage.ClickedCopyScene({ scene: index }))
                            .children(Icon(h, "duplicate")),
                          tip("copy", "Duplicate", keysOf("duplicateScene")),
                        ),
                        Tip(
                          h,
                          h.button
                            .class("tool")
                            .attr("aria-label", "Delete scene")
                            .disabled(total === 1)
                            .on("click", OutlineMessage.ClickedRemoveScene({ scene: index }))
                            .children(Icon(h, "close")),
                          tip("delete", "Delete", keysOf("deleteScene")),
                        ),
                      ),
                ),
                sentencesOf(scene).map((say, s) => {
                  const source = sources[s];
                  return h.p
                    .key(String(s))
                    .children(
                      h.i
                        .class("src", source ?? "none")
                        .attr(
                          "title",
                          source === "recorded"
                            ? "your voice"
                            : source === "ai"
                              ? "AI draft"
                              : "no voice yet",
                        ),
                      say,
                    );
                }),
              ),
            );
        };

        const partSection = (part: PartView) => {
          const naming = model.naming?.part === part.index ? model.naming : null;
          const playing = props.playingPart === part.index;
          const adding = model.adding === part.index;
          const name = h.input
            .class("name")
            .attr("aria-label", `Name of part ${part.index + 1}`)
            .value(naming?.text ?? part.name)
            .on("input", ({ value }) =>
              OutlineMessage.UpdatedPartName({ part: part.index, text: value }),
            )
            .on("change", ({ value }) =>
              OutlineMessage.ChangedPartName({ part: part.index, text: value }),
            )
            .on("blur", OutlineMessage.BlurredPartName({ part: part.index }))
            // The field keeps the browser's own menu, to copy and paste.
            .on("contextmenu", () => undefined);
          return h.section
            .key(String(part.index))
            .class("part")
            .children(
              rightMenu
                .target(h.div.class("aim"), partTarget(part.index))
                .attr("tabindex", "-1")
                .children(
                  h.header.attr("data-part", String(part.index)).children(
                    h.span
                      .class(
                        "num",
                        part.lines.length > 0 && part.recorded === part.lines.length && "done",
                        part.recorded > 0 && "some",
                      )
                      .children(String(part.index + 1)),
                    naming === null ? name : name.ref(PartName),
                    h.div.class("acts").children(
                      Tip(
                        h,
                        h.button
                          .class("btn ghost small")
                          .disabled(props.busy)
                          .on("click", OutlineMessage.ClickedListen({ part: part.index }))
                          .children(playing ? "Stop" : "Listen"),
                        tip(
                          `listen-${part.index}`,
                          playing
                            ? "Stop listening"
                            : "Play the voice of this part, sentence after sentence",
                        ),
                      ),
                      Tip(
                        h,
                        h.button
                          .class("btn small")
                          .disabled(props.busy)
                          .on("click", OutlineMessage.ClickedRecord({ part: part.index }))
                          .children("Record part"),
                        tip(
                          `record-${part.index}`,
                          "Record this part in one take, with the teleprompter",
                        ),
                      ),
                    ),
                  ),
                ),
              part.scenes.map((scene, i) => sceneRow(part, scene, i)),
              part.scenes.length === 0 &&
                !adding &&
                Empty(h, { description: "No scenes in this part yet", size: "small" }),
              adding &&
                h.div.class("kinds").children(
                  KIND_GROUPS.map(({ group, title }) =>
                    h.section
                      .key(group)
                      .class("kind-group")
                      .attr("aria-label", title)
                      .children(
                        h.h4.class("kind-head").children(title),
                        KINDS.flatMap((kind, k) =>
                          kind.group === group
                            ? [
                                h.button
                                  .key(kind.label)
                                  .class("kind")
                                  .attr("title", kind.hint)
                                  .on(
                                    "click",
                                    OutlineMessage.ClickedKind({ part: part.index, kind: k }),
                                  )
                                  .children(
                                    KindLook(h, kind.look),
                                    h.strong(kind.label),
                                    h.span.class("meta").children(kind.hint),
                                  ),
                              ]
                            : [],
                        ),
                      ),
                  ),
                ),
              h.footer.children(
                h.button
                  .class("btn ghost small")
                  .on("click", OutlineMessage.ClickedAddScene({ part: part.index }))
                  .children(adding ? "Cancel" : "+ Scene"),
                part.scenes.length === 0 &&
                  props.parts.length > 1 &&
                  h.button
                    .class("btn ghost small")
                    .on("click", OutlineMessage.ClickedRemovePart({ part: part.index }))
                    .children("Delete part"),
              ),
            );
        };

        return h.nav
          .attr("data-c", "Outline")
          .attr("aria-label", "Script")
          .onMount(KeepSelectedInView({ selected: props.selected ?? null }))
          .children(
            props.parts.map(partSection),
            h.button
              .class("btn ghost")
              .on("click", OutlineMessage.ClickedAddPart())
              .children("+ Part"),
            rightMenu.popup(h),
          );
      },
    });
  },
});
