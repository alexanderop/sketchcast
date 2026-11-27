import { describe, expect, it } from "vite-plus/test";

import { actionsOf, type ActionState } from "./actions.logic";
import { keyRows, ON_THE_PICTURE } from "./Shortcuts.logic";

const state: ActionState = {
  hasVideo: false,
  busy: false,
  agentWorking: false,
  canUndo: false,
  canRedo: false,
  toFix: 0,
  tab: "edit",
  tall: false,
  steps: [],
};

describe("the shortcut sheet", () => {
  it("lists every action that has keys, also the ones that cannot run right now", () => {
    const rows = keyRows(actionsOf(state));
    expect(rows.map((row) => row.does)).toContain("Play or pause");
    expect(rows.find((row) => row.id === "undo")?.kbds).toEqual(["meta", "z"]);
  });

  it("lists no action without keys", () => {
    expect(keyRows(actionsOf(state)).map((row) => row.id)).not.toContain("render");
  });

  it("explains each pointer action once", () => {
    const hows = ON_THE_PICTURE.map((row) => row.how);
    expect(new Set(hows).size).toBe(hows.length);
  });
});
