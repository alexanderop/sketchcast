import { describe, expect, it } from "vite-plus/test";

import type { DraftPart } from "./domain/Draft.ts";
import type { LineState, SceneState, VoiceSource } from "./domain/State.ts";
import { partViews } from "./Editor.logic.ts";
import {
  dropBefore,
  dropSecond,
  fittedScale,
  followScroll,
  itemsRow,
  movesScene,
  partBlocks,
  partOfScene,
  soundNameOf,
  stampOf,
  ticksOf,
  zoomedIn,
  zoomedOut,
} from "./Timeline.logic.ts";

const scene = (text: string) => ({ type: "statement", text, say: text });
const line = (index: number, part: number, source: VoiceSource): LineState => ({
  index,
  part,
  scene: index,
  say: `Sentence ${index}.`,
  source,
  seconds: 4,
  start: index * 4,
  hasAi: source === "ai",
  hasRecorded: source === "recorded",
});
// Every scene of the state is four seconds long.
const timesOf = (count: number): SceneState[] =>
  Array.from({ length: count }, (_, index) => ({
    type: "statement",
    start: index * 4,
    seconds: 4,
  }));

describe("partBlocks", () => {
  it("spans each part from its first scene to the end of its last", () => {
    const parts: DraftPart[] = [
      { name: "What we build", scenes: [scene("a"), scene("b")] },
      { name: "Step by step", scenes: [scene("c"), scene("d"), scene("e")] },
    ];
    const lines = [
      line(0, 0, "recorded"),
      line(1, 0, "recorded"),
      line(2, 1, "recorded"),
      line(3, 1, "ai"),
      line(4, 1, "ai"),
    ];

    expect(partBlocks(partViews(parts, lines), timesOf(5))).toEqual([
      {
        index: 0,
        name: "What we build",
        first: 0,
        scenes: 2,
        start: 0,
        end: 8,
        recorded: 2,
        total: 2,
      },
      {
        index: 1,
        name: "Step by step",
        first: 2,
        scenes: 3,
        start: 8,
        end: 20,
        recorded: 1,
        total: 3,
      },
    ]);
  });

  it("gives a part without scenes no length, where the part before it ends", () => {
    const parts: DraftPart[] = [
      { name: "One", scenes: [scene("a")] },
      { name: "Empty", scenes: [] },
      { name: "Two", scenes: [scene("b")] },
    ];
    const blocks = partBlocks(partViews(parts, [line(0, 0, "ai"), line(1, 2, "ai")]), timesOf(2));

    expect(blocks[1]).toMatchObject({ start: 4, end: 4, scenes: 0, total: 0 });
    expect(blocks[2]).toMatchObject({ start: 4, end: 8 });
  });

  it("counts nothing recorded for a part that has no voice yet", () => {
    const parts: DraftPart[] = [{ name: "Draft", scenes: [scene("a"), scene("b")] }];
    const [block] = partBlocks(
      partViews(parts, [line(0, 0, "none"), line(1, 0, "none")]),
      timesOf(2),
    );

    expect(block).toMatchObject({ recorded: 0, total: 2 });
  });

  it("takes the times from the built program when there is one", () => {
    const parts: DraftPart[] = [
      { name: "One", scenes: [scene("a")] },
      { name: "Two", scenes: [scene("b")] },
    ];
    const program = {
      scenes: [
        { start: 0, duration: 2.5, type: "statement" },
        { start: 2.5, duration: 6, type: "statement" },
      ],
    };

    const blocks = partBlocks(partViews(parts, []), timesOf(2), program);

    expect(blocks.map(({ start, end }) => [start, end])).toEqual([
      [0, 2.5],
      [2.5, 8.5],
    ]);
  });
});

describe("partOfScene", () => {
  const parts: DraftPart[] = [
    { name: "One", scenes: [scene("a"), scene("b")] },
    { name: "Empty", scenes: [] },
    { name: "Two", scenes: [scene("c")] },
  ];
  const blocks = partBlocks(partViews(parts, []), timesOf(3));

  it("finds the part that holds the scene, never an empty one", () => {
    expect(partOfScene(blocks, 1)).toBe(0);
    expect(partOfScene(blocks, 2)).toBe(2);
  });

  it("finds nothing while no scene is selected", () => {
    expect(partOfScene(blocks, undefined)).toBeUndefined();
  });
});

describe("zoom", () => {
  it("steps by a third and stays between 6 and 80 pixels a second", () => {
    expect(zoomedIn(22)).toBe(30);
    expect(zoomedOut(22)).toBe(16);
    expect(zoomedIn(70)).toBe(80);
    expect(zoomedOut(7)).toBe(6);
  });

  it("fits the whole video into the scroller, with a margin", () => {
    expect(fittedScale(500, 12)).toBe(38);
    expect(fittedScale(900, 0)).toBe(80);
    expect(fittedScale(300, 600)).toBe(6);
  });
});

describe("the ruler", () => {
  it("marks seconds further apart as it zooms out", () => {
    expect(ticksOf(60, 3)).toEqual([0, 1, 2, 3]);
    expect(ticksOf(22, 12)).toEqual([0, 5, 10]);
    expect(ticksOf(6, 25)).toEqual([0, 10, 20]);
  });

  it("writes minutes and seconds", () => {
    expect(stampOf(0)).toBe("0:00");
    expect(stampOf(75.4)).toBe("1:15");
  });

  it("names a sound effect by its file", () => {
    expect(soundNameOf("sounds/key-tick.mp3")).toBe("key tick");
  });
});

describe("dragging a scene", () => {
  const scenes = [
    { start: 0, duration: 4 },
    { start: 4, duration: 4 },
    { start: 8, duration: 4 },
  ];

  it("lands before the first scene whose middle is right of the pointer", () => {
    expect(dropBefore(scenes, 1)).toBe(0);
    expect(dropBefore(scenes, 7)).toBe(2);
    expect(dropBefore(scenes, 11)).toBe(3);
    expect(dropSecond(scenes, 2)).toBe(8);
    expect(dropSecond(scenes, 3)).toBe(12);
    expect(dropSecond([], 0)).toBeUndefined();
  });

  it("changes nothing when dropped next to itself", () => {
    expect(movesScene(1, 1)).toBe(false);
    expect(movesScene(1, 2)).toBe(false);
    expect(movesScene(1, 0)).toBe(true);
    expect(movesScene(1, 3)).toBe(true);
  });
});

describe("followScroll", () => {
  it("leaves the view while the playhead is in it", () => {
    expect(followScroll({ x: 300, scrollLeft: 0, width: 800, playing: true })).toBeUndefined();
  });

  it("turns a page while playing and puts a seek a third in", () => {
    expect(followScroll({ x: 790, scrollLeft: 0, width: 800, playing: true })).toBe(750);
    expect(followScroll({ x: 1500, scrollLeft: 0, width: 900, playing: false })).toBe(1200);
    expect(followScroll({ x: 10, scrollLeft: 500, width: 900, playing: false })).toBe(0);
  });
});

describe("itemsRow", () => {
  it("has no height without things, and one row folded", () => {
    expect(itemsRow(undefined, true, 16)).toBe("0px");
    expect(itemsRow(6, false, 16)).toBe("20px");
  });

  it("keeps every bar in sight up to four, and grows to all of them", () => {
    expect(itemsRow(3, true, 16)).toBe("minmax(clamp(20px, 100cqh - 186px, 54px), 54px)");
    expect(itemsRow(6, true, 16)).toBe("minmax(clamp(20px, 100cqh - 186px, 70px), 102px)");
  });
});
