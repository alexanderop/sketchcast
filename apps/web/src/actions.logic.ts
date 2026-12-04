// Everything the editor can do from the keyboard, as one list. The command palette shows it, the
// "?" sheet lists its keys, and the keys themselves are bound from it, so the three never disagree.
// Each item is plain data; the editor's root attaches what it does.
import type { Action, ActionId } from "./domain/Editor.ts";
import type { Step, StepId } from "./domain/Steps.ts";

export type ActionGroup = Action["group"];

export interface ActionState {
  readonly hasVideo: boolean;
  // A slow job runs.
  readonly busy: boolean;
  readonly agentWorking: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  // Scenes the check or the critic says something about.
  readonly toFix: number;
  readonly tab: "edit" | "transitions" | "media" | "chat";
  readonly tall: boolean;
  // The video is made in one shape only, so the picture cannot switch.
  readonly oneShape?: boolean;
  readonly steps: ReadonlyArray<Step>;
  // The selected scene, and how many scenes the video has.
  readonly scene?: { readonly index: number; readonly total: number } | undefined;
}

// The keys of the actions on the selected scene. The right-click menus show them from here too.
export const SCENE_KEYS = {
  duplicateScene: ["meta", "d"],
  deleteScene: ["backspace"],
  moveSceneUp: ["alt", "arrowup"],
  moveSceneDown: ["alt", "arrowdown"],
} as const satisfies Partial<Record<ActionId, ReadonlyArray<string>>>;

// Every key of the editor, by action. The list below, the tooltips and the right-click menus read
// them from here, so a key is written once.
export const KEYS = {
  play: ["space"],
  frameBack: ["arrowleft"],
  frameForward: ["arrowright"],
  tenBack: ["shift", "arrowleft"],
  tenForward: ["shift", "arrowright"],
  previousScene: ["arrowup"],
  nextScene: ["arrowdown"],
  start: ["Home"],
  end: ["End"],
  ...SCENE_KEYS,
  undo: ["meta", "z"],
  redo: ["shift", "meta", "z"],
  shortcuts: ["?"],
  palette: ["meta", "k"],
} as const satisfies Partial<Record<ActionId, ReadonlyArray<string>>>;

// The keys of the picture, which the monitor hears before the editor's own. The "?" sheet and the
// picture's right-click menu read them from here.
export const HAND_KEYS = {
  copy: ["meta", "c"],
  paste: ["meta", "v"],
  duplicate: ["meta", "d"],
  delete: ["backspace"],
  selectAll: ["meta", "a"],
  forward: ["meta", "]"],
  backward: ["meta", "["],
  front: ["shift", "meta", "]"],
  back: ["shift", "meta", "["],
  zoomIn: ["meta", "="],
  zoomOut: ["meta", "-"],
  fit: ["meta", "0"],
} as const satisfies Record<string, ReadonlyArray<string>>;

// Backspace and Delete both delete, a scene or a thing on the picture.
export const isDeleteKey = (key: string) => key === "Backspace" || key === "Delete";

/**
 * Whether a delete key on scene `index`'s own card in the outline, or its button in the timeline,
 * deletes it. Only the selected scene goes, so a card that has the focus but not the highlight
 * keeps its scene, and the key waits while Claude changes the script.
 */
export const deletesFocusedScene = (at: {
  readonly index: number;
  readonly selected: number | undefined;
  readonly total: number;
  readonly agentWorking: boolean;
}) => at.index === at.selected && at.total > 1 && !at.agentWorking;

/** The keys of an action, as a tooltip's `kbds` takes them. */
export const keysOf = (id: keyof typeof KEYS): string[] => [...KEYS[id]];

export const GROUPS: ReadonlyArray<ActionGroup> = ["Playback", "Go to", "Edit", "Video", "Help"];

export function actionsOf(state: ActionState): Action[] {
  const noVideo = !state.hasVideo;
  const step = (id: StepId): Action => {
    const found = state.steps.find((each) => each.id === id);
    // The slow and paid steps get no key: a stray key press must never start one.
    return {
      id,
      label: found?.action ?? id,
      group: "Video",
      disabled: noVideo || !found || state.busy || found.blocked,
    };
  };
  const playback = (id: keyof typeof KEYS, label: string, group: ActionGroup): Action => ({
    id,
    label,
    group,
    kbds: KEYS[id],
    disabled: noVideo,
  });
  return [
    playback("play", "Play or pause", "Playback"),
    playback("frameBack", "One frame back", "Playback"),
    playback("frameForward", "One frame forward", "Playback"),
    playback("tenBack", "Ten frames back", "Playback"),
    playback("tenForward", "Ten frames forward", "Playback"),
    playback("previousScene", "Previous scene", "Go to"),
    playback("nextScene", "Next scene", "Go to"),
    playback("start", "Start of the video", "Go to"),
    playback("end", "End of the video", "Go to"),
    {
      id: "nextToFix",
      label: "Next scene to fix",
      group: "Go to",
      disabled: noVideo || state.toFix === 0,
    },
    ...sceneActions(state),
    {
      id: "undo",
      label: "Undo",
      group: "Edit",
      kbds: KEYS.undo,
      disabled: noVideo || state.busy || !state.canUndo,
    },
    {
      id: "redo",
      label: "Redo",
      group: "Edit",
      kbds: KEYS.redo,
      disabled: noVideo || state.busy || !state.canRedo,
    },
    {
      id: "switchPanel",
      label: state.tab === "edit" ? "Switch to Ask Claude" : "Switch to the Inspector",
      group: "Edit",
      disabled: noVideo,
    },
    { id: "newVideo", label: "New video", group: "Video", disabled: state.busy },
    { id: "settings", label: "Video settings", group: "Video", disabled: noVideo },
    {
      id: "shape",
      label: state.tall ? "Show the 16:9 video" : "Show the 9:16 Short",
      group: "Video",
      disabled: noVideo || !!state.oneShape,
    },
    step("voice"),
    step("record"),
    step("render"),
    step("export"),
    {
      id: "review",
      label: "Review: Claude fixes what looks wrong",
      group: "Video",
      disabled: noVideo || state.busy || state.agentWorking,
    },
    {
      id: "shortcuts",
      label: "Show the shortcuts",
      group: "Help",
      kbds: KEYS.shortcuts,
      disabled: false,
    },
    { id: "tour", label: "Take the tour", group: "Help", disabled: noVideo },
    {
      id: "palette",
      label: "Go to a scene, or run a command",
      group: "Help",
      kbds: KEYS.palette,
      disabled: false,
      inFields: true,
    },
  ];
}

// Editing the selected scene by key, like its buttons in the outline. They wait while Claude
// changes the script.
function sceneActions(state: ActionState): Action[] {
  const scene = state.scene;
  const off = !state.hasVideo || state.agentWorking || !scene;
  const edit = (id: keyof typeof SCENE_KEYS, label: string, blocked = false): Action => ({
    id,
    label,
    group: "Edit",
    kbds: SCENE_KEYS[id],
    disabled: off || blocked,
  });
  return [
    edit("duplicateScene", "Duplicate the scene"),
    { ...edit("deleteScene", "Delete the scene", scene?.total === 1), onScene: true },
    edit("moveSceneUp", "Move the scene up", scene?.index === 0),
    edit("moveSceneDown", "Move the scene down", !!scene && scene.index === scene.total - 1),
  ];
}
