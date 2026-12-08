import { describe, expect, it } from "vite-plus/test";

import { compact, diffScripts, editLine } from "./scriptDiff.logic.ts";

const video = (...parts: ReadonlyArray<ReadonlyArray<Record<string, unknown>>>) => ({
  title: "Demo",
  parts: parts.map((scenes, n) => ({ name: `Part ${n + 1}`, scenes })),
});

const statement = (text: string) => ({ type: "statement", say: "A sentence.", text });

const canvas = (
  items: ReadonlyArray<Record<string, unknown>>,
  moves: ReadonlyArray<unknown> = [],
) => ({
  type: "canvas",
  items,
  steps: [{ say: "One.", moves }],
});

const box = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  is: "rect",
  x: 0.1,
  y: 0.1,
  w: 0.2,
  h: 0.2,
  ...extra,
});

describe("diffScripts", () => {
  it("finds nothing between two equal scripts", () => {
    const script = video([statement("One"), statement("Two")]);
    expect(diffScripts(script, structuredClone(script))).toEqual([]);
  });

  it("names a field of a scene by its place across all parts, with the element that shows it", () => {
    const before = video([statement("One")], [statement("Two")]);
    const after = video([statement("One")], [statement("Three")]);
    expect(diffScripts(before, after)).toEqual([
      { scene: 1, path: "text", mark: "text", before: '"Two"', after: '"Three"' },
    ]);
  });

  it("names an item of a canvas by its id, wherever it stands in the list", () => {
    const before = video([canvas([box("a"), box("b", { text: "Old" })])]);
    const after = video([canvas([box("b", { text: "New" }), box("a")])]);
    expect(diffScripts(before, after)).toEqual([
      { scene: 0, path: "items[b].text", mark: "item:b", before: '"Old"', after: '"New"' },
    ]);
  });

  it("reports an item added and one removed, each with its mark", () => {
    const before = video([canvas([box("a"), box("gone")])]);
    const after = video([canvas([box("a"), box("new")])]);
    const edits = diffScripts(before, after);
    expect(
      edits.map((edit) => [
        edit.path,
        edit.mark,
        edit.before === undefined,
        edit.after === undefined,
      ]),
    ).toEqual([
      ["items[new]", "item:new", true, false],
      ["items[gone]", "item:gone", false, true],
    ]);
  });

  it("marks a move by the thing it acts on: an item of a canvas, a block otherwise", () => {
    const move = { on: "a", do: "move", place: { x: 0.5 } };
    const before = video([canvas([box("a")], [move])]);
    const after = video([canvas([box("a")], [{ ...move, place: { x: 0.7 } }])]);
    expect(diffScripts(before, after)).toEqual([
      {
        scene: 0,
        path: "steps[0].moves[0].place.x",
        mark: "item:a",
        before: "0.5",
        after: "0.7",
      },
    ]);
    const blocks = (code: string) => ({
      type: "blocks",
      blocks: [{ id: "c", kind: "code", code: "x" }],
      steps: [{ say: "One.", moves: [{ on: "c", do: "morph", to: code }] }],
    });
    expect(diffScripts(video([blocks("y")]), video([blocks("z")]))[0]?.mark).toBe("block:c");
  });

  it("gives a sentence no mark, since nothing on the picture shows it", () => {
    const before = video([statement("One")]);
    const after = video([{ ...statement("One"), say: "Another sentence." }]);
    expect(diffScripts(before, after)).toEqual([
      { scene: 0, path: "say", before: '"A sentence."', after: '"Another sentence."' },
    ]);
  });

  it("matches the scenes after an added one to their old selves", () => {
    const before = video([statement("One"), statement("Two")]);
    const after = video([statement("One"), statement("New"), statement("Two")]);
    expect(diffScripts(before, after)).toEqual([{ scene: 1, path: "", after: '"statement"' }]);
  });

  it("reports a scene that became another type as one change", () => {
    const before = video([statement("One")]);
    const after = video([{ type: "keyword", say: "A sentence.", word: "ref" }]);
    expect(diffScripts(before, after)).toEqual([
      { scene: 0, path: "", before: '"statement"', after: '"keyword"' },
    ]);
  });

  it("reports a field of the whole video and a part's name without a scene", () => {
    const before = video([statement("One")]);
    const after = { ...video([statement("One")]), title: "Better" };
    after.parts = [{ ...after.parts[0]!, name: "Start" }];
    expect(diffScripts(before, after)).toEqual([
      { path: "title", before: '"Demo"', after: '"Better"' },
      { path: "parts[0].name", before: '"Part 1"', after: '"Start"' },
    ]);
  });

  it("keeps a list of plain values, such as highlighted lines, as one field", () => {
    const blocks = (lines: ReadonlyArray<number>) => ({
      type: "blocks",
      blocks: [{ id: "c", kind: "code", code: "x" }],
      steps: [{ say: "One.", moves: [{ on: "c", do: "highlight", lines }] }],
    });
    expect(diffScripts(video([blocks([1])]), video([blocks([1, 2])]))).toEqual([
      {
        scene: 0,
        path: "steps[0].moves[0].lines",
        mark: "block:c",
        before: "[1]",
        after: "[1,2]",
      },
    ]);
  });
});

describe("compact and editLine", () => {
  it("cuts a long value short", () => {
    expect(compact("x".repeat(100))).toHaveLength(48);
    expect(compact("x".repeat(100)).endsWith("…")).toBe(true);
  });

  it("says where, what and from what to what, counting scenes from 1", () => {
    expect(editLine({ scene: 1, path: "text", before: '"A"', after: '"B"' })).toBe(
      'scene 2 text: "A" → "B"',
    );
    expect(editLine({ path: "title", after: '"T"' })).toBe('video title: added "T"');
    expect(editLine({ scene: 0, path: "", before: '"code"' })).toBe('scene 1: removed "code"');
  });
});
