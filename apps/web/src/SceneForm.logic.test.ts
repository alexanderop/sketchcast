import { describe, expect, it } from "vite-plus/test";

import { showcase } from "./SceneForm.cases.ts";
import { setField } from "./domain/Draft.ts";
import {
  wordCountOf,
  addCut,
  addLine,
  addNode,
  addRow,
  addSketchStep,
  changeLineEnd,
  chooseVerdict,
  cutsOf,
  drawIn,
  filmedClip,
  lineRange,
  regionBetween,
  removeCut,
  removeLine,
  removeNode,
  removeSketchStep,
  renameNode,
  setCutFile,
  setCutText,
  setLineField,
  setNodeField,
  setText,
  toggleFocusLine,
  trimClip,
} from "./SceneForm.logic.ts";

const sketch = showcase.sketch;
const cuts = showcase.cuts;

describe("pictures of a cuts scene", () => {
  it("sets a text of a picture and drops it when emptied", () => {
    expect(cutsOf(setCutText(cuts, 1, "caption", "at last"))[1]).toMatchObject({
      caption: "at last",
    });
    expect(cutsOf(setCutText(cuts, 0, "tag", ""))[0]).not.toHaveProperty("tag");
  });

  it("swaps a picture's file, and a recording loses the zoom", () => {
    const zoomed = setField(cuts, "cuts", [
      { image: "shots/release.png", zoom: { x: 0, y: 0, w: 0.5, h: 0.5 }, caption: "old" },
    ]);
    expect(cutsOf(setCutFile(zoomed, 0, "clips/demo.webm"))[0]).toEqual({
      video: "clips/demo.webm",
      caption: "old",
    });
    expect(cutsOf(setCutFile(cuts, 1, "shots/release.png"))[1]).toMatchObject({
      image: "shots/release.png",
      on: "runs",
    });
    expect(cutsOf(setCutFile(cuts, 1, "shots/release.png"))[1]).not.toHaveProperty("video");
  });

  it("adds a picture with the first screenshot, and the one that moves up loses its word", () => {
    expect(cutsOf(addCut(cuts, ["a.png"])).at(-1)).toEqual({ image: "shots/a.png" });
    expect(cutsOf(removeCut(cuts, 0))).toEqual([{ video: "clips/demo.webm", caption: "it works" }]);
  });
});

describe("scene edits", () => {
  it("drops an optional text field when it is emptied, and keeps a required one", () => {
    expect(setText(showcase.statement, "kicker", "", true)).not.toHaveProperty("kicker");
    expect(setText(showcase.statement, "say", "")).toHaveProperty("say", "");
  });

  it("toggles a line kept bright, in order, and drops the list when it is empty", () => {
    expect(toggleFocusLine(showcase.code, 3)).toHaveProperty("focus", [1, 3]);
    expect(toggleFocusLine(showcase.code, 1)).not.toHaveProperty("focus");
  });

  it("keeps the verdict text when the verdict flips, and drops it for none", () => {
    expect(chooseVerdict(showcase.code, "no")).toHaveProperty("verdict", {
      ok: false,
      text: "an agent can call this",
    });
    expect(chooseVerdict(showcase.code, "none")).not.toHaveProperty("verdict");
    expect(chooseVerdict(showcase.keyword, "ok")).toHaveProperty("verdict", {
      ok: true,
      text: "say it in four words",
    });
  });

  it("draws a region only from a drag bigger than a click", () => {
    expect(regionBetween({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.9 })).toBeUndefined();
    expect(regionBetween({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.1 })).toEqual({
      x: 0.2,
      y: 0.1,
      w: 0.6,
      h: 0.5,
    });
  });

  it("trims a recording, and filmed footage keeps its sound from the start", () => {
    expect(trimClip(showcase.clip, 2.5)).toHaveProperty("from", 2.5);
    expect(trimClip({ ...showcase.clip, from: 2 }, 0)).not.toHaveProperty("from");
    const filmed = filmedClip({ ...showcase.clip, from: 3 });
    expect(filmed).toHaveProperty("sound", true);
    expect(filmed).not.toHaveProperty("from");
  });

  it("finds a line of code in a textarea", () => {
    expect(lineRange("ab\ncde\nf", 2)).toEqual([3, 6]);
  });
});

