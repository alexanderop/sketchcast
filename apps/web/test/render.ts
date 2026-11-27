// Mounts an Effect UI component for one browser test.
// Acquire it with `await using screen = await render(...)`: the tree unmounts and its container
// goes away when the test ends, pass or fail.
import type { Component, Renderer, View } from "@effect/ui";
import { BrowserHost, type Html } from "@effect/ui/html";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Scope from "effect/Scope";
import { page, utils, type Locator, type LocatorSelectors } from "vite-plus/test/browser";

export interface RenderOptions<Props, R> {
  readonly props: Props;
  // What the component needs and does not provide itself: fakes of its Commands and queries
  // (`SaveNote.toLayer(...)`), or of the services they capture (`EditorClient.layerTest(...)`).
  readonly layer?: Layer.Layer<R> | undefined;
  // Element to render into, for tests that size or style it before the first render.
  readonly container?: HTMLElement | undefined;
}

// Queries are scoped to the container. A popover or a kit dialog stays inside it in the DOM.
export interface Screen<Props, Model, Events> extends LocatorSelectors, AsyncDisposable {
  readonly container: HTMLElement;
  readonly locator: Locator;
  // The root's Model now, for a check a locator cannot make.
  readonly model: () => Model | undefined;
  // Every event the root emitted, in order.
  readonly emitted: ReadonlyArray<Events>;
  // New props, as a parent gives them. Nothing is dispatched; the next render reads them.
  readonly rerender: (props: Props) => Promise<void>;
  // Unmounts early, to test cleanup. Dispose still removes the container.
  readonly unmount: () => Promise<void>;
}

// The host renders on a microtask after a change.
const flushed = () => new Promise<void>((resolve) => queueMicrotask(resolve));

export async function render<
  Name extends string,
  Props,
  Model,
  Msg,
  Events,
  R,
  V extends View.Elements,
>(
  component: Component.Members<Name, Props, Model, Msg, Events, R, V, any> &
    BrowserHost.HtmlRoot<V>,
  options: RenderOptions<Props, Exclude<R, Html.Host>>,
): Promise<Screen<Props, Model, Events>> {
  const container = options.container ?? document.createElement("div");
  if (!container.isConnected) document.body.append(container);
  const emitted: Array<Events> = [];
  const scope = Effect.runSync(Scope.make());
  let mounted = false;
  const unmount = async () => {
    if (!mounted) return;
    mounted = false;
    await Effect.runPromise(Scope.close(scope, Exit.void));
  };
  const remove = async () => {
    try {
      await unmount();
    } finally {
      container.remove();
    }
  };

  try {
    const root = await Effect.runPromise(
      BrowserHost.mountEffect(component, options.props, container, {
        onEmit: (event) => void emitted.push(event),
      }).pipe(
        Effect.provide((options.layer ?? Layer.empty) as Layer.Layer<Exclude<R, Html.Host>>),
        Scope.provide(scope),
      ) as Effect.Effect<Renderer.Root<Model, Msg, Props>>,
    );
    mounted = true;
    await flushed();
    return {
      ...utils.getElementLocatorSelectors(container),
      container,
      locator: page.elementLocator(container),
      model: root.model,
      emitted,
      rerender: async (props) => {
        root.setProps(props);
        await flushed();
      },
      unmount,
      [Symbol.asyncDispose]: remove,
    };
  } catch (error) {
    await remove();
    throw error;
  }
}
