import { describe, expect, it } from "vite-plus/test";

import { actionsOf, type ActionState } from "./actions.logic";
import { filterSheet, keyRows, ON_THE_PICTURE, PICTURE_KEYS, sheetOf } from "./Shortcuts.logic";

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

  it("says that the delete key works on the scene's own card, not anywhere", () => {
    const rows = keyRows(actionsOf({ ...state, hasVideo: true, scene: { index: 1, total: 3 } }));
    expect(rows.find((row) => row.id === "deleteScene")).toEqual({
      id: "deleteScene",
      kbds: ["backspace"],
      does: "Delete the scene, from its card in the outline or the timeline",
    });
    expect(rows.find((row) => row.id === "undo")?.does).toBe("Undo");
  });

  it("lists no action without keys", () => {
    expect(keyRows(actionsOf(state)).map((row) => row.id)).not.toContain("render");
  });

  it("explains each pointer action once", () => {
    const hows = ON_THE_PICTURE.map((row) => row.how);
    expect(new Set(hows).size).toBe(hows.length);
  });

  it("names each key of the picture once", () => {
    const keys = PICTURE_KEYS.map((row) => row.kbds.join("+"));
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("meta+d");
  });

  describe("filtered", () => {
    const sheet = sheetOf(actionsOf(state));
    const does = (query: string) =>
      filterSheet(sheet, query).flatMap((group) => group.rows.map((row) => row.does));

    it("keeps every group while the filter is empty", () => {
      expect(filterSheet(sheet, "  ")).toBe(sheet);
    });

    it("finds a row by what it does, whatever the case", () => {
      expect(does("PLAY or")).toContain("Play or pause");
      expect(does("play or")).not.toContain("Undo");
    });

    it("finds a row by a key's name or its glyph", () => {
      expect(does("meta z")).toContain("Undo");
      expect(does("⌘ z")).toContain("Undo");
      expect(does("cmd z")).toContain("Undo");
    });

    it("finds a pointer row by how it is done", () => {
      expect(does("double-click")).toContain("Edit the text on the picture");
    });

    it("drops the groups that have nothing left, and says nothing for a word no row has", () => {
      const groups = filterSheet(sheet, "play or pause");
      expect(groups.every((group) => group.rows.length > 0)).toBe(true);
      expect(groups.map((group) => group.title)).not.toContain("On the picture");
      expect(filterSheet(sheet, "zzzqx")).toEqual([]);
    });
  });
});
