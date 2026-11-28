import { describe, expect, it } from "vite-plus/test";

import { actionsOf } from "./actions.logic";
import { paletteGroupsOf, piecesOf, searchPalette, type PaletteInput } from "./Palette.logic.ts";

const input: PaletteInput = {
  parts: [
    {
      name: "The problem",
      scenes: [
        { type: "shot", say: "Here is the release page." },
        {
          type: "sketch",
          steps: [
            { say: "The store holds the state.", show: ["a"] },
            { say: "A message changes it.", show: ["b"] },
          ],
        },
      ],
    },
    { name: "Empty for now", scenes: [] },
    {
      name: "The fix",
      scenes: [
        {
          type: "blocks",
          steps: [
            { say: "First the old code.", show: [] },
            { say: "Then the new one.", show: [] },
          ],
        },
      ],
    },
  ],
  videos: ["showcase", "webmcp"],
  current: "showcase",
  busy: false,
  actions: actionsOf({
    hasVideo: true,
    busy: false,
    agentWorking: false,
    canUndo: false,
    canRedo: true,
    toFix: 0,
    tab: "edit",
    tall: false,
    steps: [],
  }),
};
const group = (id: string) => paletteGroupsOf(input).find((each) => each.id === id)!;

describe("paletteGroupsOf", () => {
  it("lists every scene with its number and kind, the sentence it says, and its part", () => {
    expect(group("scenes").items[0]).toMatchObject({
      label: "1 · Screenshot",
      description: "Here is the release page.",
      suffix: "The problem",
      run: { _tag: "Scene", index: 0 },
    });
  });

  it("joins the sentences of every step of a sketch or blocks scene, so any word finds it", () => {
    const [, sketch, blocks] = group("scenes").items;
    expect(sketch!.description).toBe("The store holds the state. A message changes it.");
    expect(blocks!.description).toBe("First the old code. Then the new one.");
  });

  it("counts scenes across parts, and a part goes to its first scene", () => {
    expect(group("scenes").items[2]).toMatchObject({ label: "3 · Blocks", suffix: "The fix" });
    expect(group("parts").items.map((item) => item.run)).toEqual([
      { _tag: "Scene", index: 0 },
      { _tag: "Scene", index: 2 },
      { _tag: "Scene", index: 2 },
    ]);
    expect(group("parts").items[1]!.disabled).toBe(true);
  });

  it("opens the other videos, not the one already open", () => {
    expect(group("videos").items.map((item) => [item.label, item.disabled])).toEqual([
      ["showcase", true],
      ["webmcp", false],
    ]);
  });

  it("shows actions that cannot run as disabled rather than hiding them, with their keys", () => {
    const undo = group("actions-Edit").items.find((item) => item.label === "Undo")!;
    expect(undo).toMatchObject({ disabled: true, kbds: ["meta", "z"] });
  });

  it("shows no key beside an action whose key works only on a scene's own card", () => {
    const remove = group("actions-Edit").items.find((item) => item.label === "Delete the scene");
    expect(remove).toBeDefined();
    expect(remove?.kbds).toBeUndefined();
    const copy = group("actions-Edit").items.find((item) => item.label === "Duplicate the scene");
    expect(copy?.kbds).toEqual(["meta", "d"]);
  });

  it("does not list itself", () => {
    const labels = paletteGroupsOf(input).flatMap((each) => each.items.map((item) => item.run));
    expect(labels).not.toContainEqual({ _tag: "Action", id: "palette" });
  });
});

describe("searchPalette", () => {
  const ids = (query: string) =>
    searchPalette(paletteGroupsOf(input), query).flatMap((each) =>
      each.items.map((row) => row.item.id),
    );

  it("lists everything while the search is empty", () => {
    expect(ids("  ")).toEqual(
      paletteGroupsOf(input).flatMap((each) => each.items.map((i) => i.id)),
    );
  });

  it("finds a scene by any word it says, its part or its label, ignoring case", () => {
    expect(ids("MESSAGE")).toEqual(["scene-1"]);
    expect(ids("the fix")).toEqual(["scene-2", "part-2"]);
    expect(ids("webmcp")).toEqual(["video-webmcp"]);
  });

  it("drops the groups with nothing left, and keeps their order", () => {
    expect(searchPalette(paletteGroupsOf(input), "undo").map((each) => each.id)).toEqual([
      "actions-Edit",
    ]);
    expect(searchPalette(paletteGroupsOf(input), "nothing like this")).toEqual([]);
  });

  it("marks every place the search matches", () => {
    expect(piecesOf("Then the new one", "the")).toEqual([
      { text: "The", mark: true },
      { text: "n ", mark: false },
      { text: "the", mark: true },
      { text: " new one", mark: false },
    ]);
    expect(piecesOf("Undo", "")).toEqual([{ text: "Undo", mark: false }]);
    expect(piecesOf("", "x")).toEqual([]);
  });
});
