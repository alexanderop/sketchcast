// A built-in critic. The rules in rules.ts decide whether a script can be
// built. This looks at whether it will make a good video, measured against how
// LearnVue builds theirs. Advice never blocks a build.
import { scenesOf, type Video } from "./types.ts";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** What would make this script a better video. An empty list means the critic has nothing to add. */
export function advise(video: Video): string[] {
  const scenes = scenesOf(video);
  if (!scenes.length) return [];
  const advice: string[] = [];
  const sentences = scenes.flatMap((scene) =>
    scene.type === "sketch" || scene.type === "blocks"
      ? scene.steps.map((step) => step.say)
      : [scene.say],
  );

  // About two thirds of a LearnVue video is real material. Below a third, a video looks generated.
  const real = scenes.filter((scene) => scene.type === "shot" || scene.type === "clip").length;
  if (scenes.length >= 6 && real / scenes.length < 1 / 3) {
    advice.push(
      `Only ${real} of ${scenes.length} scenes show something real. Add screenshots of the sources or a recording of the thing working, until it is at least a third.`,
    );
  }
  const first = scenes[0]!;
  if (first.type === "statement" || first.type === "keyword") {
    advice.push(
      "The video opens on a card. Open on a real line of code or a real page, and name the topic in the second part.",
    );
  }
  if (scenes.length >= 8 && !scenes.some((scene) => scene.type === "clip")) {
    advice.push(
      "Nothing is shown running. Record the demo with `agent-browser record` and add it as a clip scene: it is the strongest proof.",
    );
  }
  scenes.forEach((scene, i) => {
    const said =
      scene.type === "sketch" || scene.type === "blocks"
        ? scene.steps.map((step) => step.say)
        : [scene.say];
    for (const say of said) {
      if (words(say) > 18)
        advice.push(
          `Scene ${i + 1}: a sentence of ${words(say)} words holds the picture still for too long. Split it, or cut it to about 12.`,
        );
    }
  });
  for (let i = 0; i + 2 < scenes.length; i++) {
    const kind = scenes[i]!.type;
    if (
      (kind === "statement" || kind === "keyword") &&
      scenes[i + 1]!.type === kind &&
      scenes[i + 2]!.type === kind
    ) {
      advice.push(
        `Scenes ${i + 1} to ${i + 3} are three ${kind} cards in a row. Put something to look at between them.`,
      );
      break;
    }
  }
  const seconds = sentences.reduce((sum, say) => sum + words(say) / 2.7 + 1, 0);
  if (seconds > 190) {
    advice.push(
      `This runs about ${Math.round((seconds / 60) * 10) / 10} minutes. One idea fits in one to three; a second idea is a second video.`,
    );
  }
  return advice;
}
