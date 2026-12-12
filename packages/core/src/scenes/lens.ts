import { cueWords } from "../cues.ts";
import type { CanvasScene } from "../types.ts";
import type { ScenePlan } from "../timeline.ts";
import { clockOf, movesOf } from "./moves.ts";
import { t } from "./shared.ts";

export function lensProblems(scene: CanvasScene) {
  return scene.steps.flatMap(({ lens, say }, i) => {
    if (!lens) return [];
    const at = "Camera in step " + (i + 1);
    const issues: string[] = [];
    if (lens.target !== "*" && !scene.items.some((item) => item.id === lens.target))
      issues.push(at + " needs an existing target.");
    if (
      lens.zoom < 1 ||
      lens.zoom > 5 ||
      (lens.for ?? 1) < 0.1 ||
      (lens.for ?? 1) > 5 ||
      (lens.after ?? 0) < 0 ||
      (lens.after ?? 0) > 10
    )
      issues.push(at + " needs zoom 1 to 5, duration 0.1 to 5 and delay 0 to 10.");
    if (lens.cue && !cueWords(say).some((w) => w.word === lens.cue?.toLowerCase()))
      issues.push(at + " has a missing word cue.");
    return issues;
  });
}

export function lensTweens(
  scene: CanvasScene,
  plan: ScenePlan,
  id: string,
  board: { width: number; height: number },
) {
  const clock = clockOf(plan);
  const shots = scene.steps.map(({ say, lens }) => ({
    say,
    moves: lens ? [{ ...lens, on: lens.target, do: "move" as const }] : [],
  }));
  const clamp = (n: number, zoom: number) =>
    Math.max((1 - zoom) / 2, Math.min((zoom - 1) / 2, (0.5 - n) * zoom));
  const poses = movesOf(scene.steps, plan)
    .filter((m) => m.do === "move")
    .sort((a, b) => clock.when(a) - clock.when(b));
  return movesOf(shots, plan).map((move) => {
    const lens = scene.steps[move.step]!.lens!;
    const initial = scene.items.find((item) => item.id === lens.target);
    const target = initial ? { ...initial } : undefined;
    const at = clock.when(move);
    const duration = Math.min(
      lens.for ?? 0.85,
      (plan.beats[move.step + 1]?.at ?? plan.duration) - at,
    );
    for (const pose of poses) {
      if (clock.when(pose) >= at + duration) break;
      if (target && pose.on === target.id) Object.assign(target, pose.place);
    }
    const scale = lens.zoom;
    const x = target ? clamp(target.x + target.w / 2, scale) * board.width : 0;
    const y = target ? clamp(target.y + target.h / 2, scale) * board.height : 0;
    return `    tl.to("#${id}-board", { x: ${t(x)}, y: ${t(y)}, scale: ${scale}, duration: ${t(duration)}, ease: "power2.inOut" }, ${t(at)});`;
  });
}
