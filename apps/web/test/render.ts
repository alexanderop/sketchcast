import ui from "@nuxt/ui/vue-plugin";
import { page, utils, type Locator, type LocatorSelectors } from "vite-plus/test/browser";
import { createApp, h, nextTick, shallowRef, type Component } from "vue";

type PropsOf<C> = C extends new (...args: any) => { $props: infer Props }
  ? Props
  : Record<string, unknown>;

export interface RenderOptions<C> {
  // Listeners go in as props too: `onSeek` receives the `seek` event.
  readonly props?: PropsOf<C>;
  // Element to render into, for tests that size or style it before the first render.
  readonly container?: HTMLElement;
}

// Queries are scoped to the container; use `page` for anything a component teleports out of it.
export interface Screen<C> extends LocatorSelectors, AsyncDisposable {
  readonly container: HTMLElement;
  readonly locator: Locator;
  readonly rerender: (props: Partial<PropsOf<C>>) => Promise<void>;
  // Unmounts early, to test cleanup. Dispose still removes the container.
  readonly unmount: () => void;
}

// Renders a component for one test. Acquire it with `await using` so it unmounts and its
// container goes away when the test ends, pass or fail.
export async function render<C extends Component>(
  component: C,
  { props, container = document.createElement("div") }: RenderOptions<C> = {},
): Promise<Screen<C>> {
  if (!container.isConnected) document.body.append(container);
  const current = shallowRef<Record<string, unknown>>(Object.assign({}, props));
  const app = createApp({ render: () => h(component, current.value) }).use(ui);

  let mounted = false;
  const unmount = () => {
    if (!mounted) return;
    mounted = false;
    app.unmount();
  };
  const screen: Screen<C> = {
    ...utils.getElementLocatorSelectors(container),
    container,
    locator: page.elementLocator(container),
    rerender: async (next) => {
      current.value = { ...current.value, ...next };
      await nextTick();
    },
    unmount,
    async [Symbol.asyncDispose]() {
      try {
        unmount();
      } finally {
        container.remove();
      }
    },
  };

  try {
    app.mount(container);
    mounted = true;
    await nextTick();
  } catch (error) {
    await screen[Symbol.asyncDispose]();
    throw error;
  }
  return screen;
}
