import { expect, it } from "vite-plus/test";
import { focusOf, measureScript } from "./capture.ts";

it("a box on the page becomes the shares of the image, with room around it", () => {
  expect(focusOf({ x: 480, y: 417.5, width: 688, height: 65.8 })).toEqual({
    x: 0.293,
    y: 0.451,
    w: 0.444,
    h: 0.099,
  });
});

it("a box that runs past the edge is cut at the edge, so the focus stays inside the image", () => {
  const focus = focusOf({ x: -40, y: 800, width: 1700, height: 300 });
  expect(focus.x).toBe(0);
  expect(focus.x + focus.w <= 1 && focus.y + focus.h <= 1).toBeTruthy();
});

it("an element out of view is an error, not a focus outside the image", () => {
  expect(() => focusOf({ x: 0, y: 2000, width: 100, height: 20 })).toThrow("not inside");
});

it("the words to find are quoted into the page script, not pasted into it", () => {
  expect(measureScript({ text: 'say "hi"' })).toContain(JSON.stringify('say "hi"'));
  expect(measureScript({ selector: "h2#a" })).toContain('document.querySelector("h2#a")');
});
