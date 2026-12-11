// Every key the editor answers, in one table by scope: the editor, the picture, a window over it,
// or one focused element. What binds a key and the "?" sheet both read it here, and a test refuses
// a key twice in a scope. Keys are written `["shift", "meta", "z"]`; `also` holds other keys for
// the same thing, and `shown` what the sheet prints for a family of keys such as the arrows.

export interface Binding {
  readonly kbds: ReadonlyArray<string>;
  readonly also?: ReadonlyArray<ReadonlyArray<string>>;
  readonly shown?: ReadonlyArray<string>;
  // What the key does, for the sheet. The editor's own keys take the label of their action.
  readonly does?: string;
}

const ARROWS_ALSO = [["arrowright"], ["arrowup"], ["arrowdown"]] as const;
const SHIFT_ARROWS_ALSO = [
  ["shift", "arrowright"],
  ["shift", "arrowup"],
  ["shift", "arrowdown"],
] as const;

export const KEYMAP = {
  // The editor's actions (actions.logic.ts), wherever the focus is, but not while typing.
  editor: {
    focusMode: { kbds: ["f"] },
    quickAsk: { kbds: ["meta", "j"] },
    play: { kbds: ["space"] },
    frameBack: { kbds: ["arrowleft"] },
    frameForward: { kbds: ["arrowright"] },
    tenBack: { kbds: ["shift", "arrowleft"] },
    tenForward: { kbds: ["shift", "arrowright"] },
    previousScene: { kbds: ["arrowup"] },
    nextScene: { kbds: ["arrowdown"] },
    start: { kbds: ["Home"] },
    end: { kbds: ["End"] },
    duplicateScene: { kbds: ["meta", "d"] },
    deleteScene: { kbds: ["backspace"] },
    moveSceneUp: { kbds: ["alt", "arrowup"] },
    moveSceneDown: { kbds: ["alt", "arrowdown"] },
    undo: { kbds: ["meta", "z"] },
    redo: { kbds: ["shift", "meta", "z"] },
    shortcuts: { kbds: ["?"] },
    palette: { kbds: ["meta", "k"] },
    nextRegion: { kbds: ["F6"] },
    previousRegion: { kbds: ["shift", "F6"] },
  },
  // The picture's keys, heard before the editor's own (`pictureKey` in Monitor.logic.ts). An arrow
  // here pushes the selection instead of stepping a frame.
  picture: {
    nudge: {
      kbds: ["arrowleft"],
      also: ARROWS_ALSO,
      shown: ["←↑↓→"],
      does: "Push the selection by a pixel of the video",
    },
    nudgeTen: {
      kbds: ["shift", "arrowleft"],
      also: SHIFT_ARROWS_ALSO,
      shown: ["shift", "←↑↓→"],
      does: "Push it by ten pixels. A run of pushes is one step of undo",
    },
    copy: { kbds: ["meta", "c"], does: "Copy the selected items" },
    paste: { kbds: ["meta", "v"], does: "Paste them, into this canvas or another" },
    duplicate: { kbds: ["meta", "d"], does: "Duplicate the selected items" },
    delete: { kbds: ["backspace"], also: [["delete"]], does: "Remove the selected things" },
    selectAll: { kbds: ["meta", "a"], does: "Select every item of a canvas" },
    // Shift types } and { on most keyboards, so those are the same keys.
    front: {
      kbds: ["shift", "meta", "]"],
      also: [["shift", "meta", "}"]],
      does: "Bring them to the front",
    },
    back: {
      kbds: ["shift", "meta", "["],
      also: [["shift", "meta", "{"]],
      does: "Send them to the back",
    },
    forward: {
      kbds: ["meta", "]"],
      also: [["meta", "}"]],
      does: "Bring the selected items forward",
    },
    backward: { kbds: ["meta", "["], also: [["meta", "{"]], does: "Send them backward" },
    tool: {
      kbds: ["1"],
      also: [["2"], ["3"], ["4"], ["5"], ["6"], ["7"], ["8"]],
      shown: ["1–8"],
      does: "Pick a tool of a canvas, in the order of the buttons",
    },
    imageTool: { kbds: ["9"], does: "Open the media panel, to put a file on the picture" },
    escape: { kbds: ["escape"], does: "Back to the select tool, and select nothing" },
    // The key for "+" is "=" on most keyboards, and "-" types "_" with Shift.
    zoomIn: {
      kbds: ["meta", "="],
      also: [["meta", "+"]],
      does: "Zoom the picture in, on any scene",
    },
    zoomOut: { kbds: ["meta", "-"], also: [["meta", "_"]], does: "Zoom it out" },
    fit: { kbds: ["meta", "0"], does: "Fit the whole picture in again" },
    guides: { kbds: ["g"], does: "Show the safe areas, then a grid too, then neither" },
    // A modifier held during a drag, not a key that does something: it binds nothing.
    noSnap: {
      kbds: ["alt"],
      also: [["meta"]],
      shown: ["alt"],
      does: "Hold while dragging or resizing: no snapping (⌘ works too). Shift + Option-drag copies canvas items",
    },
  },
  // Words typed on the picture, after a double-click.
  field: {
    done: { kbds: ["enter"], does: "In words typed on the picture: done" },
    close: { kbds: ["escape"], does: "Done too" },
    newLine: { kbds: ["shift", "enter"], does: "A new line, in words of several lines" },
  },
  teleprompter: {
    record: { kbds: ["space"], does: "Record the part, or stop" },
    nextLine: { kbds: ["arrowdown"], does: "While recording: the next sentence" },
    previousLine: { kbds: ["arrowup"], does: "While recording: the sentence before" },
    nextPart: { kbds: ["arrowright"], does: "The next part" },
    previousPart: { kbds: ["arrowleft"], does: "The part before" },
    playPart: { kbds: ["l"], does: "Play the part from its first sentence" },
    keep: { kbds: ["enter"], does: "Keep the take and go on to the next part" },
    discard: { kbds: ["backspace"], does: "Throw the take away" },
    larger: { kbds: ["="], also: [["+"]], does: "Larger text" },
    smaller: { kbds: ["-"], does: "Smaller text" },
    close: { kbds: ["escape"], does: "Close the teleprompter" },
  },
  tour: {
    next: { kbds: ["arrowright"], also: [["enter"]], does: "The next step" },
    back: { kbds: ["arrowleft"], does: "The step before" },
    skip: { kbds: ["escape"], does: "End the tour" },
  },
  notices: {
    focus: { kbds: ["f8"], does: "Go to the notifications" },
    dismiss: { kbds: ["escape"], does: "Dismiss them all" },
  },
  // The keys of one element that has the focus.
  outline: {
    open: { kbds: ["enter"], does: "On a scene's card: open its field" },
    delete: { kbds: ["backspace"], also: [["delete"]], does: "On a scene's card: delete it" },
  },
  // A sentence typed in the script list.
  sentence: {
    save: { kbds: ["enter"], does: "In a sentence of the script list: keep it" },
    cancel: { kbds: ["escape"], does: "In a sentence of the script list: put it back" },
  },
  timeline: {
    delete: {
      kbds: ["backspace"],
      also: [["delete"]],
      does: "On a scene or a move in the timeline: delete it",
    },
  },
  // A list that is one stop of Tab, whose arrows move between its own buttons.
  tabs: {
    next: {
      kbds: ["arrowright"],
      does: "On the tabs of the right panel: the next tab",
    },
    previous: { kbds: ["arrowleft"], does: "The tab before" },
    first: { kbds: ["home"], does: "The first tab" },
    last: { kbds: ["end"], does: "The last tab" },
  },
  tools: {
    next: { kbds: ["arrowdown"], does: "In the drawing tools: the next tool" },
    previous: { kbds: ["arrowup"], does: "The tool before" },
    first: { kbds: ["home"], does: "The first tool" },
    last: { kbds: ["end"], does: "The last tool" },
  },
  resizer: {
    step: {
      kbds: ["arrowleft"],
      also: ARROWS_ALSO,
      shown: ["←↑↓→"],
      does: "On a panel's edge: move it",
    },
    bigStep: {
      kbds: ["shift", "arrowleft"],
      also: SHIFT_ARROWS_ALSO,
      shown: ["shift", "←↑↓→"],
      does: "Move it further",
    },
    min: { kbds: ["home"], does: "Make the panel as small as it gets" },
    max: { kbds: ["end"], does: "Make it as large as it gets" },
  },
  chat: {
    send: { kbds: ["enter"], also: [["meta", "enter"]], does: "In the chat: send" },
  },
} as const satisfies Record<string, Record<string, Binding>>;

