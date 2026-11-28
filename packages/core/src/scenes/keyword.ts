import { line } from "../sketch/sketch.ts";
import { theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { KeywordScene } from "../types.ts";
import { esc, fit, sceneFile, t } from "./shared.ts";

export function keywordScene(scene: KeywordScene, plan: ScenePlan, id: string): string {
  const size = fit(scene.text.length, 190, within(1500), 0.6);
  const width = Math.round(scene.text.length * size * 0.6);
  const underlineAt = plan.beats[0]!.at + plan.beats[0]!.length * 0.3;
  // The underline has a length of 1, so its offset must not be rounded to whole pixels, or it pops in halfway.
  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 26px; }
    #${id}-kicker { font-family: ${theme.loudFont}; font-weight: 900; font-size: 54px; letter-spacing: 0.12em; color: ${theme.accent}; }
    #${id}-word { font-family: ${theme.codeFont}; font-size: ${size}px; font-weight: 700; }
    #${id}-line { overflow: visible; }
    #${id}-line path { fill: none; stroke: ${theme.accent}; stroke-width: 9; stroke-linecap: round; stroke-dasharray: 1; }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
${scene.kicker ? `      <div id="${id}-kicker" data-edit="kicker">${esc(scene.kicker.toUpperCase())}</div>\n` : ""}      <div id="${id}-word" data-edit="text">${esc(scene.text)}</div>
      <svg id="${id}-line" width="${width}" height="24" viewBox="0 0 ${width} 24"><path d="${line([4, 12], [width - 4, 12], 7, 3)}" pathLength="1"/></svg>
    </div>`,
    `    tl.fromTo("#${id}-word", { scale: 0.9 }, { scale: 1, duration: 0.45, ease: "back.out(2)" }, 0);
    tl.fromTo("#${id}-line path", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.5, ease: "power2.out", autoRound: false }, ${t(underlineAt)});`,
  );
}
