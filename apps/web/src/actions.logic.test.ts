import { describe, expect, it } from "vite-plus/test";

import { stepsOf } from "./App.logic.ts";
import {
  actionsOf,
  deletesFocusedScene,
  isDeleteKey,
  keysOf,
  type ActionState,
} from "./actions.logic.ts";
import { textsOf } from "./i18n/texts.ts";

const steps = stepsOf(
  {
    lines: [{ source: "ai" }, { source: "none" }],
    rendered: 0,
    stale: false,
    problems: 0,
    nextPart: 0,
  },
  textsOf("en"),
);
const open: ActionState = {
  hasVideo: true,
  busy: false,
  agentWorking: false,
  canUndo: true,
  canRedo: true,
  toFix: 2,
  tab: "edit",
  tall: false,
  steps,
};
const find = (state: ActionState, id: string) => actionsOf(state).find((each) => each.id === id)!;

describe("actionsOf", () => {
  it("binds each key to one action only", () => {
    // The modifiers may come in any order, so sort them before comparing.
    const keys = actionsOf(open).flatMap((action) =>
      action.kbds ? [[...action.kbds].sort().join("+")] : [],
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("gives every action a label and a group", () => {
    for (const action of actionsOf(open)) {
      expect(action.label.trim()).not.toBe("");
      expect(action.group).toBeTruthy();
    }
  });

  it("gives the slow and paid work no key, so a stray key press never starts it", () => {
    for (const id of ["voice", "record", "render", "export", "review"])
      expect(find(open, id).kbds).toBeUndefined();
  });

  it("disables everything that needs a video when none is open", () => {
    const none = actionsOf({ ...open, hasVideo: false, steps: [] });
    const enabled = none.filter((action) => !action.disabled).map((action) => action.id);
    expect(enabled.sort()).toEqual(["newVideo", "palette", "shortcuts"]);
  });

  it("lets undo and redo follow the history", () => {
    expect(find({ ...open, canUndo: false }, "undo").disabled).toBe(true);
    expect(find({ ...open, canRedo: false }, "redo").disabled).toBe(true);
    expect(find(open, "undo").disabled).toBe(false);
    expect(find(open, "redo").disabled).toBe(false);
  });

  it("waits with undo, redo and the slow work while a job runs", () => {
    for (const id of ["undo", "redo", "voice", "render", "review", "newVideo"])
      expect(find({ ...open, busy: true }, id).disabled).toBe(true);
    expect(find({ ...open, busy: true }, "play").disabled).toBe(false);
  });

  it("names the steps the way the header does, and blocks render while the check finds problems", () => {
    expect(find(open, "voice").label).toBe("Generate AI voice");
    const blocked = stepsOf(
      { lines: [], rendered: 0, stale: false, problems: 1, nextPart: 0 },
      textsOf("en"),
    );
    expect(find({ ...open, steps: blocked }, "render").disabled).toBe(true);
  });

  it("offers the next scene to fix only when a scene needs it", () => {
    expect(find(open, "nextToFix").disabled).toBe(false);
    expect(find({ ...open, toFix: 0 }, "nextToFix").disabled).toBe(true);
  });

  it("names the switches after what they switch to", () => {
    expect(find(open, "switchPanel").label).toBe("Switch to Ask Claude");
    expect(find({ ...open, tab: "chat" }, "switchPanel").label).toBe("Switch to the Inspector");
    expect(find({ ...open, tall: true }, "shape").label).toBe("Show the 16:9 video");
  });

  it("lets only the palette's key work inside a field", () => {
    expect(
      actionsOf(open)
        .filter((action) => action.inFields)
        .map((action) => action.id),
    ).toEqual(["palette"]);
  });

  it("edits the selected scene by key, within its limits, and never while Claude works", () => {
    const at = (index: number) => ({ ...open, scene: { index, total: 3 } });
    expect(find(at(0), "moveSceneUp").disabled).toBe(true);
    expect(find(at(2), "moveSceneDown").disabled).toBe(true);
    expect(find(at(1), "duplicateScene").disabled).toBe(false);
    expect(find({ ...open, scene: { index: 0, total: 1 } }, "deleteScene").disabled).toBe(true);
    expect(find({ ...at(1), agentWorking: true }, "deleteScene").disabled).toBe(true);
    expect(find(open, "duplicateScene").disabled).toBe(true);
    // Its key works only on the scene's own card, never in a field.
    expect(find(at(1), "deleteScene")).toMatchObject({ kbds: ["backspace"], onScene: true });
    expect(find(at(1), "deleteScene").inFields).toBeUndefined();
  });
});

describe("the delete keys on a scene's own card", () => {
  const at = { index: 1, selected: 1, total: 3, agentWorking: false };

  it("are Backspace and Delete", () => {
    expect(["Backspace", "Delete", "d", "Enter"].map(isDeleteKey)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });

  it("delete the scene when it is the selected one", () => {
    expect(deletesFocusedScene(at)).toBe(true);
  });

  it("keep a scene that has the focus but is not selected", () => {
    expect(deletesFocusedScene({ ...at, selected: 2 })).toBe(false);
    expect(deletesFocusedScene({ ...at, selected: undefined })).toBe(false);
  });

  it("keep the last scene, and wait while Claude works", () => {
    expect(deletesFocusedScene({ index: 0, selected: 0, total: 1, agentWorking: false })).toBe(
      false,
    );
    expect(deletesFocusedScene({ ...at, agentWorking: true })).toBe(false);
  });
});

describe("keysOf", () => {
  it("gives a tooltip the same keys the action is bound to", () => {
    expect(keysOf("undo")).toEqual([...find(open, "undo").kbds!]);
    expect(keysOf("play")).toEqual(["space"]);
  });
});
