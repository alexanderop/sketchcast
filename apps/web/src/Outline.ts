// The script as a list: parts, and the scenes inside them. Select a scene to edit it, or add, move,
// copy and delete scenes here. A right-click on a scene or a part offers the same and more.
import { Component, Mount } from "@effect/ui";
import { Html, HtmlCommand } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";

import { deletesFocusedScene, keysOf } from "./actions.logic.ts";
import { isKey, isKeyName, KEYMAP } from "./keys.logic.ts";
import { markOf } from "./App.logic.ts";
import type { SceneData } from "./domain/Draft.ts";
import type { PartView } from "./domain/Editor.ts";
import { partMenu, sceneMenu } from "./menus.logic.ts";
import {
  OutlineDef,
  OutlineEvents,
  OutlineMessage,
  type OutlineModel,
  type OutlineProps,
} from "./Outline.def.ts";
import { transcriptTokens, plainBeat, sentenceAt, sentenceEditOf } from "./Outline.logic.ts";
import { RightMenu, rightMenuOf } from "./RightMenu.ts";
import { SceneCard } from "./SceneCard.ts";
import { KIND_GROUPS, KINDS, labelOf, sentencesOf } from "./scenes.ts";
import { Empty } from "./ui/Empty.ts";
import { KindLook } from "./ui/KindLook.ts";
import { closeTip, Tip } from "./ui/Tip.ts";
import "./Outline.css";
import { Icon } from "./ui/Icon.ts";

// The name field of the part being renamed from the menu.
const PartName = Html.ref("PartName", "input");
// The sentence being typed in place.
const SentenceField = Html.ref("SentenceField", "textarea");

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

// Only a drag that started on a narration handle in this outline can move a sentence.
const WriteScript = Mount.makeStream("WriteScript", {}, (node: HTMLElement) =>
  Stream.callback<OutlineMessage>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let source: HTMLElement | undefined;
        let target: HTMLElement | undefined;
        let after = false;
        const row = (event: DragEvent) =>
          event.target instanceof Element
            ? (event.target.closest<HTMLElement>("[data-beat]") ?? undefined)
            : undefined;
        const clear = () => {
          target?.classList.remove("dropping", "dropping-after");
          target = undefined;
        };
        const end = () => {
          clear();
          source = undefined;
        };
        const start = (event: DragEvent) => {
          if (!(event.target instanceof Element) || !event.target.matches("[data-grip]")) return;
          source = row(event);
          event.dataTransfer?.setData("text/plain", source?.textContent ?? "");
        };
        const over = (event: DragEvent) => {
          clear();
          const next = row(event);
          if (!source || !next || source === next) return;
          event.preventDefault();
          target = next;
          const box = target.getBoundingClientRect();
          after = event.clientY > box.top + box.height / 2;
          target.classList.add(after ? "dropping-after" : "dropping");
        };
        const drop = (event: DragEvent) => {
          if (source && target) {
            event.preventDefault();
            Queue.offerUnsafe(
              queue,
              OutlineMessage.DroppedSentence({
                from: Number(source.dataset["index"]),
                at: Number(source.dataset["beat"]),
                to: Number(target.dataset["index"]),
                before: Number(target.dataset["beat"]) + (after ? 1 : 0),
              }),
            );
          }
          end();
        };
        const key = (event: KeyboardEvent) => {
          const field = event.target;
          if (
            event.key !== "Backspace" ||
            event.isComposing ||
            !(field instanceof HTMLTextAreaElement) ||
            !field.hasAttribute("data-merge") ||
            field.selectionStart !== 0 ||
            field.selectionEnd !== 0
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          Queue.offerUnsafe(queue, OutlineMessage.MergedSentence());
        };
        const controller = new AbortController();
        const options = { signal: controller.signal };
        node.addEventListener("keydown", key, { ...options, capture: true });
        node.addEventListener("dragstart", start, options);
        node.addEventListener("dragover", over, options);
        node.addEventListener("drop", drop, options);
        node.addEventListener("dragend", end, options);
        node.addEventListener("dragleave", clear, options);
        return controller;
      }),
      (controller) => Effect.sync(() => controller.abort()),
    ),
  ),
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

