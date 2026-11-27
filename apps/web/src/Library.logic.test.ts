import { describe, expect, it } from "vite-plus/test";

import { summaryOf, videos } from "./Library.cases.ts";
import { countsOf, dayOf, kindOf, lengthOf, pathOf, shownOf, stepOf } from "./Library.logic.ts";

describe("the next step of a video", () => {
  it("is the first thing that is open, in the order of the path", () => {
    expect(stepOf(summaryOf("a", { problems: 1, voiced: false }))).toEqual({
      kind: "problems",
      label: "1 problem",
    });
    expect(stepOf(summaryOf("a", { problems: 3 })).label).toBe("3 problems");
    expect(stepOf(summaryOf("a", { voiced: false, recordedParts: 0 }))).toEqual({
      kind: "voice",
      label: "Make the voice",
    });
    expect(stepOf(summaryOf("a", { parts: 5, recordedParts: 3 }))).toEqual({
      kind: "record",
      label: "Record 3/5",
    });
    expect(stepOf(summaryOf("a", { rendered: false })).label).toBe("Render");
    expect(stepOf(summaryOf("a", { stale: true })).label).toBe("Render again");
    expect(stepOf(summaryOf("a"))).toEqual({ kind: "done", label: "Rendered" });
  });

  it("fills the path up to the open step", () => {
    expect(pathOf(summaryOf("a", { parts: 5, recordedParts: 3 }))).toEqual([
      "done",
      "done",
      "now",
      "todo",
    ]);
    expect(pathOf(summaryOf("a"))).toEqual(["done", "done", "done", "done"]);
    expect(pathOf(summaryOf("a", { problems: 1 }))[0]).toBe("now");
  });
});

describe("what a card says", () => {
  it("names the kind, the length and the day", () => {
    expect(kindOf(summaryOf("a", { style: "report" }))).toBe("Report");
    expect(kindOf(summaryOf("a", { recap: true }))).toBe("Recap");
    expect(lengthOf(154)).toBe("2:34");
    expect(lengthOf(5)).toBe("0:05");
    expect(dayOf(Date.UTC(2026, 10, 27, 12))).toBe("27 Nov");
    expect(dayOf(0)).toBe("");
  });
});

describe("filters and search", () => {
  it("counts what each filter keeps", () => {
    expect(countsOf(videos)).toEqual({
      all: 5,
      record: 2,
      render: 0,
      problems: 1,
      explainer: 3,
      tutorial: 1,
      report: 1,
    });
  });

  it("keeps the videos of a filter, the one edited last first", () => {
    expect(shownOf(videos, "record", "").map((video) => video.name)).toEqual(["riemann", "rust"]);
    expect(shownOf(videos, "all", "").at(-1)?.name).toBe("webmcp");
  });

  it("searches the title and the name, whatever the case", () => {
    expect(shownOf(videos, "all", " VUE ").map((video) => video.name)).toEqual(["elm", "vapor"]);
    expect(shownOf(videos, "all", "webmcp")).toHaveLength(1);
    expect(shownOf(videos, "tutorial", "vapor")).toEqual([]);
  });
});
