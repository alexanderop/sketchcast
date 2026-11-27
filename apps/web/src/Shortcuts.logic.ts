// What the "?" sheet lists. The keys come from the list of actions in actions.logic.ts, the same
// list that binds them; only what a click on the picture does is written here.
import type { Action, ActionId } from "./domain/Editor.ts";

interface PointerRow {
  readonly does: string;
  readonly how: string;
}

export const ON_THE_PICTURE: ReadonlyArray<PointerRow> = [
  { how: "Click", does: "Select the scene and open its field" },
  { how: "Double-click text", does: "Edit the text on the picture" },
  { how: "⌥-click a code line", does: "Keep the line bright, or let it dim" },
];

// What the sheet reads of an action. The Schema `Action` in domain/Editor.ts fits it too.
export interface KeyedAction {
  readonly id: ActionId;
  readonly label: string;
  readonly kbds?: ReadonlyArray<string> | undefined;
}

/** Every action that has keys, in the order of the list. */
export const keyRowsOf = (actions: ReadonlyArray<KeyedAction>) =>
  actions.flatMap((action) =>
    action.kbds ? [{ id: action.id, kbds: action.kbds, does: action.label }] : [],
  );

export const keyRows = (actions: ReadonlyArray<Action>) => keyRowsOf(actions);