export type KeyScope = keyof typeof KEYMAP;

type Scope = Readonly<Record<string, Binding>>;

/** The main keys of each binding of a scope, as an action's `kbds` take them. */
export const kbdsOf = <S extends Scope>(scope: S): { readonly [K in keyof S]: S[K]["kbds"] } =>
  Object.fromEntries(Object.entries(scope).map(([id, binding]) => [id, binding.kbds])) as {
    readonly [K in keyof S]: S[K]["kbds"];
  };

/** Every key of a binding: its main one first. */
const combosOf = (binding: Binding): ReadonlyArray<ReadonlyArray<string>> => [
  binding.kbds,
  ...(binding.also ?? []),
];

/** What the sheet prints for a binding. */
export const shownOf = (binding: Binding): ReadonlyArray<string> => binding.shown ?? binding.kbds;

const NAMED: Readonly<Record<string, string>> = {
  space: " ",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  backspace: "Backspace",
  delete: "Delete",
  home: "Home",
  end: "End",
  escape: "Escape",
  enter: "Enter",
  f6: "F6",
  f8: "F8",
};

const MODIFIERS = new Set(["meta", "shift", "alt", "ctrl"]);

const isLetter = (key: string) => /^[a-z]$/i.test(key);

/** One key, as a key event names it, with its modifiers. */
export interface Combo {
  readonly key: string;
  readonly mod: boolean;
  readonly alt: boolean;
  // `undefined` for a character such as "?", which some layouts type with Shift.
  readonly shift: boolean | undefined;
}

