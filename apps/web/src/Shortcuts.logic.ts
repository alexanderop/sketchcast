// What the "?" sheet lists. Every key comes from the one table in keys.logic.ts, which also binds
// them; only what a click on the picture does is written here.
import type { Action, ActionId } from "./domain/Editor.ts";
import { type Binding, KEYMAP, shownOf } from "./keys.logic.ts";
import { keyLabel } from "./ui/Kbd.logic.ts";

interface PointerRow {
  readonly does: string;
  readonly how: string;
}

export const ON_THE_PICTURE: ReadonlyArray<PointerRow> = [
  { how: "Click", does: "Select the scene and open its field" },
  { how: "Double-click text", does: "Edit the text on the picture" },
  { how: "Double-click a box or an ellipse", does: "Write the words inside it" },
  {
    how: "⌥-click a line of code or of a file tree",
    does: "Highlight it in this sentence: it stays bright, the rest dims. Again to undo",
  },
  { how: "Click a sentence in the script list", does: "Edit it there" },
  { how: "⇧-click a thing", does: "Add it to the selection, or take it out" },
  { how: "Drag on an empty spot", does: "Select every item the box touches" },
  { how: "Right-click a thing", does: "Its menu: ways in and out, colour, order, copy, delete" },
  { how: "Right-click an empty spot", does: "Paste, or select every item" },
  { how: "⌘-scroll or pinch", does: "Zoom the picture around the pointer" },
  { how: "Scroll, or Space-drag", does: "Move around a zoomed-in picture" },
];

interface KeyRow {
  readonly id: string;
  readonly kbds: ReadonlyArray<string>;
  readonly does: string;
}

const rowsOf = (scope: Readonly<Record<string, Binding>>): ReadonlyArray<KeyRow> =>
  Object.entries(scope).map(([id, binding]) => ({
    id,
    kbds: shownOf(binding),
    does: binding.does ?? id,
  }));

// The keys of a canvas or a blocks scene, which the monitor hears before the editor's own (see
// `pictureKey` in Monitor.logic.ts). They work while something is selected on the picture.
export const PICTURE_KEYS: ReadonlyArray<KeyRow> = rowsOf(KEYMAP.picture);

// The keys that work in one place only: a window over the editor, or an element with the focus.
const ELSEWHERE: ReadonlyArray<{
  readonly title: string;
  readonly rows: ReadonlyArray<KeyRow>;
}> = [
  { title: "In the teleprompter", rows: rowsOf(KEYMAP.teleprompter) },
  { title: "In the tour", rows: rowsOf(KEYMAP.tour) },
  {
    title: "On what has the focus",
    rows: [
      ...rowsOf(KEYMAP.field),
      ...rowsOf(KEYMAP.outline),
      ...rowsOf(KEYMAP.sentence),
      ...rowsOf(KEYMAP.timeline),
      ...rowsOf(KEYMAP.tabs),
      ...rowsOf(KEYMAP.tools),
      ...rowsOf(KEYMAP.resizer),
      ...rowsOf(KEYMAP.chat),
      ...rowsOf(KEYMAP.notices),
    ],
  },
];

// What the sheet reads of an action. The Schema `Action` in domain/Editor.ts fits it too.
export interface KeyedAction {
  readonly id: ActionId;
  readonly label: string;
  readonly kbds?: ReadonlyArray<string> | undefined;
  readonly onScene?: boolean | undefined;
}

/** Every action that has keys, in the order of the list, with where a scene's own key works. */
const keyRowsOf = (actions: ReadonlyArray<KeyedAction>) =>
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

// One row of the sheet: what a pointer does (`how`) or which keys (`kbds`) do it.
export interface SheetRow {
  readonly key: string;
  readonly how?: string;
  readonly kbds: ReadonlyArray<string>;
  readonly does: string;
}

export interface SheetGroup {
  readonly title: string;
  readonly rows: ReadonlyArray<SheetRow>;
}

/** Every group of the sheet, in the order it shows them. */
export const sheetOf = (actions: ReadonlyArray<KeyedAction>): ReadonlyArray<SheetGroup> => [
  {
    title: "On the picture",
    rows: ON_THE_PICTURE.map((row) => ({ key: `how-${row.how}`, kbds: [], ...row })),
  },
  {
    title: "Keys, with something selected on the picture",
    rows: PICTURE_KEYS.map((row) => ({ key: `picture-${row.id}`, kbds: row.kbds, does: row.does })),
  },
  {
    title: "Keys, when you are not typing in a field",
    rows: keyRowsOf(actions).map((row) => ({
      key: `keys-${row.id}`,
      kbds: row.kbds,
      does: row.does,
    })),
  },
  ...ELSEWHERE.map((group) => ({
    title: group.title,
    rows: group.rows.map((row) => ({
      key: `${group.title}-${row.id}-${row.does}`,
      kbds: row.kbds,
      does: row.does,
    })),
  })),
];

/**
 * The groups whose rows say every word of the query, in what they do, how, or a key's name or
 * glyph ("meta", "⌘", "cmd"). Groups left empty drop out; an empty query keeps everything.
 */
export const filterSheet = (
  groups: ReadonlyArray<SheetGroup>,
  query: string,
): ReadonlyArray<SheetGroup> => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  const says = (row: SheetRow) => {
    const text = [
      row.does,
      row.how ?? "",
      ...row.kbds.flatMap((kbd) => [kbd, keyLabel(kbd, true), keyLabel(kbd, false)]),
      ...(row.kbds.some((kbd) => kbd === "meta") ? ["cmd", "command", "ctrl"] : []),
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  };
  return groups.flatMap((group) => {
    const rows = group.rows.filter(says);
    return rows.length > 0 ? [{ title: group.title, rows }] : [];
  });
};
