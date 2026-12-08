import { describe, expect, it } from "vite-plus/test";

import type { DraftPart } from "./domain/Draft.ts";
import type { LineState, SceneState, VoiceSource } from "./domain/State.ts";
import { partViews } from "./Editor.logic.ts";
import {
  dropBefore,
  dropSecond,
  FIT,
  fittedScale,
  followScroll,
  minorTicksOf,
  moveKindIn,
  moveKindOf,
  sceneAt,
  scaleOf,
  snapOf,
  cutRoomOf,
  soundIconOf,
  soundMarkNameOf,
  soundMarksOf,
  spokenOf,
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
    expect(fittedScale(500, 12)).toBe(37);
    expect(fittedScale(900, 0)).toBe(80);
    expect(fittedScale(300, 600)).toBe(6);
  });

  it("follows the scroller while the zoom is fit, and keeps any other zoom", () => {
    expect(scaleOf(FIT, 500, 12)).toBe(37);
    expect(scaleOf(FIT, 1000, 12)).toBe(79);
    expect(scaleOf(30, 1000, 12)).toBe(30);
  });
});

describe("the moves row", () => {
  it("colours a move by what it does to its thing", () => {
    expect(moveKindOf("enter")).toBe("enter");
    expect(moveKindOf("pop")).toBe("enter");
    expect(moveKindOf("morph")).toBe("change");
    expect(moveKindOf("move")).toBe("change");
    expect(moveKindOf("swap")).toBe("swap");
    expect(moveKindOf("dim")).toBe("leave");
    expect(moveKindOf("fade out")).toBe("leave");
    expect(moveKindOf("draw out")).toBe("leave");
    expect(moveKindOf("bright")).toBe("change");
  });

  it("takes the kind from what the script's move does, not from the way it goes", () => {
    const scene = {
      type: "canvas",
      steps: [
        {
          say: "A.",
          moves: [
            { on: "a", do: "enter", how: "dissolve" },
            { on: "a", do: "swap", with: "b", how: "dissolve" },
            { on: "b", do: "leave", how: "fade" },
          ],
        },
      ],
    };
    expect(moveKindIn(scene, { step: 0, index: 0, does: "dissolve" })).toBe("enter");
    expect(moveKindIn(scene, { step: 0, index: 1, does: "dissolve" })).toBe("swap");
    expect(moveKindIn(scene, { step: 0, index: 2, does: "fade out" })).toBe("leave");
    expect(moveKindIn(undefined, { step: 0, index: 0, does: "draw out" })).toBe("leave");
  });

  const program = {
    clips: [
      { kind: "voice" as const, src: "a.mp3", start: 2, length: 1, volume: 1, rate: 1, line: 0 },
      { kind: "voice" as const, src: "b.mp3", start: 5, length: 1, volume: 1, rate: 2, line: 1 },
      { kind: "sound" as const, src: "pop.mp3", start: 5, length: 1, volume: 1, rate: 1 },
    ],
  };
  const lines = [
    {
      words: [
        { word: "One", at: 0 },
        { word: "two", at: 0.5 },
      ],
    },
    { words: [{ word: "Three", at: 1 }] },
  ];

  it("places every heard word at its second in the video, sooner in a faster clip", () => {
    expect(spokenOf(program, lines)).toEqual([
      { word: "One", at: 2 },
      { word: "two", at: 2.5 },
      { word: "Three", at: 5.5 },
    ]);
    expect(spokenOf(undefined, lines)).toEqual([]);
  });

  it("snaps to the nearest word in reach that the move may go to", () => {
    const words = spokenOf(program, lines);
    expect(snapOf(words, 2.4, { from: 0, until: 9, reach: 0.2 })?.word).toBe("two");
    expect(snapOf(words, 3.4, { from: 0, until: 9, reach: 0.2 })).toBeUndefined();
    expect(snapOf(words, 5.4, { from: 0, until: 5, reach: 0.2 })).toBeUndefined();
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

  it("names a sound effect by its file, and draws a sign for it", () => {
    expect(soundNameOf("sounds/key-tick.mp3")).toBe("key tick");
    expect(soundIconOf("sounds/key-press.mp3")).toBe("⌨");
    expect(soundIconOf("sounds/whoosh.mp3")).toBe("≋");
    expect(soundIconOf("sounds/pop.mp3")).toBe("●");
  });

  it("lets sounds that would cover each other share one mark that counts them", () => {
    const sounds = [
      { start: 0.1, src: "sounds/key-tick.mp3" },
      { start: 0, src: "sounds/key-tick.mp3" },
      { start: 0.3, src: "sounds/pop.mp3" },
      { start: 2, src: "sounds/whoosh.mp3" },
    ];
    const marks = soundMarksOf(sounds, 30);
    expect(marks.map((mark) => [mark.start, mark.srcs.length])).toEqual([
      [0, 3],
      [2, 1],
    ]);
    expect(marks.map(soundMarkNameOf)).toEqual(["3 sounds: key tick ×2, pop", "whoosh"]);
    // Zoomed in far enough, each has its own.
    expect(soundMarksOf(sounds, 200)).toHaveLength(4);
  });

  it("keeps room beside a cut for its transition's badge, or for the transition when longer", () => {
    expect(cutRoomOf("zoom", 0.4, 10)).toBe(22);
    expect(cutRoomOf("dissolve", 0.4, 10)).toBe(36);
    expect(cutRoomOf("zoom", 1, 100)).toBe(50);
  });

  it("marks the seconds between the labels, unless they would crowd", () => {
    expect(minorTicksOf(22, 6)).toEqual([1, 2, 3, 4, 6]);
    expect(minorTicksOf(60, 1)).toEqual([0.5]);
    expect(minorTicksOf(5, 20)).toEqual([]);
  });

  it("finds the scene a second belongs to", () => {
    const scenes = [
      { start: 0, duration: 4 },
      { start: 4, duration: 3 },
    ];
    expect(sceneAt(scenes, 3.9)).toBe(0);
    expect(sceneAt(scenes, 4)).toBe(1);
    expect(sceneAt(scenes, 9)).toBe(1);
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
    expect(itemsRow(3, true, 16)).toBe("minmax(clamp(20px, 100cqh - 190px, 54px), 54px)");
    expect(itemsRow(6, true, 16)).toBe("minmax(clamp(20px, 100cqh - 190px, 70px), 102px)");
  });
});
