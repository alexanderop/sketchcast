import { theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { CameraScene } from "../types.ts";
import { esc, fit, sceneFile } from "./shared.ts";

/**
 * What lies under the camera of a camera scene. Once the sentence is filmed, the camera fills the
 * picture and covers it; until then it says the scene waits for its footage, with the sentence.
 */
export function cameraScene(scene: CameraScene, plan: ScenePlan, id: string): string {
  // Filmed, the camera covers the whole picture, so nothing is drawn under it.
  if (plan.beats.some((beat) => beat.camera))
    return sceneFile(
      id,
      plan.duration,
      "",
      `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1"></div>`,
      "",
    );
  const size = fit(scene.say.length, 54, within(1300), 0.5);
  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    #${id}-board { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }
    #${id}-frame { width: ${within(1300)}px; aspect-ratio: 16 / 9; max-height: 80vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; border: 4px dashed ${theme.quiet}; border-radius: 40px; }
    #${id}-kicker { font-family: ${theme.loudFont}; font-weight: 900; font-size: 54px; letter-spacing: 0.12em; color: ${theme.accent}; }
    #${id}-say { max-width: 80%; font-family: ${theme.handFont}; font-size: ${size}px; color: ${theme.ink}; text-align: center; }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
      <div id="${id}-board">
        <div id="${id}-frame">
          <div id="${id}-kicker">ON CAMERA</div>
          <div id="${id}-say">${esc(scene.say)}</div>
        </div>
      </div>
    </div>`,
    "",
  );
}