export const Outline = OutlineDef.make({
  init: (): OutlineModel => ({ tip: null, adding: null, naming: null, menu: null, editing: null }),
  update: {
    ClickedScene: ($, { scene }) => $.emit(OutlineEvents.RequestedSelect({ scene })),
    DroppedSentence: ($, { _tag: _, ...move }) => $.emit(OutlineEvents.RequestedMoveSentence(move)),
    MergedSentence: ($) =>
      $.model.editing
        ? $.evolve({ editing: null }).emit(OutlineEvents.RequestedMergeSentence($.model.editing))
        : $.model,
    ClickedWord: ($, { line, time }) => $.emit(OutlineEvents.RequestedWord({ line, time })),
    ClickedPlaySentence: ($, { line }) => $.emit(OutlineEvents.RequestedPlaySentence({ line })),
    ClickedSentence: ($, { scene, sentence }) => {
      const text = sentenceAt($.props.parts, scene, sentence);
      if (text === undefined) return $.model;
      const selected =
        $.props.selected === scene ? $ : $.emit(OutlineEvents.RequestedSelect({ scene }));
      return selected
        .evolve({ editing: { scene, sentence, text } })
        .run(HtmlCommand.focus(SentenceField, () => Component.noop));
    },
    UpdatedSentence: ($, { text }) =>
      $.evolve({ editing: (editing) => editing && { ...editing, text } }),
    PressedSaveSentence: ($) => {
      const saved = sentenceEditOf($.model.editing, $.props.parts);
      const closed = $.evolve({ editing: null });
      return saved ? closed.emit(OutlineEvents.RequestedEditSentence(saved)) : closed;
    },
    // A click elsewhere keeps the sentence too. After Enter or Escape it is closed already.
    BlurredSentence: ($) => {
      const saved = sentenceEditOf($.model.editing, $.props.parts);
      const closed = $.evolve({ editing: null });
      return saved ? closed.emit(OutlineEvents.RequestedEditSentence(saved)) : closed;
    },
    PressedCancelSentence: ($) => $.evolve({ editing: null }),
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
    const voices = new Map(props.voiceClips?.map((clip) => [clip.line, clip]));
    const sourcesOf = (scene: number) => props.state.lines.filter((line) => line.scene === scene);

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
          const writing =
            props.writing && !!scene.steps && !sources.some((line) => line.hasRecorded);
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
                  const line = sources[s];
                  const source = line?.source;
                  const clip = line && voices.get(line.index);
                  const tokens =
                    line?.words?.length &&
                    line.say === say &&
                    clip &&
                    (props.writing || props.activeLine === line.index)
                      ? transcriptTokens(say, line.words, clip.start, clip.rate)
                      : undefined;
                  const current = tokens?.findLastIndex(
                    (token) => token.at !== undefined && token.at === props.wordTime,
                  );
                  const step = scene.steps?.[s];
                  const movable = writing && step && plainBeat(step);

                  const editing =
                    model.editing?.scene === index && model.editing.sentence === s
                      ? model.editing
                      : null;
                  if (editing !== null)
                    return (
                      h.textarea
                        .key(`edit-${s}`)
                        .class("say")
                        .ref(SentenceField)
                        .attr("data-merge", movable && s > 0 ? "" : undefined)
                        .attr(
                          "title",
                          writing
                            ? "Enter adds a sentence. Click outside to save. Escape cancels."
                            : "Enter saves. Escape cancels.",
                        )
                        .attr("rows", "3")
                        .attr("aria-label", `Sentence ${s + 1} of scene ${index + 1}`)
                        .value(editing.text)
                        .on("input", ({ value }) => OutlineMessage.UpdatedSentence({ text: value }))
                        // In Script mode Enter can insert a beat. Other keys never reach the
                        // card, whose Backspace would delete the scene.
                        .on(
                          "keydown",
                          (pressed) =>
                            pressed.composing
                              ? undefined
                              : !writing && isKey(KEYMAP.sentence.save, pressed)
                                ? OutlineMessage.PressedSaveSentence()
                                : isKey(KEYMAP.sentence.cancel, pressed)
                                  ? OutlineMessage.PressedCancelSentence()
                                  : undefined,
                          { preventDefault: true },
                        )
                        .on("blur", OutlineMessage.BlurredSentence())
                        .on("click", () => undefined)
                        // The field keeps the browser's own menu, to copy and paste.
                        .on("contextmenu", () => undefined)
                    );
                  return h.div
                    .key(String(s))
                    .attr("data-index", String(index))
                    .attr("data-beat", writing ? String(s) : undefined)
                    .class(
                      "sentence",
                      line !== undefined && props.activeLine === line.index && "speaking",
                    )
                    .children(
                      movable &&
                        (scene.steps?.length ?? 0) > 1 &&
                        h.span
                          .attr("draggable", "true")
                          .attr("data-grip", "")
                          .class("grip")
                          .attr(
                            "title",
                            "Drag above or below another sentence in an unrecorded multi-step scene",
                          )
                          .children("⠿"),
                      line &&
                        h.button
                          .class("listen-line")
                          .attr("aria-label", `Play sentence ${s + 1} of scene ${index + 1}`)
                          .attr("title", "Play this sentence")
                          .on("click", OutlineMessage.ClickedPlaySentence({ line: line.index }))
                          .children(Icon(h, "play")),
                      h.p
                        .class("say")
                        .attr("title", "Click to edit this sentence")
                        .on("click", OutlineMessage.ClickedSentence({ scene: index, sentence: s }))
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
                          tokens && line
                            ? tokens.map((token, i) =>
                                token.at === undefined
                                  ? token.text
                                  : h.button
                                      .class("spoken-word", current === i && "current")
                                      .attr("title", "Jump to this word")
                                      .attr("tabindex", "-1")
                                      .on(
                                        "click",
                                        OutlineMessage.ClickedWord({
                                          line: line.index,
                                          time: token.at,
                                        }),
                                      )
                                      .children(token.text),
                              )
                            : say,
                          tokens &&
                            props.writing &&
                            h.button
                              .class("edit-line")
                              .attr("aria-label", `Edit sentence ${s + 1} of scene ${index + 1}`)
                              .on(
                                "click",
                                OutlineMessage.ClickedSentence({ scene: index, sentence: s }),
                              )
                              .children("✎"),
                        ),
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
                          .attr("aria-label", playing ? "Stop" : "Listen")
                          .children(playing ? "■" : Icon(h, "play")),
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
                          .attr("aria-label", "Record part")
                          .children("●"),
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
          .class(props.writing && "writing")
          .attr("aria-label", "Script")
          .onMount(KeepSelectedInView({ selected: props.selected ?? null }))
          .children(
            (props.writing ? h.div.onMount(WriteScript()) : h.div)
              .class("script-parts")
              .children(props.parts.map(partSection)),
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
