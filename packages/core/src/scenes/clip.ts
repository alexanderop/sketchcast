import type { Cue } from "../sound.ts";
import { tall, theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { ClipScene } from "../types.ts";
import { esc, sceneFile, t } from "./shared.ts";

// A recording sits in the frame with a dark margin. The frame takes the shape of the recording, so nothing is cropped.

/** A screen recording that plays while the sentence is spoken. `seconds` is how long the recording is. */
export function clipScene(
  scene: ClipScene,
  plan: ScenePlan,
  id: string,
  src: string,
  seconds: number,
  aspect: number,
  cue: Cue,
): string {
  // The room a recording may take: most of a wide picture, or the middle of a tall one.
  const ROOM = { width: within(1600), height: tall() ? 1300 : 900 };
  const width = Math.round(Math.min(ROOM.width, ROOM.height * aspect));
  const height = Math.round(width / aspect);
  const FRAME = {
    left: (theme.width - width) / 2,
    top: (theme.height - height) / 2,
    width,
    height,
  };
  const beat = plan.beats[0]!;
  const from = scene.from ?? 0;
  const left = Math.max(0.1, seconds - from);
  // A recording shorter than its sentence is slowed down, within reason, so it does not run out.
  // Filmed footage with its own sound always runs at its real speed.
  const rate = scene.sound
    ? 1
    : Math.min(1, Math.max(0.5, Math.round((left / plan.duration) * 100) / 100));
  const focus = scene.focus;
  const scale = focus ? Math.max(1, Math.min(4, 0.9 / Math.max(focus.w, focus.h))) : 1;
  const translate = (center: number, size: number) =>
    size * Math.max((1 - scale) / 2, Math.min((scale - 1) / 2, (0.5 - center) * scale));
  const labelAt = beat.at + beat.length * 0.5;
  if (scene.label) {
    cue(labelAt + 0.15, "pop");
  }
  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; }
    #${id}-frame { position: absolute; left: ${FRAME.left}px; top: ${FRAME.top}px; width: ${FRAME.width}px; height: ${FRAME.height}px; border-radius: 18px; overflow: hidden; box-shadow: 0 0 0 2px ${theme.box}; background: #000; }
    #${id}-video { display: block; width: ${FRAME.width}px; height: ${FRAME.height}px; object-fit: fill; }${
      scene.label
        ? `
    #${id}-label { position: absolute; left: 0; right: 0; top: ${Math.round(FRAME.top + FRAME.height - 110)}px; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: 84px; color: #fff; -webkit-text-stroke: 16px #000; paint-order: stroke fill; }`
        : ""
    }`,
    `    <div id="${id}-stage">
      <div id="${id}-frame">
        <video id="${id}-video" class="clip" src="${src}" ${scene.sound ? 'data-has-audio="true"' : "muted"} playsinline data-start="0" data-duration="${plan.duration}" data-media-start="${from}"${rate === 1 ? "" : ` data-playback-rate="${rate}"`} data-track-index="1"></video>
      </div>${
        scene.label
          ? `
      <div id="${id}-label" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="2" data-edit="label" data-layout-allow-overlap>${esc(scene.label)}</div>`
          : ""
      }
    </div>`,
    [
      `    tl.fromTo("#${id}-frame", { y: 30 }, { y: 0, duration: 0.5, ease: "power3.out" }, 0);`,
      focus
        ? `    tl.to("#${id}-video", { scale: ${t(scale)}, x: ${t(translate(focus.x + focus.w / 2, width))}, y: ${t(translate(focus.y + focus.h / 2, height))}, duration: ${t(Math.min(0.75, plan.duration * 0.3))}, ease: "power2.inOut" }, ${t(plan.duration * 0.2)});`
        : "",
      scene.label
        ? `    tl.fromTo("#${id}-label", { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(2.4)" }, ${t(labelAt)});`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