describe("diagram edits", () => {
  it("adds a node to a row and lets the last step draw it", () => {
    const next = addNode(sketch, 0);
    expect(next["rows"]).toEqual([[...sketch.rows[0]!, { id: "n3", text: "New" }]]);
    expect(next.steps?.at(-1)?.["show"]).toEqual(["page-agent", "agent", "n3"]);
  });

  it("adds a row with one node", () => {
    expect(addRow(sketch)["rows"]).toEqual([sketch.rows[0], [{ id: "n3", text: "New" }]]);
  });

  it("removes a node with its lines and everything that drew it", () => {
    const next = removeNode(sketch, "agent");
    expect(next["rows"]).toEqual([[{ id: "page", text: "Page" }]]);
    expect(next["lines"]).toEqual([]);
    expect(next.steps?.map((step) => step["show"])).toEqual([["page"], []]);
  });

  it("drops a row once its last node goes, in either row shape", () => {
    const rows = {
      ...sketch,
      rows: [{ nodes: [{ id: "a", text: "A" }] }, [{ id: "b", text: "B" }]],
    };
    expect(removeNode(rows, "a")["rows"]).toEqual([[{ id: "b", text: "B" }]]);
  });

  it("renames a node in its lines and steps, and refuses a taken or empty name", () => {
    const next = renameNode(sketch, "agent", "bot!");
    expect(next["lines"]).toEqual([{ from: "page", to: "bot", arrow: true, label: "tools" }]);
    expect(next.steps?.[1]?.["show"]).toEqual(["page-bot", "bot"]);
    expect(renameNode(sketch, "agent", "page")).toBe(sketch);
    expect(renameNode(sketch, "agent", "  ")).toBe(sketch);
  });

  it("sets and clears a node's fields", () => {
    const sub = setNodeField(sketch, "page", "sub", "the shop");
    expect(sub).toHaveProperty(["rows", 0, 0], { id: "page", text: "Page", sub: "the shop" });
    const unboxed = setNodeField(sketch, "agent", "box", false);
    expect(unboxed).toHaveProperty(["rows", 0, 1], { id: "agent", text: "Agent", accent: true });
  });

  it("adds a line between the first two nodes, drawn by the last step", () => {
    const next = addLine({ ...sketch, lines: [] });
    expect(next["lines"]).toEqual([{ from: "page", to: "agent" }]);
    expect(next.steps?.at(-1)?.["show"]).toEqual(["page-agent", "agent", "page-agent"]);
  });

  it("moves a line's end and redraws it under its new id", () => {
    const next = changeLineEnd(sketch, 0, "from", "agent");
    expect(next).toHaveProperty(["lines", 0, "from"], "agent");
    expect(next).toHaveProperty(["lines", 0, "to"], "agent");
    expect(next.steps?.[1]?.["show"]).toEqual(["agent-agent", "agent"]);
  });

  it("clears an emptied line label and removes a line with its drawing", () => {
    expect(setLineField(sketch, 0, "label", "")).not.toHaveProperty(["lines", 0, "label"]);
    const next = removeLine(sketch, 0);
    expect(next["lines"]).toEqual([]);
    expect(next.steps?.[1]?.["show"]).toEqual(["agent"]);
  });

  it("moves a node to the step that draws it", () => {
    expect(drawIn(sketch, 0, "agent").steps?.map((step) => step["show"])).toEqual([
      ["page", "agent"],
      ["page-agent"],
    ]);
  });

  it("adds a step, and a removed step hands what it drew to the one before", () => {
    expect(addSketchStep(sketch).steps?.at(-1)).toEqual({ show: [], say: "Say what appears now." });
    expect(removeSketchStep(sketch, 1).steps).toEqual([
      { say: "The page knows what it can do.", show: ["page", "page-agent", "agent"] },
    ]);
  });
});

describe("wordCountOf", () => {
  it("counts a sentence's words against the most it may have", () => {
    expect(wordCountOf("I try two tickets by hand.")).toMatchObject({
      over: false,
      text: "6 of 26 words",
    });
    expect(wordCountOf(Array.from({ length: 27 }, () => "word").join(" ")).over).toBe(true);
    expect(wordCountOf("").title).toContain("at most 26 words");
  });
});
