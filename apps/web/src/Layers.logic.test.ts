import { describe, expect, it } from "vite-plus/test";

import type { SceneData } from "./domain/Draft.ts";
import { blocks, board, timing } from "./Layers.cases.ts";
import { firstSeenAt, layersOf, timingOf } from "./Layers.logic.ts";

const row = (scene: SceneData, id: string, time: number, picked?: string) => {
  const found = layersOf(scene, timing, time, picked).find((each) => each.id === id);
  if (found === undefined) throw new Error(`no row for ${id}`);
  return found;
};

describe("layersOf", () => {
  it("keeps the order of the script, with the kind, a few words and when each one is on", () => {
    expect(
      layersOf(board, timing, 11, undefined).map(({ id, sign, label, when }) => ({
        id,
        sign,
        label,
        when,
      })),
    ).toEqual([
      { id: "small", sign: "▭", label: "Draft", when: "from the start · swapped out: sentence 2" },
      {
        id: "big",
        sign: "▭",
        label: "Video",
        when: "swapped in: sentence 2 · leaves: sentence 3",
      },
      {
        id: "old",
        sign: "T",
        label: "one take",
        when: "from the start · swapped out: sentence 3",
      },
      { id: "new", sign: "T", label: "ten takes", when: "swapped in: sentence 3" },
    ]);
  });

  it("names the blocks of a blocks scene by their first line", () => {
    expect(
      layersOf(blocks, timing, 15, undefined).map(({ place, kind, label, when }) => ({
        place,
        kind,
        label,
        when,
      })),
    ).toEqual([
      { place: "block:old", kind: "code", label: "registerTool({", when: "from the start" },
      {
        place: "block:bad",
        kind: "verdict",
        label: "by hand",
        when: "pops in: sentence 1 · leaves: sentence 3",
      },
      { place: "block:new", kind: "code", label: "/** @tool */", when: "comes in: sentence 2" },
    ]);
  });

  it("says what is on the picture at the playhead", () => {
    const visible = (time: number) =>
      layersOf(board, timing, time, undefined).map((each) => each.visible);
    expect(visible(11)).toEqual([true, false, true, false]);
    // A thing counts once it can be made out, a quarter into its way in.
    expect(visible(14.1)).toEqual([true, false, true, false]);
    // The swap is under way: the one swapped in is there, the one going is still on its way out.
    expect(visible(14.3)).toEqual([true, true, true, false]);
    expect(visible(16)).toEqual([false, true, true, false]);
    // `big` is drawn away 1.4 s into the last sentence, which takes it 0.45 s.
    expect(visible(20)).toEqual([false, false, false, true]);
    // Outside the scene nothing of it is on the picture.
    expect(visible(30)).toEqual([false, false, false, false]);
  });

  it("shows a hidden thing just after its way in has finished", () => {
    const big = row(board, "big", 11).show;
    expect(big._tag).toBe("Seek");
    // The morph starts with the second sentence and takes 0.8 s.
    if (big._tag === "Seek") expect(big.time).toBeCloseTo(14.85);
    const fresh = row(board, "new", 11).show;
    // A push takes 0.55 s.
    if (fresh._tag === "Seek") expect(fresh.time).toBeCloseTo(18.6);
    expect(fresh._tag).toBe("Seek");
  });

  it("keeps the playhead for a thing already on the picture, and shows one gone at the start", () => {
    expect(row(board, "small", 11).show).toEqual({ _tag: "Here" });
    // The scene pushes in, so the start is a moment later than the scene's first second.
    const small = row(board, "small", 20).show;
    expect(small._tag).toBe("Seek");
    if (small._tag === "Seek") expect(small.time).toBeCloseTo(10.55);
    const old = row(blocks, "old", 30).show;
    expect(old._tag).toBe("Seek");
    if (old._tag === "Seek") expect(old.time).toBeCloseTo(10.05);
  });

  it("says why a thing that is never seen cannot be shown", () => {
    const flash: SceneData = {
      ...board,
      steps: [
        { say: "One." },
        {
          say: "Two.",
          moves: [
            { on: "small", do: "enter" },
            { on: "small", do: "leave" },
          ],
        },
      ],
    };
    expect(row(flash, "small", 11).show).toEqual({
      _tag: "Never",
      why: "It never shows: it goes out as soon as it comes in.",
    });
    expect(layersOf(board, undefined, 11, undefined)[1]).toMatchObject({
      visible: undefined,
      show: { _tag: "Never", why: "The picture is not built yet." },
    });
  });

  it("marks the thing that is picked, also by one of its fields", () => {
    expect(layersOf(board, timing, 11, "item:big:text").map((each) => each.picked)).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(layersOf(board, timing, 11, "block:big").some((each) => each.picked)).toBe(false);
  });

  it("ignores a swap with a thing the scene does not have", () => {
    const lost: SceneData = {
      ...board,
      steps: [{ say: "One.", moves: [{ on: "small", do: "swap", with: "gone" }] }],
    };
    expect(row(lost, "small", 11).when).toBe("from the start");
  });
});

describe("timingOf", () => {
  it("reads the sentence starts and the end of a scene from the program", () => {
    const program = {
      scenes: [
        { start: 0, duration: 4 },
        { start: 4, duration: 6 },
      ],
      clips: [
        { kind: "voice", start: 0.2, line: 0 },
        { kind: "voice", start: 4.1, line: 1 },
        { kind: "voice", start: 7, line: 2 },
      ],
    };
    const scenes: ReadonlyArray<SceneData> = [
      { type: "statement", say: "One." },
      { type: "canvas", steps: [{ say: "Two." }, { say: "Three." }] },
    ];
    expect(timingOf(program, scenes, 1)).toEqual({ starts: [4, 7], end: 10 });
    expect(timingOf(null, scenes, 1)).toBeUndefined();
  });
});

describe("firstSeenAt", () => {
  const times = { starts: [10, 14], end: 20 };
  const terminal = (moves: ReadonlyArray<object>) =>
    ({
      type: "blocks",
      blocks: [{ id: "t", block: "terminal", lines: ["$ ls", "a"] }],
      steps: [{ say: "One.", moves }, { say: "Two." }],
    }) as unknown as SceneData;

  it("moves past an empty first frame to the first revealed row", () => {
    const reveal = [
      { on: "t", do: "reveal" },
      { on: "t", do: "reveal", after: 1 },
    ];
    expect(firstSeenAt(terminal(reveal), times, 10.03)).toBeCloseTo(10.8);
  });

  it("stays when something can be seen, or when nothing ever is", () => {
    expect(firstSeenAt(terminal([]), times, 10.03)).toBeUndefined();
    const code = {
      type: "blocks",
      blocks: [{ id: "c", block: "code", code: "a" }],
      steps: [{ say: "One." }],
    } as unknown as SceneData;
    expect(firstSeenAt(code, times, 10.03)).toBeUndefined();
    expect(firstSeenAt({ type: "statement", text: "A", say: "A." }, times, 10)).toBeUndefined();
    expect(firstSeenAt(terminal([{ on: "t", do: "reveal" }]), undefined, 10)).toBeUndefined();
  });

  it("goes to the second a block that comes in later is seen", () => {
    const later = {
      type: "blocks",
      blocks: [{ id: "c", block: "code", code: "a" }],
      steps: [{ say: "One." }, { say: "Two.", moves: [{ on: "c", do: "enter" }] }],
    } as unknown as SceneData;
    expect(firstSeenAt(later, times, 10.03)).toBeGreaterThan(14);
  });
});
