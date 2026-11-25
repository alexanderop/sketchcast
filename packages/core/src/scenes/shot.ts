import type { Cue } from "../sound.ts";
import { tall, theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { ShotScene } from "../types.ts";
import { esc, sceneFile, t } from "./shared.ts";

// A screenshot is never full-bleed. It sits in the frame with a dark margin.

/** A real page as a still. `focus` lifts one region out and enlarges it while the rest dims. */
export function shotScene(
  scene: ShotScene,
  plan: ScenePlan,
  id: string,
  src: string,
  cue: Cue,
): string {
  // 16:9 in the middle of the picture, whatever shape the picture has.
  const frameWidth = within(1600);
  const FRAME = {
    left: (theme.width - frameWidth) / 2,
    top: (theme.height - (frameWidth * 9) / 16) / 2,
    width: frameWidth,
    height: (frameWidth * 9) / 16,
  };
  const beat = plan.beats[0]!;
  const focusAt = beat.at + beat.length * 0.3;
  const labelAt = beat.at + beat.length * (scene.focus ? 0.6 : 0.4);
  // A whoosh as the region lifts out, a pop when the label lands.
  if (scene.focus) {
    cue(focusAt + 0.18, "whoosh");
  }
  if (scene.label) {
    cue(labelAt + 0.15, "pop");
  }
  const focus = scene.focus && {
    left: FRAME.left + scene.focus.x * FRAME.width,
    top: FRAME.top + scene.focus.y * FRAME.height,
    width: scene.focus.w * FRAME.width,
    height: scene.focus.h * FRAME.height,
  };
  // Enlarge the region until it is wide or tall enough to read, and move it to the middle.
  const grow = focus
    ? Math.min(2.6, within(1500) / focus.width, (scene.label ? 620 : 780) / focus.height)
    : 1;
  const moveX = focus ? theme.width / 2 - (focus.left + focus.width / 2) : 0;
  const moveY = focus
    ? (scene.label ? theme.height / 2 - 70 : theme.height / 2) - (focus.top + focus.height / 2)
    : 0;

  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; }
    #${id}-frame { position: absolute; left: ${FRAME.left}px; top: ${FRAME.top}px; width: ${FRAME.width}px; height: ${FRAME.height}px; border-radius: 18px; overflow: hidden; box-shadow: 0 0 0 2px ${theme.box}; }
    #${id}-frame img { display: block; width: ${FRAME.width}px; height: ${FRAME.height}px; object-fit: cover; object-position: top; }${
      focus
        ? `
    #${id}-focus { position: absolute; left: ${focus.left}px; top: ${focus.top}px; width: ${focus.width}px; height: ${focus.height}px; border-radius: 10px; background: url("${src}") ${(-scene.focus!.x * FRAME.width).toFixed(1)}px ${(-scene.focus!.y * FRAME.height).toFixed(1)}px / ${FRAME.width}px ${FRAME.height}px no-repeat; box-shadow: 0 0 0 4px ${theme.accent}, 0 30px 80px rgba(0, 0, 0, 0.7); }
`
        : ""
    }${
      scene.label
        ? `
    #${id}-label { position: absolute; left: 0; right: 0; top: ${Math.round(theme.height / 2 + (focus ? 300 : -80))}px; text-align: center; font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 64 : focus ? 84 : 120}px; color: #fff; -webkit-text-stroke: ${focus ? 16 : 22}px #000; paint-order: stroke fill; }`
        : ""
    }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
      <div id="${id}-frame" data-edit="focus"><img id="${id}-image" src="${src}" alt="" /></div>${
        focus
          ? `
      <div id="${id}-focus" data-edit="focus" data-layout-allow-overlap></div>`
          : ""
      }${
        scene.label
          ? `
      <div id="${id}-label" data-edit="label" data-layout-allow-overlap>${esc(scene.label)}</div>`
          : ""
      }
    </div>`,
    [
      `    tl.fromTo("#${id}-frame", { y: 30 }, { y: 0, duration: 0.5, ease: "power3.out" }, 0);`,
      focus
        ? `    tl.fromTo("#${id}-focus", { opacity: 0, x: 0, y: 0, scale: 1 }, { opacity: 1, x: ${moveX.toFixed(1)}, y: ${moveY.toFixed(1)}, scale: ${grow.toFixed(3)}, duration: 0.55, ease: "power3.out" }, ${t(focusAt)});`
        : "",
      focus || scene.label
        ? `    tl.fromTo("#${id}-image", { opacity: 1 }, { opacity: 0.22, duration: 0.4, ease: "power2.out", immediateRender: false }, ${t(focus ? focusAt : labelAt)});`
        : "",
      scene.label
        ? `    tl.fromTo("#${id}-label", { opacity: 0, scale: 0.7 }, { opacity: 1, scale: 1, duration: 0.35, ease: "back.out(2.4)" }, ${t(labelAt)});`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
