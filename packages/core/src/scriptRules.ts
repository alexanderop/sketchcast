import { LIMITS } from "./limits.ts";
import { scenesOf, type Video } from "./types.ts";

export function partProblems(video: Video) {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const scene of scenesOf(video)) {
    if (scene.type === "canvas")
      for (const item of scene.items) {
        if (item.art && (item.is !== "rect" || item.text))
          problems.push(
            "Illustration " +
              item.id +
              " needs an empty rectangle. Keep labels on their own layers.",
          );
      }
    if (scene.sceneId === undefined) continue;
    if (!scene.sceneId.trim() || ids.has(scene.sceneId))
      problems.push("Use a unique, nonempty sceneId for each identified shot.");
    ids.add(scene.sceneId);
  }
  for (const part of video.parts) {
    if (!part.name?.trim()) {
      problems.push('A part has no name. Name it after its job, like "The problem".');
    }
    if (part.scenes.length > LIMITS.partScenes) {
      problems.push(
        `Part "${part.name}" has ${part.scenes.length} scenes. You record a part in one take, so keep it to ${LIMITS.partScenes}.`,
      );
    }
  }
  return problems;
}
