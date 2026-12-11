// Highlighting lines, which a first-time user could not find: the list of moves says what each
// one does, the line above the picture says that a code block's lines can be ⌥-clicked, and an
// ⌥-click on a line highlights it in the sentence under the playhead.
import {
  blockStepsOf,
  movesFor,
  removeMove,
  toggleMoveLine,
  type AnyMove,
} from "./BlocksForm.logic.ts";
import { setField, type SceneData } from "./domain/Draft.ts";
import type { Notice } from "./domain/Editor.ts";
import { toggledFocus } from "./Editor.logic.ts";
import { kindOf, placedChips, type Timed } from "./Place.logic.ts";

// How the editor names a move in its list. The script keeps the catalogue's name: "bright" reads
// like a glow, but all it does is undo a dim.
const SHOWN: Readonly<Record<string, { readonly label: string; readonly hint: string }>> = {
  bright: { label: "undim", hint: "Undoes a dim. To make lines of code stand out, use highlight." },
};

// The catalogue's text cut to what fits beside a name: its first sentence, or up to its colon.
const shortUse = (use: string) => {
  const sentence = use.split(/(?<=\.)\s/)[0] ?? use;
  const colon = sentence.indexOf(": ");
  return sentence.length > 70 && colon > 0 ? sentence.slice(0, colon) : sentence;
};

export const moveLabelOf = (name: string) => SHOWN[name]?.label ?? name;

/** The moves a block takes, as the list shows them: a name, a short hint, and the whole text. */
export const moveChoicesFor = (scene: SceneData, id: string) =>
  movesFor(scene, id).map((entry) => ({
    value: entry.name,
    label: moveLabelOf(entry.name),
    hint: SHOWN[entry.name]?.hint ?? shortUse(entry.use),
    title: entry.use,
  }));

// A block whose lines a highlight can keep bright: code and a file tree, in a blocks scene.
export const highlightsLines = (scene: SceneData, id: string) =>
  scene.type === "blocks" && movesFor(scene, id).some((entry) => entry.name === "highlight");

/**
 * A line of a code block or a file tree stays bright in a sentence, or no longer does: the
 * sentence's highlight on that block takes the line or lets it go, and goes when it has none left.
 */
export const toggleHighlight = (
  scene: SceneData,
  at: number,
  id: string,
  line: number,
): SceneData => {
  const steps = blockStepsOf(scene);
  const moves: ReadonlyArray<AnyMove> = steps[at]?.moves ?? [];
  if (steps[at] === undefined || !highlightsLines(scene, id)) return scene;
  const index = moves.findLastIndex((move) => move.on === id && move.do === "highlight");
  if (index < 0) {
    const added = [...moves, { on: id, do: "highlight", lines: [line] }];
    return setField(
      scene,
      "steps",
      steps.map((step, i) => (i === at ? { ...step, moves: added } : step)),
    );
  }
  const toggled = toggleMoveLine(scene, at, index, line);
  const left = blockStepsOf(toggled)[at]?.moves?.[index]?.lines ?? [];
  return left.length ? toggled : removeMove(scene, at, index);
};

/** What an ⌥-click on the picture does: a line stays bright or dims, or it cannot, and why. */
export type AltClick =
  | {
      readonly _tag: "Toggled";
      readonly scene: SceneData;
      readonly line: number;
      // Whether the line is bright now, and the block and sentence it is bright in.
      readonly lit: boolean;
      readonly id?: string;
      readonly step?: number;
    }
  | { readonly _tag: "CannotHighlight"; readonly kind: string }
  | { readonly _tag: "Nothing" };

const focusOf = (scene: SceneData): ReadonlyArray<number> =>
  Array.isArray(scene.focus) ? (scene.focus as ReadonlyArray<number>) : [];

/**
 * An ⌥-click on a line: of a code scene, it keeps the line bright or lets it dim; of a code block
 * or a file tree, the sentence under the playhead highlights it or lets it go. Any other block
 * says that it has no lines to highlight.
 */
