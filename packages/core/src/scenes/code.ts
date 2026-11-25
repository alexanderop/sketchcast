import { codeToTokens, type BundledLanguage } from "shiki";
import type { Cue } from "../sound.ts";
import { margin, tall, theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { CodeScene } from "../types.ts";
import { esc, fit, sceneFile, t } from "./shared.ts";

export async function codeScene(
  scene: CodeScene,
  plan: ScenePlan,
  id: string,
  cue: Cue,
): Promise<string> {
  const { tokens } = await codeToTokens(scene.code, {
    lang: scene.lang as BundledLanguage,
    theme: theme.codeTheme,
  });
  const longest = Math.max(...scene.code.split("\n").map((l) => l.length));
  const size = fit(longest, 62, within(1420), 0.6);
  const beat = plan.beats[0]!;
  const focusAt = beat.at + beat.length * 0.4;
  const verdictAt = beat.at + beat.length * 0.68;
  // A key tick as the code slides in, a pop when the verdict lands.
  cue(0.12, "key");
  if (scene.verdict) {
    cue(verdictAt + 0.2, "pop");
  }
  const dimmed = tokens.map((_, i) => i + 1).filter((n) => scene.focus && !scene.focus.includes(n));

  const lines = tokens
    .map(
      (line, i) =>
        `        <span class="${id}-line" id="${id}-l${i + 1}" data-edit="code" data-line="${i + 1}">${line.map((token) => `<span style="color:${token.color}">${esc(token.content)}</span>`).join("") || " "}</span>`,
    )
    .join("\n");
  const icon = scene.verdict?.ok
    ? `<rect width="96" height="96" rx="18" fill="${theme.good}"/><path d="M24 50l16 16 32-36" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<rect width="96" height="96" rx="18" fill="${theme.bad}"/><path d="M28 28l40 40M68 28l-40 40" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/>`;
  const verdict = scene.verdict
    ? `
      <div id="${id}-verdict">
        <svg id="${id}-icon" width="96" height="96" viewBox="0 0 96 96">${icon}</svg>
        <span id="${id}-verdict-text" data-edit="verdict.text">${esc(scene.verdict.text)}</span>
      </div>`
    : "";

  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; gap: 110px; padding-left: ${margin(250)}px; }
    #${id}-code { font-family: ${theme.codeFont}; font-size: ${size}px; line-height: 1.55; }
    .${id}-line { display: block; white-space: pre; }
    #${id}-verdict { display: flex; align-items: center; gap: 30px; }
    #${id}-verdict-text { font-family: ${theme.loudFont}; font-weight: 900; font-size: ${tall() ? 60 : 84}px; color: #fff; -webkit-text-stroke: ${tall() ? 12 : 16}px #000; paint-order: stroke fill; }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
      <div id="${id}-code">
${lines}
      </div>${verdict}
    </div>`,
    [
      `    tl.fromTo(".${id}-line", { x: -40 }, { x: 0, duration: 0.45, ease: "power3.out", stagger: 0.07 }, 0);`,
      dimmed.length
        ? `    tl.fromTo("${dimmed.map((n) => `#${id}-l${n}`).join(", ")}", { opacity: 1 }, { opacity: 0.28, duration: 0.3, ease: "power2.out", immediateRender: false }, ${t(focusAt)});`
        : "",
      scene.verdict
        ? `    tl.fromTo("#${id}-icon", { scale: 0, rotation: -40 }, { scale: 1, rotation: 0, duration: 0.4, ease: "back.out(2.2)" }, ${t(verdictAt)});`
        : "",
      scene.verdict
        ? `    tl.fromTo("#${id}-verdict-text", { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.3, ease: "power3.out" }, ${t(verdictAt + 0.12)});`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
  );
}
