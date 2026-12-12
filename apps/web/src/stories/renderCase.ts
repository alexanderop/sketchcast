import { BrowserCase } from "@effect/ui/html/testing";
import type { Case } from "@effect/ui/testing";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

// Storybook runs preview effects after play. Start when the element is connected so
// interactions can find the committed view. Replacing the story also ends its scope.
const tag = "sketchcast-case";
class CaseHost extends HTMLElement {
  start?: () => () => void;
  stop?: (() => void) | undefined;
  connectedCallback() {
    this.stop = this.start?.();
  }
  disconnectedCallback() {
    this.stop?.();
    this.stop = undefined;
  }
}
if (!customElements.get(tag)) customElements.define(tag, CaseHost);
declare global {
  interface HTMLElementTagNameMap {
    "sketchcast-case": CaseHost;
  }
}

// A fresh container per render also isolates multiple stories on a Docs page.
export function renderCase<C extends Case.AnyComponent>(
  example: Parameters<typeof BrowserCase.mount<C, never>>[0],
  frame: "canvas" | "panel" | "timeline" = "canvas",
) {
  const container = document.createElement(tag);
  container.className = "sc-example";
  container.dataset.frame = frame;
  container.start = () => {
    const fiber = Effect.runFork(
      Effect.scoped(
        BrowserCase.mount(example, container).pipe(
          Effect.tap(() =>
            Effect.sync(() => {
              container.dataset.ready = example.name;
            }),
          ),
          Effect.andThen(Effect.never),
        ),
      ),
    );
    return () => {
      Effect.runFork(Fiber.interrupt(fiber));
    };
  };
  return container;
}
