import { layoutSketch } from "../sketch/diagramLayout.ts";
import { hachure } from "../sketch/sketch.ts";
import type { Cue } from "../sound.ts";
import { theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { SketchScene } from "../types.ts";
import { esc, sceneFile, t } from "./shared.ts";

export function sketchScene(scene: SketchScene, plan: ScenePlan, id: string, cue: Cue): string {
  const layout = layoutSketch(scene);
  // Titles and row labels belong to no step, so they are there from the start.
  const stepOf = (owner: string) =>
    Math.max(
      0,
      scene.steps.findIndex((step) => step.show.includes(owner)),
    );
  const scale = Math.min(within(1560) / layout.width, 880 / layout.height);

  const shapes: string[] = [];
  layout.boxes.forEach((box, i) => {
    const step = stepOf(box.owner);
    shapes.push(
      `<path class="${id}-fill ${id}-p${step}" d="${hachure(box.x + 3, box.y + 3, box.width - 6, box.height - 6, 11 + i, 9)}" pathLength="1"/>`,
    );
    shapes.push(
      `<path class="${id}-line ${id}-p${step}"${box.accent ? ` style="stroke:${theme.accent}"` : ""} d="${box.path}" pathLength="1"/>`,
    );
  });
  for (const path of layout.paths) {
    shapes.push(
      `<path class="${id}-line ${id}-p${stepOf(path.owner)}" d="${path.d}" pathLength="1"/>`,
    );
  }
  for (const text of layout.texts) {
    const spans = text.lines
      .map((part, j) => `<tspan x="${text.x}" dy="${j ? text.size * 1.3 : 0}">${esc(part)}</tspan>`)
      .join("");
    const field =
      text.kind === "label"
        ? `node:${text.owner}:text`
        : text.kind === "sub"
          ? `node:${text.owner}:sub`
          : text.kind === "line"
            ? `line:${text.owner}:label`
            : text.kind;
    shapes.push(
      `<text data-edit="${field}" class="${id}-text ${id}-t${stepOf(text.owner)}" x="${text.x}" y="${text.y}" font-size="${text.size}" text-anchor="${text.anchor}" fill="${text.accent ? theme.accent : theme.ink}"${text.kind === "label" || text.kind === "title" ? "" : ' fill-opacity="0.8"'}>${spans}</text>`,
    );
  }

  const timeline = scene.steps
    .map((_, step) => {
      const at = step === 0 ? 0 : plan.beats[step]!.at - 0.1;
      // A soft tick when the pen starts a new step.
      if (step > 0) {
        cue(at + 0.05, "tick");
      }
      const hasPaths = shapes.some((shape) => shape.includes(`${id}-p${step}"`));
      // The first step is on screen from frame 0, so a scene never opens on an empty background.
      const texts =
        step === 0
          ? `    tl.fromTo("text.${id}-t0", { y: 14 }, { y: 0, duration: 0.4, ease: "power2.out", stagger: 0.05 }, 0);`
          : `    tl.fromTo("text.${id}-t${step}", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out", stagger: 0.06 }, ${t(at + 0.3)});`;
      return [
        hasPaths
          ? `    tl.fromTo("path.${id}-p${step}", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.out", stagger: 0.08 }, ${t(at)});`
          : "",
        texts,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    #${id}-svg { overflow: visible; }
    .${id}-line { fill: none; stroke: ${theme.ink}; stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; }
    .${id}-fill { fill: none; stroke: ${theme.box}; stroke-width: 3.2; stroke-linecap: round; stroke-dasharray: 1; }
    .${id}-text { font-family: ${theme.handFont}; }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
      <svg id="${id}-svg" width="${Math.round(layout.width * scale)}" height="${Math.round(layout.height * scale)}" viewBox="0 0 ${layout.width} ${layout.height}">
        ${shapes.join("\n        ")}
      </svg>
    </div>`,
    timeline,
  );
}
