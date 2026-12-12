// Visual feedback is independent of the author's storyboard and video category.
import { scenesOf, type Scene, type Video } from "./types.ts";

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

export function advise(video: Video): string[] {
  const scenes = scenesOf(video);
  const advice: string[] = [];
  scenes.forEach((scene, i) => {
    if (scene.type !== "sketch") return;
    const nodes = scene.rows.flatMap((row) => ("nodes" in row ? row.nodes : row)).length;
    // The diagram is scaled to fit the picture, so every extra row makes all of it smaller.
    if (scene.rows.length > 2 || nodes > 5) {
      advice.push(
        `Scene ${i + 1}: a diagram of ${scene.rows.length} rows and ${nodes} nodes is drawn small. Split it into two scenes of at most two rows and five nodes that reuse the same names.`,
      );
    }
  });
  scenes.forEach((scene, i) => {
    if (scene.type === "code" && /^\s*(\$ |pnpm |npm |npx |yarn )/m.test(scene.code))
      advice.push(
        `Scene ${i + 1}: a command shown as code. Put it in a terminal block, where it is typed out.`,
      );
  });
  const unfocused = scenes.flatMap((scene, i) =>
    scene.type === "shot" && !scene.focus ? [i + 1] : [],
  );
  if (unfocused.length)
    advice.push(
      `Scene ${unfocused.join(", ")}: a screenshot with no focus makes the viewer read a whole page. Capture it with --text to lift out the line the sentence is about.`,
    );
  if (video.format === "short") {
    const seconds = scenes
      .flatMap((scene) => ("steps" in scene ? scene.steps.map((step) => step.say) : [scene.say]))
      .reduce((sum, say) => sum + words(say) / (2.7 * (video.speed ?? 1)) + 1, 0);
    if (seconds > 60)
      advice.push(
        `This runs about ${Math.round(seconds)} seconds. It is made only as a Short. The target is under a minute.`,
      );
  }
  return advice.concat(lettering(scenes));
}

// The keys of a scene that hold words drawn on the picture. Code, terminal lines and the spoken
// sentence are not lettering.
const LETTERED = new Set(["text", "sub", "label", "title", "caption", "kicker", "items"]);
const shown = (value: unknown, key = ""): string[] => {
  if (typeof value === "string") return LETTERED.has(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((entry) => shown(entry, key));
  if (typeof value !== "object" || value === null) return [];
  if ("lang" in value || ("is" in value && value.is === "code")) return [];
  return Object.entries(value).flatMap(([name, entry]) => shown(entry, name));
};
const DASH = /\u2014| \u2013 /;
// "01 Setup", "[ 02 / 04 ] Build": a count worn as decoration.
const NUMBERED = /^\s*\[?\s*0\d\b(\s*\/\s*\d+)?\s*\]?[\s.:)]/;
const shouts = (text: string) =>
  words(text) >= 2 &&
  text.replace(/[^\p{L}]/gu, "").length >= 8 &&
  text === text.toUpperCase() &&
  text !== text.toLowerCase();

// The words on the picture: no dashes that only writing uses, no decorative numbering, no
// shouting, and few sizes.
function lettering(scenes: ReadonlyArray<Scene>): string[] {
  const advice: string[] = [];
  const listed = (test: (text: string) => boolean) =>
    scenes.flatMap((scene, i) => (shown(scene).some(test) ? [i + 1] : []));
  const dashed = listed((text) => DASH.test(text));
  if (dashed.length)
    advice.push(
      `Scene ${dashed.join(", ")}: a long dash in the words on screen. Use a comma or a colon, or make it two lines.`,
    );
  const numbered = listed((text) => NUMBERED.test(text));
  if (numbered.length)
    advice.push(
      `Scene ${numbered.join(", ")}: the words on screen start with a number like "01". Number only real steps, and then write "Step 1".`,
    );
  const shouted = listed(shouts);
  if (shouted.length)
    advice.push(
      `Scene ${shouted.join(", ")}: the words on screen are all capitals. Write them in sentence case and let size carry the weight.`,
    );
  scenes.forEach((scene, i) => {
    if (scene.type !== "canvas") return;
    const sizes = new Set(
      scene.items.filter((item) => item.is === "text").map((item) => item.h.toFixed(2)),
    );
    if (sizes.size > 3)
      advice.push(
        `Scene ${i + 1}: the canvas has text in ${sizes.size} sizes. Keep it to three: a title, the words, and a small note.`,
      );
  });
  return advice;
}
