// What the "?" sheet lists. The keys come from the list of actions in actions.logic.ts, the same
// list that binds them; only what a click on the picture does, and the picture's own keys, are
// written here.
import { HAND_KEYS } from "./actions.logic.ts";
import type { Action, ActionId } from "./domain/Editor.ts";

interface PointerRow {
  readonly does: string;
  readonly how: string;
}

export const ON_THE_PICTURE: ReadonlyArray<PointerRow> = [
  { how: "Click", does: "Select the scene and open its field" },
  { how: "Double-click text", does: "Edit the text on the picture" },
  { how: "Double-click a box or an ellipse", does: "Write the words inside it" },
  { how: "⌥-click a code line", does: "Keep the line bright, or let it dim" },
  { how: "⇧-click a thing", does: "Add it to the selection, or take it out" },
  { how: "Drag on an empty canvas", does: "Select every item the box touches" },
  { how: "⌥-drag an item", does: "Move it without snapping to the others" },
  { how: "Right-click a thing", does: "Its menu: ways in and out, colour, order, copy, delete" },
  { how: "Right-click an empty canvas", does: "Paste, or select every item" },
  { how: "⌘-scroll or pinch", does: "Zoom the picture around the pointer" },
  { how: "Scroll, or Space-drag", does: "Move around a zoomed-in picture" },
];

interface PictureKeyRow {
  readonly kbds: ReadonlyArray<string>;
  readonly does: string;
}

// The keys of a canvas or a blocks scene, which the monitor hears before the editor's own (see
// `pictureKey` in Monitor.logic.ts). They work while something is selected on the picture.
export const PICTURE_KEYS: ReadonlyArray<PictureKeyRow> = [
  { kbds: ["←↑↓→"], does: "Push the selection by a pixel" },
  { kbds: ["shift", "←↑↓→"], does: "Push it by ten pixels" },
  { kbds: HAND_KEYS.copy, does: "Copy the selected items" },
  { kbds: HAND_KEYS.paste, does: "Paste them, into this canvas or another" },
  { kbds: HAND_KEYS.duplicate, does: "Duplicate the selected items" },
  { kbds: HAND_KEYS.delete, does: "Remove the selected things" },
  { kbds: HAND_KEYS.selectAll, does: "Select every item of a canvas" },
  { kbds: HAND_KEYS.forward, does: "Bring the selected items forward" },
  { kbds: HAND_KEYS.backward, does: "Send them backward" },
  { kbds: HAND_KEYS.front, does: "Bring them to the front" },
  { kbds: HAND_KEYS.back, does: "Send them to the back" },
  { kbds: ["1–8"], does: "Pick a tool of a canvas, in the order of the buttons" },
  { kbds: ["9"], does: "Open the media panel, to put a picture on the canvas" },
  { kbds: ["escape"], does: "Back to the select tool, and select nothing" },
  { kbds: HAND_KEYS.zoomIn, does: "Zoom the picture in, on any scene" },
  { kbds: HAND_KEYS.zoomOut, does: "Zoom it out" },
  { kbds: HAND_KEYS.fit, does: "Fit the whole picture in again" },
];

// What the sheet reads of an action. The Schema `Action` in domain/Editor.ts fits it too.
export interface KeyedAction {
  readonly id: ActionId;
  readonly label: string;
  readonly kbds?: ReadonlyArray<string> | undefined;
  readonly onScene?: boolean | undefined;
}

/** Every action that has keys, in the order of the list, with where a scene's own key works. */
export const keyRowsOf = (actions: ReadonlyArray<KeyedAction>) =>
  actions.flatMap((action) =>
    action.kbds
      ? [
          {
            id: action.id,
            kbds: action.kbds,
            does: action.onScene
              ? `${action.label}, from its card in the outline or the timeline`
              : action.label,
          },
        ]
      : [],
  );

export const keyRows = (actions: ReadonlyArray<Action>) => keyRowsOf(actions);