export const altClicked = (
  scene: SceneData,
  hit: { readonly edit?: string | undefined; readonly line?: number | undefined },
  step: number,
): AltClick => {
  const line = hit.line;
  if (scene.type === "code" && hit.edit === "code" && line) {
    const next = toggledFocus(scene, line);
    return { _tag: "Toggled", scene: next, line, lit: focusOf(next).includes(line) };
  }
  const id = scene.type === "blocks" ? /^block:([^:]+)/.exec(hit.edit ?? "")?.[1] : undefined;
  if (id === undefined) return { _tag: "Nothing" };
  if (!highlightsLines(scene, id)) return { _tag: "CannotHighlight", kind: kindOf(scene, id) };
  if (!line) return { _tag: "Nothing" };
  const next = toggleHighlight(scene, step, id, line);
  if (next === scene) return { _tag: "Nothing" };
  const lit = (blockStepsOf(next)[step]?.moves ?? []).some(
    (move) => move.on === id && move.do === "highlight" && move.lines?.includes(line),
  );
  return { _tag: "Toggled", scene: next, line, lit, id, step };
};

/** The note an ⌥-click that highlighted a line, or let it go, leaves: it says where. */
export const toggledNotice = (done: Extract<AltClick, { _tag: "Toggled" }>, scene: number) => {
  const where = done.step === undefined ? "" : ` while sentence ${done.step + 1} plays`;
  const title = done.lit
    ? `Line ${done.line} highlighted${where}`
    : `Line ${done.line} no longer highlighted${where}`;
  return { tone: "done", title, inTab: false, scene } satisfies Notice;
};

// What a block that cannot highlight lines does instead.
const INSTEAD: Readonly<Record<string, string>> = {
  terminal: "Terminal rows appear one by one with reveal.",
  list: "List rows appear one by one with reveal.",
  chart: "Bars appear one by one with reveal.",
};

/** The tip an ⌥-click on a block without lines to highlight leaves, with what to do instead. */
export const cannotHighlightNotice = (kind: string, scene: number): Notice => ({
  tone: "tip",
  title: `A ${kind || "block"} has no lines to highlight`,
  description: `${INSTEAD[kind] ?? "Pop it, or dim the blocks around it, to draw the eye."} Highlight works on code and file trees.`,
  inTab: false,
  scene,
});

/**
 * Where the playhead shows a highlight: just after it, and after every move before it in the
 * sentence on the same block, such as its entrance, has played. Within the sentence.
 */
export const glowTimeOf = (
  program: Timed | null,
  scenes: ReadonlyArray<SceneData>,
  scene: number,
  step: number,
  id: string,
): number | undefined => {
  const chips = placedChips(program ?? undefined, scenes).filter(
    (chip) => chip.scene === scene && chip.step === step && chip.on === id,
  );
  const glow = chips.findLast((chip) => chip.does === "highlight");
  if (glow === undefined) return undefined;
  // In the first sentence a move without its own `after` waits for the scene to come in.
  const wait = (chip: (typeof chips)[number]) => (step === 0 && chip.after === 0 ? FIRST_WAIT : 0);
  const settled = chips
    .filter((chip) => chip.index <= glow.index)
    .map((chip) => chip.at + wait(chip) + Math.max(chip.length, GLOW));
  return Math.min(glow.until, Math.max(...settled) + 1 / 30);
};

// How long a highlight takes to brighten its lines and dim the rest, and how long a move of the
// first sentence waits, as the blocks scene draws them.
const GLOW = 0.3;
const FIRST_WAIT = 0.6;

/**
 * The line above the picture: what a click does here. A code block or a file tree that is
 * selected says that its lines can be highlighted, since nothing on the picture shows it.
 */
export const hintOf = (
  scene: SceneData | undefined,
  thing: string | undefined,
  selected: number,
): string => {
  if (selected > 1) return `${selected} selected: drag one to move them all`;
  if (scene?.type === "code") return "⌥-click a line to highlight it, again to let it dim";
  if (thing === undefined) return "Click something on the picture, then drag it";
  if (scene !== undefined && highlightsLines(scene, thing))
    return `${thing}: ⌥-click a line to highlight it`;
  return `${thing}: its ways in and out are under Transitions`;
};
