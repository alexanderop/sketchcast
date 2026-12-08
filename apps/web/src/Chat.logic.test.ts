import { describe, expect, it } from "vite-plus/test";

import { answersOf, changesLine, rowsOf, totalCost } from "./Chat.logic";

it("adds up the runs of a conversation and ignores messages without a cost", () => {
  expect(totalCost([{ cost: 0.25 }, {}, { cost: 0.5 }])).toBe(0.75);
  expect(totalCost([])).toBe(0);
});

describe("answersOf", () => {
  const question = "The hook decides who stays.\n\nWhich opening line?";

  it("turns a numbered list at the end into answers, the recommended one marked", () => {
    const answers = answersOf(
      `${question}\n1. Shared pain (Recommended): "If you're like me..."\n2. A number\n3. A demo\n\n`,
    );
    expect(answers).toEqual([
      {
        number: 1,
        label: 'Shared pain: "If you\'re like me..."',
        recommended: true,
        text: '1. Shared pain: "If you\'re like me..."',
      },
      { number: 2, label: "A number", recommended: false, text: "2. A number" },
      { number: 3, label: "A demo", recommended: false, text: "3. A demo" },
    ]);
  });

  it("keeps the reason of a recommendation in the label", () => {
    const [first, second] = answersOf(
      `${question}\n1. Vue beginners (recommended: the box picture lands hardest)\n2. React developers`,
    );
    expect(first).toMatchObject({
      label: "Vue beginners (the box picture lands hardest)",
      recommended: true,
    });
    expect(second?.recommended).toBe(false);
  });

  it("reads 1) and 1 - as list markers too", () => {
    const labels = (message: string) => answersOf(message).map((each) => each.label);
    expect(labels(`${question}\n1) Yes\n2) No`)).toEqual(["Yes", "No"]);
    expect(labels(`${question}\n1 - Yes\n2 - No`)).toEqual(["Yes", "No"]);
  });

  it("takes the last list when the story above it is numbered too", () => {
    const message = "1. The problem\n2. The fix\n\nWhich hook?\n\n1. A question\n\n2. A number";
    expect(answersOf(message).map((each) => each.number)).toEqual([1, 2]);
  });

  it("gives no answers when a line follows the list", () => {
    expect(answersOf(`${question}\n1. Yes\n2. No\nOr tell me your own.`)).toEqual([]);
  });

  it("gives no answers for a list in the middle, a single item, or a long list", () => {
    expect(answersOf("Steps:\n1. Install\n2. Run\n\nThat is all.")).toEqual([]);
    expect(answersOf(`${question}\n1. Yes`)).toEqual([]);
    const seven = [1, 2, 3, 4, 5, 6, 7].map((n) => `${n}. Option ${n}`).join("\n");
    expect(answersOf(`${question}\n${seven}`)).toEqual([]);
  });

  it("gives no answers for a list that is not counted from one in order", () => {
    expect(answersOf(`${question}\n2. Yes\n3. No`)).toEqual([]);
    expect(answersOf(`${question}\n1. Yes\n3. No`)).toEqual([]);
    expect(answersOf("Plain text, no list.")).toEqual([]);
  });
});

describe("the rows of an answer", () => {
  const said = (text: string) => ({ type: "text" as const, text });
  const did = (text: string) => ({ type: "tool" as const, text });
  const step = (text: string, going = false) => ({ type: "tool", text, going });

  it("is what the agent said when it used no tools", () => {
    expect(rowsOf([said("Hi"), { type: "note", text: "Stopped." }], false)).toEqual([
      said("Hi"),
      { type: "note", text: "Stopped." },
    ]);
    expect(rowsOf([], true)).toEqual([]);
  });

  it("shows a few steps one by one, the newest going while the run goes", () => {
    const parts = [said("Looking."), did("Read script.json"), did("List shots")];
    expect(rowsOf(parts, true)).toEqual([
      said("Looking."),
      step("Read script.json"),
      step("List shots", true),
    ]);
    expect(rowsOf(parts, false).at(-1)).toEqual(step("List shots"));
  });

  it("folds many steps into one row and keeps the newest in sight", () => {
    const parts = ["a", "b", "c", "d", "e", "f"].map(did);
    expect(rowsOf(parts, true)).toEqual([
      { type: "steps", steps: ["a", "b", "c", "d", "e"] },
      step("f", true),
    ]);
    expect(rowsOf(parts.slice(0, 4), true)).toHaveLength(4);
  });

  it("keeps steps split by text apart, and none is going once the agent speaks", () => {
    const parts = [...["a", "b", "c", "d", "e"].map(did), said("Found it."), did("Edit")];
    expect(rowsOf(parts, true)).toEqual([
      { type: "steps", steps: ["a", "b", "c", "d"] },
      step("e"),
      said("Found it."),
      step("Edit", true),
    ]);
    expect(rowsOf([did("Edit"), said("Done.")], true)).toEqual([step("Edit"), said("Done.")]);
  });
});

describe("changesLine", () => {
  it("names the fields of each scene a run changed, counting scenes from 1", () => {
    expect(
      changesLine([
        { scene: 1, path: "items[a].text", mark: "item:a", before: '"A"', after: '"B"' },
        { scene: 1, path: "items[a].x", mark: "item:a", before: "0.1", after: "0.2" },
        { scene: 3, path: "", after: '"code"' },
        { path: "title", before: '"A"', after: '"B"' },
      ]),
    ).toBe("Changed scene 2: items[a].text, items[a].x; scene 4: added; the video: title.");
  });

  it("says only that it changed when the change is not known field by field", () => {
    expect(changesLine([])).toBe("The script changed.");
  });
});
