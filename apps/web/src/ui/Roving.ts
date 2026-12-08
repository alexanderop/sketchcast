// A list of buttons that is one stop of Tab: the pressed button, or the one last reached, takes
// the stop, and the list's keys move the focus between them without pressing any. The list sets
// no `tabindex` on its buttons itself: this keeps them.
import { Component, Mount } from "@effect/ui";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { KEYMAP } from "../keys.logic.ts";
import { rovedTo } from "./Roving.logic.ts";

const LISTS = { tools: KEYMAP.tools } as const;

export const Roving = Mount.make(
  "Roving",
  { args: { list: Schema.Literals(["tools"]) } },
  (node: HTMLElement, { list }) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const buttons = () =>
          [...node.querySelectorAll<HTMLButtonElement>("button")].filter(
            (button) => !button.disabled,
          );
        const settle = (stop?: HTMLElement) => {
          const all = buttons();
          const kept =
            stop ??
            all.find((button) => button === node.ownerDocument.activeElement) ??
            all.find((button) => button.getAttribute("aria-pressed") === "true") ??
            all[0];
          for (const button of all) button.tabIndex = button === kept ? 0 : -1;
        };
        const onKey = (event: KeyboardEvent) => {
          const all = buttons();
          const at = all.findIndex((button) => button === node.ownerDocument.activeElement);
          const to = rovedTo(
            LISTS[list],
            {
              key: event.key,
              shift: event.shiftKey,
              ctrl: event.ctrlKey,
              meta: event.metaKey,
              alt: event.altKey,
            },
            at,
            all.length,
          );
          const next = to === undefined ? undefined : all[to];
          if (next === undefined) return;
          // The editor's own keys and the picture's arrows hear no key the list took.
          event.preventDefault();
          settle(next);
          next.focus();
        };
        const onFocus = (event: FocusEvent) => {
          if (event.target instanceof HTMLButtonElement) settle(event.target);
        };
        // The buttons come and go with the scene, and a click presses another one.
        const observer = new MutationObserver(() => settle());
        observer.observe(node, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["aria-pressed", "disabled"],
        });
        node.addEventListener("keydown", onKey);
        node.addEventListener("focusin", onFocus);
        settle();
        return { observer, onKey, onFocus };
      }),
      ({ observer, onKey, onFocus }) =>
        Effect.sync(() => {
          observer.disconnect();
          node.removeEventListener("keydown", onKey);
          node.removeEventListener("focusin", onFocus);
        }),
    ).pipe(Effect.andThen(Effect.never), Effect.as(Component.noop)),
);
