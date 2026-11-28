import { layoutSketch, type SketchLayout } from "../sketch/diagramLayout.ts";
import { layoutDiagram } from "../sketch/diagrams.ts";
import { hachure } from "../sketch/sketch.ts";
import type { Cue } from "../sound.ts";
import { theme, within } from "../theme.ts";
import type { ScenePlan } from "../timeline.ts";
import type { DiagramScene, SketchScene } from "../types.ts";
import { esc, sceneFile, t } from "./shared.ts";

export function sketchScene(scene: SketchScene, plan: ScenePlan, id: string, cue: Cue): string {
  return drawLayout(layoutSketch(scene), scene, plan, id, cue, true);
}

/** A diagram of another kind, drawn by the same pen and shown by the same steps. */
export function diagramScene(scene: DiagramScene, plan: ScenePlan, id: string, cue: Cue): string {
  return drawLayout(layoutDiagram(scene), scene, plan, id, cue, false);
}

/**
 * Draws a layout step by step. `editable` marks each text with the field of the script it comes
 * from, so a click on the picture finds it; only a sketch has such fields.
 */
function drawLayout(
  layout: SketchLayout,
  scene: { readonly steps: ReadonlyArray<{ readonly show: ReadonlyArray<string> }> },
  plan: ScenePlan,
  id: string,
  cue: Cue,
  editable: boolean,
): string {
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
      `<path class="${id}-fill ${id}-p${step}"${box.tint ? ` style="stroke:${box.tint};stroke-opacity:0.3"` : ""} d="${hachure(box.x + 3, box.y + 3, box.width - 6, box.height - 6, 11 + i, 9)}" pathLength="1"/>`,
    );
    const colour = box.accent ? theme.accent : box.tint;
    shapes.push(
      `<path class="${id}-line ${id}-p${step}"${colour ? ` style="stroke:${colour}"` : ""} d="${box.path}" pathLength="1"/>`,
    );
  });
  for (const path of layout.paths) {
    shapes.push(
      `<path class="${id}-line ${id}-p${stepOf(path.owner)}"${path.tint ? ` style="stroke:${path.tint}"` : ""} d="${path.d}" pathLength="1"/>`,
    );
  }
  // A diagram's title stays above the picture while the camera moves under it.
  const heading = editable
    ? undefined
    : layout.texts.find((text) => text.kind === "title" && text.owner === "");
  for (const text of layout.texts) {
    if (text === heading) continue;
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
      `<text${editable ? ` data-edit="${field}"` : ""} class="${id}-text ${id}-t${stepOf(text.owner)}" x="${text.x}" y="${text.y}" font-size="${text.size}" text-anchor="${text.anchor}" fill="${text.accent ? theme.accent : text.tint && text.kind === "label" ? text.tint : theme.ink}"${text.kind === "label" || text.kind === "title" ? "" : ' fill-opacity="0.8"'}>${spans}</text>`,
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
        // The paths have a length of 1, so GSAP's rounding to whole pixels would pop a line in
        // halfway instead of drawing it: `autoRound: false` keeps the fractions.
        hasPaths
          ? `    tl.fromTo("path.${id}-p${step}", { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.out", stagger: 0.08, autoRound: false }, ${t(at)});`
          : "",
        texts,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  // The camera: close on what the first step shows, then back with every step until the whole
  // diagram is in the frame. A sketch stays still, because its texts are edited on the picture.
  const views = editable ? [] : viewsOf(layout, scene.steps, scale, heading ? 780 : 880);
  const camera = views
    .map((view, step) => {
      const to = `{ x: ${view.x}, y: ${view.y}, scale: ${view.zoom}, force3D: false`;
      if (step === 0) return `    tl.set("#${id}-cam", ${to} }, 0);`;
      const before = views[step - 1]!;
      if (before.x === view.x && before.y === view.y && before.zoom === view.zoom) return "";
      return `    tl.to("#${id}-cam", ${to}, duration: 0.9, ease: "power2.inOut" }, ${t(Math.max(0, plan.beats[step]!.at - 0.35))});`;
    })
    .filter(Boolean)
    .join("\n");

  return sceneFile(
    id,
    plan.duration,
    `    #${id}-stage { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    #${id}-svg { overflow: visible; }
    .${id}-line { fill: none; stroke: ${theme.ink}; stroke-width: 2.8; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; }
    .${id}-fill { fill: none; stroke: ${theme.box}; stroke-width: 3.2; stroke-linecap: round; stroke-dasharray: 1; }
    .${id}-text { font-family: ${theme.handFont}; }
    #${id}-cam { transform-origin: 50% 50%; }
    #${id}-heading { position: absolute; top: 0; left: 0; right: 0; padding: 50px 0 44px; text-align: center; font-family: ${theme.handFont}; font-size: 46px; color: ${theme.ink}; background: linear-gradient(${theme.ground} 72%, transparent); }`,
    `    <div id="${id}-stage" class="clip" data-start="0" data-duration="${plan.duration}" data-track-index="1">
      <div id="${id}-cam">
      <svg id="${id}-svg" width="${Math.round(layout.width * scale)}" height="${Math.round(layout.height * scale)}" viewBox="0 0 ${layout.width} ${layout.height}">
        ${shapes.join("\n        ")}
      </svg>
      </div>${heading ? `\n      <div id="${id}-heading">${esc(heading.lines.join(" "))}</div>` : ""}
    </div>`,
    [camera, timeline].filter(Boolean).join("\n"),
  );
}

interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Where the camera stands for each step: an offset in pixels and a zoom. */
function viewsOf(
  layout: SketchLayout,
  steps: ReadonlyArray<{ readonly show: ReadonlyArray<string> }>,
  scale: number,
  room: number,
): { x: number; y: number; zoom: number }[] {
  const areas = new Map<string, Area>();
  const grow = (owner: string, x0: number, y0: number, x1: number, y1: number) => {
    const area = areas.get(owner);
    areas.set(owner, {
      x0: Math.min(area?.x0 ?? x0, x0),
      y0: Math.min(area?.y0 ?? y0, y0),
      x1: Math.max(area?.x1 ?? x1, x1),
      y1: Math.max(area?.y1 ?? y1, y1),
    });
  };
  for (const box of layout.boxes)
    grow(box.owner, box.x, box.y, box.x + box.width, box.y + box.height);
  for (const path of layout.paths) {
    if (path.aside) continue;
    // A drawn path is only moves and curves, so its numbers are x and y in turn.
    const numbers = (path.d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
    for (let i = 0; i + 1 < numbers.length; i += 2)
      grow(path.owner, numbers[i]!, numbers[i + 1]!, numbers[i]!, numbers[i + 1]!);
  }
  for (const text of layout.texts) {
    if (text.aside || text.kind === "title") continue;
    const wide = Math.max(...text.lines.map((part) => part.length)) * text.size * 0.56;
    const left = text.anchor === "middle" ? text.x - wide / 2 : text.x;
    grow(
      text.owner,
      left,
      text.y - text.size,
      left + wide,
      text.y + (text.lines.length - 1) * text.size * 1.3 + 6,
    );
  }
  const shown = new Set([""]);
  return steps.map((step, n) => {
    for (const id of step.show) shown.add(id);
    const seen = [...shown].flatMap((id) => areas.get(id) ?? []);
    // The last step shows everything, so it is the whole picture as it was laid out.
    if (!seen.length || n === steps.length - 1) return { x: 0, y: 0, zoom: 1 };
    const [x0, y0, x1, y1] = [
      Math.min(...seen.map((a) => a.x0)) - 50,
      Math.min(...seen.map((a) => a.y0)) - 50,
      Math.max(...seen.map((a) => a.x1)) + 50,
      Math.max(...seen.map((a) => a.y1)) + 50,
    ];
    const zoom = Math.max(
      1,
      Math.min(1.9, within(1560) / ((x1 - x0) * scale), room / ((y1 - y0) * scale)),
    );
    const round = (value: number) => Math.round(value * 100) / 100;
    return {
      x: round(-((x0 + x1) / 2 - layout.width / 2) * scale * zoom),
      y: round(-((y0 + y1) / 2 - layout.height / 2) * scale * zoom),
      zoom: round(zoom),
    };
  });
}
