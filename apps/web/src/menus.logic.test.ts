import { describe, expect, it } from "vite-plus/test";

import { SCENE_KEYS } from "./actions.logic";
import { partMenu, sceneMenu, voiceMenu, type Menu, type MenuItem } from "./menus.logic";
import { KINDS } from "./scenes";

const parts = [
  { first: 0, scenes: [{}, {}] },
  { first: 2, scenes: [{}] },
];
const statement = { type: "statement", text: "Signals.", say: "Signals are back." };
const code = { type: "code", code: "const a = 1", say: "Here is the code." };
const sceneInput = {
  index: 1,
  scene: code,
  parts,
  notes: 0,
  busy: false,
  agentWorking: false,
};

const items = (menu: Menu) => menu.flat();
const find = (menu: Menu, label: string): MenuItem | undefined =>
  items(menu).find((item) => item.label === label);
const labels = (menu: Menu) => items(menu).map((item) => item.label);

describe("sceneMenu", () => {
  it("names the scene by its number and kind", () => {
    expect(sceneMenu(sceneInput)[0]).toEqual([{ label: "2 · Code", type: "label" }]);
  });

  it("does not move the first scene up or the last one down", () => {
    const first = sceneMenu({ ...sceneInput, index: 0 });
    expect(find(first, "Move up")?.disabled).toBe(true);
    expect(find(first, "Move down")?.disabled).toBe(false);
    const last = sceneMenu({ ...sceneInput, index: 2 });
    expect(find(last, "Move up")?.disabled).toBe(false);
    expect(find(last, "Move down")?.disabled).toBe(true);
  });

  it("does not delete the only scene of a video", () => {
    const only = sceneMenu({ ...sceneInput, index: 0, parts: [{ first: 0, scenes: [{}] }] });
    expect(find(only, "Delete")?.disabled).toBe(true);
    expect(find(sceneMenu(sceneInput), "Delete")).toMatchObject({
      disabled: false,
      destructive: true,
      does: { _tag: "RemoveScene", scene: 1 },
    });
  });

  it("shows the keys of the shortcuts that do the same", () => {
    const menu = sceneMenu(sceneInput);
    expect(find(menu, "Duplicate")?.kbds).toBe(SCENE_KEYS.duplicateScene);
    expect(find(menu, "Delete")?.kbds).toBe(SCENE_KEYS.deleteScene);
    expect(find(menu, "Move up")?.kbds).toBe(SCENE_KEYS.moveSceneUp);
  });

  it("adds a scene of any kind right after or right before it, inside its part", () => {
    const menu = sceneMenu({ ...sceneInput, index: 2 });
    const after = find(menu, "Add a scene after")!.children!;
    expect(after.map((item) => item.label)).toEqual(KINDS.map((kind) => kind.label));
    expect(after[1]!.does).toEqual({ _tag: "AddScene", part: 1, at: 1, kind: 1 });
    expect(find(menu, "Add a scene before")!.children![0]!.does).toEqual({
      _tag: "AddScene",
      part: 1,
      at: 0,
      kind: 0,
    });
  });

  it("offers to find a source only for a typed claim", () => {
    expect(labels(sceneMenu(sceneInput))).not.toContain("Find a source");
    expect(labels(sceneMenu({ ...sceneInput, scene: statement }))).toContain("Find a source");
    expect(
      labels(sceneMenu({ ...sceneInput, scene: { ...statement, type: "keyword" } })),
    ).toContain("Find a source");
  });

  it("lets Claude fix problems only when the check or the critic says something", () => {
    expect(find(sceneMenu(sceneInput), "Fix problems")?.disabled).toBe(true);
    expect(find(sceneMenu({ ...sceneInput, notes: 2 }), "Fix problems")?.disabled).toBe(false);
  });

  it("asks Claude nothing while it works or a job runs", () => {
    for (const state of [{ busy: true }, { agentWorking: true }]) {
      const menu = sceneMenu({ ...sceneInput, ...state, notes: 1 });
      for (const label of ["Rewrite", "Shorten", "Fix problems"])
        expect(find(menu, label)?.disabled).toBe(true);
    }
    expect(find(sceneMenu(sceneInput), "Rewrite")?.disabled).toBe(false);
  });

  it("plays from the scene only on the timeline", () => {
    expect(labels(sceneMenu(sceneInput))).not.toContain("Play from here");
    expect(find(sceneMenu({ ...sceneInput, playable: true }), "Play from here")?.does).toEqual({
      _tag: "PlayFrom",
      scene: 1,
    });
  });
});

describe("partMenu", () => {
  const partInput = { index: 1, name: "The fix", scenes: 4, parts: 3, playing: false, busy: false };

  it("names the scenes that go with a deleted part", () => {
    expect(labels(partMenu(partInput))).toContain("Delete the part and its 4 scenes");
    expect(labels(partMenu({ ...partInput, scenes: 1 }))).toContain(
      "Delete the part and its scene",
    );
    expect(labels(partMenu({ ...partInput, scenes: 0 }))).toContain("Delete the part");
  });

  it("keeps the last part", () => {
    expect(find(partMenu({ ...partInput, parts: 1, scenes: 0 }), "Delete the part")?.disabled).toBe(
      true,
    );
  });

  it("says Stop while the part plays, and waits for a job to listen or record", () => {
    expect(labels(partMenu({ ...partInput, playing: true }))).toContain("Stop");
    const busy = partMenu({ ...partInput, busy: true });
    expect(find(busy, "Listen")?.disabled).toBe(true);
    expect(find(busy, "Record this part")?.disabled).toBe(true);
  });

  it("adds a scene at the end of the part, and a part after it", () => {
    const menu = partMenu(partInput);
    expect(find(menu, "Add a scene at the end")!.children![0]!.does).toEqual({
      _tag: "AddScene",
      part: 1,
      at: 4,
      kind: 0,
    });
    expect(find(menu, "Add a part after")?.does).toEqual({ _tag: "AddPart", after: 1 });
  });
});

describe("voiceMenu", () => {
  const line = { index: 3, source: "ai" as const, hasAi: true, hasRecorded: false };

  it("offers only the versions that exist", () => {
    expect(labels(voiceMenu({ line, auditioning: "", busy: false }))).toEqual([
      "Sentence 4",
      "Play the AI draft",
    ]);
  });

  it("offers the version not in use, and deleting your recording", () => {
    const both = { ...line, source: "recorded" as const, hasRecorded: true };
    expect(labels(voiceMenu({ line: both, auditioning: "", busy: false }))).toEqual([
      "Sentence 4",
      "Play your recording",
      "Play the AI draft",
      "Use the AI draft",
      "Delete your recording",
    ]);
    const drafted = voiceMenu({ line: { ...both, source: "ai" }, auditioning: "", busy: false });
    expect(labels(drafted)).toContain("Use your recording");
    expect(labels(drafted)).not.toContain("Use the AI draft");
  });

  it("waits for a job to change the voice, and says Stop while a version plays", () => {
    const both = { ...line, hasRecorded: true };
    const busy = voiceMenu({ line: both, auditioning: "recorded", busy: true });
    expect(find(busy, "Use your recording")?.disabled).toBe(true);
    expect(find(busy, "Delete your recording")?.disabled).toBe(true);
    expect(labels(busy)).toContain("Stop playing");
  });
});