/** A key written as the editor writes it, read as a key event names it. */
const comboOf = (kbds: ReadonlyArray<string>): Combo | undefined => {
  const lower = new Set(kbds.map((key) => key.toLowerCase()));
  const main = kbds.find((key) => !MODIFIERS.has(key.toLowerCase()));
  if (main === undefined) return undefined;
  const named = NAMED[main.toLowerCase()];
  return {
    key: named ?? (isLetter(main) ? main.toLowerCase() : main),
    mod: lower.has("meta") || lower.has("ctrl"),
    alt: lower.has("alt"),
    shift: lower.has("shift") ? true : named !== undefined || isLetter(main) ? false : undefined,
  };
};

/**
 * The rows of `HtmlSubscription.shortcuts` for one key. A letter arrives in either case, depending
 * on Shift and the platform, so it is two rows.
 */
export const shortcutsOf = (kbds: ReadonlyArray<string>): ReadonlyArray<Combo> => {
  const combo = comboOf(kbds);
  if (combo === undefined) return [];
  return isLetter(combo.key) ? [combo, { ...combo, key: combo.key.toUpperCase() }] : [combo];
};

// A key as a document or an element hears it.
export interface Pressed {
  readonly key: string;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
}

const fits = (combo: Combo, pressed: Pressed) => {
  const key = isLetter(pressed.key) ? pressed.key.toLowerCase() : pressed.key;
  // The command key, or Ctrl, but not both.
  const mod = pressed.ctrl !== pressed.meta;
  const none = !pressed.ctrl && !pressed.meta;
  return (
    key === combo.key &&
    (combo.mod ? mod : none) &&
    pressed.alt === combo.alt &&
    (combo.shift === undefined || pressed.shift === combo.shift)
  );
};

/** Whether a key pressed is one of a binding's keys. */
export const isKey = (binding: Binding, pressed: Pressed): boolean =>
  combosOf(binding).some((kbds) => {
    const combo = comboOf(kbds);
    return combo !== undefined && fits(combo, pressed);
  });

/** Whether a key name, whatever the modifiers, is one of a binding's keys: a delete key. */
export const isKeyName = (binding: Binding, key: string): boolean =>
  combosOf(binding).some((kbds) => comboOf(kbds)?.key === key);

/** One key in a form that two ways of writing it share, for finding a key bound twice. */
export const canonical = (kbds: ReadonlyArray<string>): string => {
  const combo = comboOf(kbds);
  if (combo === undefined) return kbds.join("+");
  return [combo.mod && "mod", combo.alt && "alt", combo.shift && "shift", combo.key]
    .filter(Boolean)
    .join("+");
};

/** The keys bound twice in one scope, with the bindings that hold them. */
export const clashesIn = (scope: Scope): ReadonlyArray<string> => {
  const seen = new Map<string, string>();
  const clashes: Array<string> = [];
  for (const [id, binding] of Object.entries(scope))
    for (const kbds of combosOf(binding)) {
      const key = canonical(kbds);
      const holder = seen.get(key);
      if (holder !== undefined) clashes.push(`${key}: ${holder} and ${id}`);
      else seen.set(key, id);
    }
  return clashes;
};

/** The rows of `HtmlSubscription.shortcuts` for every key of a binding, each with its message. */
export const shortcutRows = <M, E extends object = {}>(
  binding: Binding,
  message: M,
  extra?: E,
): ReadonlyArray<Combo & { readonly message: M } & E> =>
  combosOf(binding).flatMap((kbds) =>
    shortcutsOf(kbds).map((combo) => ({ ...combo, message, ...(extra as E) })),
  );
