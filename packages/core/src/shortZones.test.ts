import { expect, it } from "vite-plus/test";
import { SAFE_BOXES, shortOverlayCss, shortZones, splitOverlayCss } from "./shortZones.ts";

const look = { loudFont: "Nunito", accent: "#ff6bed" };

it("keeps action-safe 5% and title-safe 10% in from every edge", () => {
  expect(SAFE_BOXES.action).toEqual({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  expect(SAFE_BOXES.title.x).toBeCloseTo(0.1);
  expect(SAFE_BOXES.title.w).toBeCloseTo(0.8);
});

it("puts the guides' title and caption where the Short's CSS puts them", () => {
  const css = shortOverlayCss(1920, look);
  const { title, caption } = shortZones(false);
  expect(css).toContain("top: 170px");
  expect(title.y * 1920).toBeCloseTo(170);
  expect(title.x * 1080).toBeCloseTo(80);
  expect(css).toContain(`top: ${Math.round(caption.y * 1920)}px`);
  expect(caption.x * 1080).toBeCloseTo(90);
});

it("moves both to the edges when the camera is in the Short", () => {
  const css = splitOverlayCss(1920);
  const { title, caption } = shortZones(true);
  expect(css).toContain(`top: ${title.y * 1920}px`);
  expect(css).toContain(`top: ${Math.round(caption.y * 1920)}px`);
  expect(caption.y + caption.h).toBeLessThanOrEqual(1);
  expect(title.y).toBeLessThan(shortZones(false).title.y);
});
