// The script list's own decisions, apart from its view.
import {
  sceneAt,
  updateSceneAt,
  type DraftVideo,
  type SceneData,
  type DraftStep,
} from "./domain/Draft.ts";
import { sentencesOf } from "./scenes.ts";

export interface EditingSentence {
  readonly scene: number;
  readonly sentence: number;
  readonly text: string;
}

/** The `sentence`th sentence of the `scene`th scene, counted across all parts. */
export const sentenceAt = (
  parts: ReadonlyArray<{ readonly scenes: ReadonlyArray<SceneData> }>,
  scene: number,
  sentence: number,
): string | undefined => {
  const data = parts.flatMap((part) => part.scenes)[scene];
  return data === undefined ? undefined : sentencesOf(data)[sentence];
};

/**
 * What a sentence typed in the script list is saved as, or undefined when nothing is saved: it
 * did not change, or it was emptied, which would leave the scene with nothing to say.
 */
export const sentenceEditOf = (
  editing: EditingSentence | null,
  parts: ReadonlyArray<{ readonly scenes: ReadonlyArray<SceneData> }>,
): EditingSentence | undefined => {
  if (editing === null) return undefined;
  const current = sentenceAt(parts, editing.scene, editing.sentence);
  const text = editing.text.trim();
  return current === undefined || text === "" || text === current
    ? undefined
    : { ...editing, text };
};

/** A scene that says `text` as its sentence `at`: one of its steps, or its one sentence. */
export const withSentence = (scene: SceneData, at: number, text: string): SceneData => {
  if (scene.steps)
    return {
      ...scene,
      steps: scene.steps.map((step, i) => (i === at ? { ...step, say: text } : step)),
    };
  return at === 0 ? { ...scene, say: text } : scene;
};

// A line break in Script mode creates another beat without copying the first beat's cues.
const spokenStep = (scene: SceneData, say: string): DraftStep =>
  scene.steps?.some((step) => Array.isArray(step["show"])) ? { say, show: [] } : { say };

export const splitSentence = (scene: SceneData, at: number, text: string): SceneData => {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!scene.steps?.[at] || !lines.length) return scene;
  return {
    ...scene,
    steps: scene.steps.flatMap((step, i) =>
      i === at
        ? lines.map((say, j) => (j === 0 ? { ...step, say } : spokenStep(scene, say)))
        : [step],
    ),
  };
};

// Only plain narration can leave a step. Moves, pronunciation and drawings belong to their beat.
export const plainBeat = (step: DraftStep) =>
  Object.entries(step).every(
    ([key, value]) =>
      key === "say" ||
      ((key === "show" || key === "moves") && Array.isArray(value) && value.length === 0),
  );

export const moveSentence = (
  draft: DraftVideo,
  from: number,
  at: number,
  to: number,
  before: number,
): DraftVideo => {
  const source = sceneAt(draft, from);
  const target = sceneAt(draft, to);
  const step = source?.steps?.[at];
  if (
    !step ||
    !source?.steps ||
    source.steps.length < 2 ||
    !plainBeat(step) ||
    !target?.steps ||
    before < 0 ||
    before > target.steps.length
  )
    return draft;
  const removed = updateSceneAt(draft, from, (scene) => ({
    ...scene,
    steps: source.steps?.filter((_, i) => i !== at) ?? [],
  }));
  const index = from === to && at < before ? before - 1 : before;
  return updateSceneAt(removed, to, (scene) => ({
    ...scene,
    steps: (scene.steps ?? []).toSpliced(index, 0, spokenStep(scene, step.say)),
  }));
};

export const mergeSentence = (scene: SceneData, at: number, text: string): SceneData => {
  const step = scene.steps?.[at];
  if (!scene.steps || !step || at <= 0 || !plainBeat(step)) return scene;
  return {
    ...scene,
    steps: scene.steps
      .filter((_, i) => i !== at)
      .map((current, i) =>
        i === at - 1
          ? { ...current, say: [current.say, text.trim()].filter(Boolean).join(" ") }
          : current,
      ),
  };
};

// Keep punctuation and spacing from the script. Only make verified matches seekable.
export function transcriptTokens(
  text: string,
  words: readonly { readonly word: string; readonly at: number }[],
  start: number,
  rate: number,
) {
  const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  let next = 0;
  return text.split(/(\s+)/u).map((part) => {
    const token = normalize(part);
    const match =
      token && words.slice(next, next + 3).findIndex((word) => normalize(word.word) === token);
    if (match === "" || match < 0) return { text: part };
    next += match + 1;
    const word = words[next - 1];
    return { text: part, at: word && start + word.at / (rate || 1) };
  });
}
