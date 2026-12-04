import { expect, it } from "vite-plus/test";
import { cameraBox, cameraLookOf, cameraOf, cameraSpans, splitBox } from "./camera.ts";
import { checkVideo } from "./rules.ts";
import { withFormat } from "./theme.ts";
import type { Scene, Video } from "./types.ts";

const scene: Scene = { type: "keyword", text: "ref()", say: "One." };
const video: Video = { title: "T", parts: [{ name: "P", scenes: [scene] }] };

it("shows the camera as the video says, unless a scene turns it off", () => {
  expect(cameraLookOf(video, scene)).toMatchObject({ size: "small", mask: "circle" });
  expect(cameraLookOf({ ...video, camera: { size: "large" } }, scene)?.size).toBe("large");
  expect(cameraLookOf(video, { ...scene, camera: "off" })).toBeUndefined();
  expect(cameraLookOf({ ...video, camera: "off" }, { ...scene, camera: { size: "full" } })).toBe(
    undefined,
  );
});

it("keeps the bubble inside the picture, and fills it at full size", () => {
  const box = cameraBox({ size: "small", x: 1, y: 1, mask: "circle" });
  expect(box.left + box.width).toBeLessThanOrEqual(1920);
  expect(box.top + box.height).toBeLessThanOrEqual(1080);
  expect(box.width).toBe(box.height);
  expect(cameraBox({ size: "full", x: 0.2, y: 0.2, mask: "round" })).toMatchObject({
    left: 0,
    top: 0,
    width: 1920,
    height: 1080,
  });
});

it("puts the camera in the lower half of a Short", async () => {
  const box = await withFormat("tall", async () => splitBox());
  expect(box).toMatchObject({ left: 0, top: 960, width: 1080, height: 960 });
});

it("fills the whole Short when its size is full, and splits it otherwise", async () => {
  const scene = { type: "keyword" as const, text: "x", say: "Hi." };
  const plan = {
    start: 0,
    duration: 3,
    beats: [{ file: "a.mp3", camera: "a.mp4", length: 2, at: 0.3 }],
  };
  const video = (size: "small" | "full") => ({
    title: "T",
    camera: { size },
    parts: [{ name: "P", scenes: [scene] }],
  });
  const full = await withFormat("tall", async () => cameraOf(video("full"), scene, plan, true));
  expect(full).toMatchObject({ split: false, box: { left: 0, top: 0, width: 1080, height: 1920 } });
  const small = await withFormat("tall", async () => cameraOf(video("small"), scene, plan, true));
  expect(small).toMatchObject({ split: true, box: { top: 960, height: 960 } });
});

it("covers the pauses between sentences, so the bubble never blinks", () => {
  const spans = cameraSpans({
    start: 10,
    duration: 6,
    beats: [
      { file: "a.mp3", camera: "a.mp4", length: 2, at: 0.3 },
      { file: "b.mp3", camera: "b.mp4", length: 2, at: 2.65 },
    ],
  });
  expect(spans).toEqual([
    { file: "a.mp4", start: 0, duration: 2.3, from: 0.2 },
    { file: "b.mp4", start: 2.3, duration: 3.7, from: 0.15 },
  ]);
});

it("leaves the stretch of a sentence without a picture empty", () => {
  const spans = cameraSpans({
    start: 0,
    duration: 3,
    beats: [{ file: "a.mp3", length: 2, at: 0.3 }],
  });
  expect(spans).toEqual([]);
});

it("refuses a camera placed outside the picture", () => {
  expect(checkVideo({ ...video, camera: { x: 1.4 } }).join()).toMatch(/camera's "x" is 1.4/);
});
