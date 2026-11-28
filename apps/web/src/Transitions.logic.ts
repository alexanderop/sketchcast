// The cards of the transitions panel: which there are, which of them the selected thing can take,
// which one is on, and what picking one does to the scene.
import type { SceneData } from "./domain/Draft.ts";
import {
  applyEntrance,
  applyExit,
  applySwap,
  entranceOf,
  entrancesFor,
  exitOf,
  partnerOf,
  setInto,
  shiftsInto,
  swapOf,
  takesMoves,
  thingAt,
  thingsOf,
} from "./Place.logic.ts";

// What a dragged card carries: a way in or out for the picture, where a way out is told apart by
// its "out:" in front, a transition for a scene of the timeline, and a picture of the media panel
// for a whiteboard. The live page in packages/core/src/program.ts names the same types.
export const ENTRANCE = "application/x-sketchcast-entrance";
export const INTO = "application/x-sketchcast-into";
export const PICTURE = "application/x-sketchcast-picture";

// Where a transition goes: between two scenes, on something coming in, on something going out,
// or between two things of a canvas.
export type Group = "scene" | "in" | "out" | "swap";

export interface Card {
  readonly how: string;
  // What it needs, when not everything can take it: words to type, a shape to draw.
  readonly needs?: "words" | "shape";
}

const SCENE: ReadonlyArray<Card> = ["cut", "fade", "push", "rise", "wipe", "dissolve", "zoom"].map(
  (how) => ({ how }),
);
const THING: ReadonlyArray<Card> = [
  { how: "rise" },
  { how: "fade" },
  { how: "slide" },
  { how: "zoom" },
  { how: "wipe" },
  { how: "dissolve" },
  { how: "type", needs: "words" },
  { how: "draw", needs: "shape" },
];
const SWAP: ReadonlyArray<Card> = [
  { how: "dissolve" },
  { how: "push" },
  { how: "morph" },
  { how: "shift", needs: "words" },
];

export const cardsOf = (group: Group): ReadonlyArray<Card> =>
  group === "scene"
    ? SCENE
    : group === "swap"
      ? SWAP
      : group === "in"
        ? [...THING, { how: "pop" }]
        : THING;

// Why a card cannot be picked right now, in the words the panel shows. Nothing when it can.
export const blockedOf = (
  scene: SceneData,
  index: number,
  place: string | undefined,
  group: Group,
  card: Card,
): string | undefined => {
  if (group === "scene") return index === 0 ? "Nothing comes before the first scene." : undefined;
  if (!takesMoves(scene)) return "For the things of a blocks scene or a whiteboard.";
  const id = thingAt(scene, place);
  if (id === undefined) return "Click something on the picture first.";
  if (group === "swap") {
    if (scene.type !== "canvas") return "Two things in one place: only a whiteboard has that.";
    if (thingsOf(scene).length < 2) return "It needs a second item to give way to.";
    if (card.how === "shift" && !shiftsInto(scene, id, partnerOf(scene, id)))
      return `Only between two texts or two pieces of code, and ${id} gives way to ${partnerOf(scene, id)}.`;
    return undefined;
  }
  if (card.how === "pop" || entrancesFor(scene, id).includes(card.how)) return undefined;
  return card.needs === "words"
    ? "Only words are typed."
    : "Only a shape of a whiteboard is drawn.";
};

// The card that is on in a group, for the scene and the thing selected.
export const activeOf = (
  scene: SceneData,
  place: string | undefined,
  group: Group,
): string | undefined => {
  if (group === "scene") return typeof scene["into"] === "string" ? scene["into"] : "cut";
  const id = thingAt(scene, place);
  if (id === undefined) return undefined;
  return (group === "in" ? entranceOf : group === "out" ? exitOf : swapOf)(scene, id);
};

// The scene after a card was picked. `step` is the sentence under the playhead, where a new
// entrance, exit or swap goes. A card that cannot be picked leaves the scene as it is.
export const applyCard = (
  scene: SceneData,
  index: number,
  place: string | undefined,
  group: Group,
  how: string,
  step: number,
): SceneData => {
  const card = cardsOf(group).find((each) => each.how === how);
  if (card === undefined || blockedOf(scene, index, place, group, card) !== undefined) return scene;
  if (group === "scene") return setInto(scene, how === "cut" ? "" : how);
  const apply = group === "in" ? applyEntrance : group === "out" ? applyExit : applySwap;
  return apply(scene, place ?? "", how, step);
};
