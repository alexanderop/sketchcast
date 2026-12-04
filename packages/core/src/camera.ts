// You on camera over a scene. The camera films with the voice in the teleprompter, so each
// sentence has its picture next to its sound: `recorded/<hash>.mp4` beside `recorded/<hash>.mp3`.
// The picture starts CAMERA_PAD seconds before the sentence and runs on after it, so the bubble
// shows you in the pauses between sentences too.
import { existsSync } from "node:fs";
import {
  CAMERA_DEFAULT,
  type CameraLook,
  type Scene,
  type Video,
} from "@sketchcast/contracts/video";
import { theme } from "./theme.ts";
import type { ScenePlan } from "./timeline.ts";

/** Seconds of picture kept before and after each sentence, when the take has them. */
export const CAMERA_PAD = 0.5;

/** The camera picture of a recorded sentence, when the take filmed one. */
export const cameraFileOf = (recorded: string): string | undefined => {
  const file = recorded.replace(/\.mp3$/, ".mp4");
  return file !== recorded && existsSync(file) ? file : undefined;
};

/** How the camera looks on a scene, or nothing when it is off there. */
export function cameraLookOf(video: Video, scene: Scene): Required<CameraLook> | undefined {
  // A camera scene is nothing but you, whatever the video says about the camera elsewhere.
  if (scene.type === "camera") return { ...CAMERA_DEFAULT, size: "full" };
  if (video.camera === "off" || scene.camera === "off") return undefined;
  return { ...CAMERA_DEFAULT, ...video.camera, ...scene.camera };
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

const SIDE = { small: 0.3, large: 0.5 } as const;

/** Where the bubble sits, in pixels of the picture the theme has now. It always stays inside it. */
export function cameraBox(look: Required<CameraLook>): Box {
  const { width: W, height: H } = theme;
  if (look.size === "full") return { left: 0, top: 0, width: W, height: H, radius: 0 };
  const height = Math.round(Math.min(W, H) * SIDE[look.size]);
  const width = look.mask === "circle" ? height : Math.round((height * 4) / 3);
  const clamp = (value: number, size: number, room: number) =>
    Math.round(Math.min(room - size - 24, Math.max(24, value * room - size / 2)));
  return {
    left: clamp(look.x, width, W),
    top: clamp(look.y, height, H),
    width,
    height,
    radius: look.mask === "circle" ? height / 2 : 28,
  };
}

/** The lower half of a tall picture, where a Short puts the camera. */
export const splitBox = (): Box => {
  const top = Math.round(theme.height / 2);
  return { left: 0, top, width: theme.width, height: theme.height - top, radius: 0 };
};

/** One stretch of camera picture: seconds from the start of its scene. */
export interface CameraSpan {
  file: string;
  start: number;
  duration: number;
  /** Seconds into the file. */
  from: number;
}

/**
 * Which camera picture plays when in a scene. Each sentence's picture covers the pause before it
 * (up to CAMERA_PAD) and the one after it, until the next one takes over, so the bubble never
 * blinks between sentences. A sentence without a picture leaves its stretch empty.
 */
export function cameraSpans(plan: ScenePlan): CameraSpan[] {
  const beats = plan.beats;
  const round = (value: number) => Math.round(value * 100) / 100;
  const starts = beats.map((beat, n) =>
    n === 0 ? 0 : Math.max(beats[n - 1]!.at + beats[n - 1]!.length, beat.at - CAMERA_PAD),
  );
  return beats.flatMap((beat, n) => {
    if (!beat.camera) return [];
    const start = starts[n]!;
    const end = n + 1 < beats.length ? starts[n + 1]! : plan.duration;
    if (end - start < 0.05) return [];
    return [
      {
        file: beat.camera,
        start: round(start),
        duration: round(end - start),
        from: round(Math.max(0, CAMERA_PAD - (beat.at - start))),
      },
    ];
  });
}

/**
 * The box and the stretches of a scene's camera, or nothing when it shows none. In a Short the
 * camera takes the lower half and the scene the upper one (`split`), unless its size is "full":
 * then you fill the whole tall picture, with the captions over you.
 */
export function cameraOf(
  video: Video,
  scene: Scene,
  plan: ScenePlan,
  short: boolean,
): { box: Box; spans: CameraSpan[]; mask: string; split: boolean } | undefined {
  const look = cameraLookOf(video, scene);
  const spans = cameraSpans(plan);
  if (!look || !spans.length) return undefined;
  const split = short && look.size !== "full";
  return { box: split ? splitBox() : cameraBox(look), spans, mask: look.mask, split };
}

/** The CSS of a camera picture placed in `box`. */
export const boxStyle = (box: Box) =>
  `position: absolute; left: ${box.left}px; top: ${box.top}px; width: ${box.width}px; height: ${box.height}px; border-radius: ${box.radius}px; object-fit: cover; background: #000;${box.radius ? ` box-shadow: 0 0 0 4px ${theme.accent}, 0 20px 60px rgba(0,0,0,0.5);` : ""}`;
