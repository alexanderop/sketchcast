// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { nextTick } from "vue";
import { afterEach, expect, it, vi } from "vite-plus/test";
import VueCounter from "./VueCounter.vue";

afterEach(() => vi.useRealTimers());

it("resets one second after the click", async () => {
  vi.useFakeTimers();
  const wrapper = mount(VueCounter);
  try {
    const count = wrapper.get('output[aria-label="Count"]');
    await wrapper.get(".increment").trigger("click");
    await wrapper.get(".reset").trigger("click");
    vi.advanceTimersByTime(999);
    await nextTick();
    expect(count.text()).toBe("1");
    vi.advanceTimersByTime(1);
    await nextTick();
    expect(count.text()).toBe("0");
  } finally {
    wrapper.unmount();
  }
});
