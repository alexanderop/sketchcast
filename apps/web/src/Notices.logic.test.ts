import { describe, expect, it } from "vite-plus/test";

import { markedTitle } from "./Notices.logic.ts";

describe("the tab's title", () => {
  it("says how the job ended", () => {
    expect(markedTitle("sketchcast", "done")).toBe("✓ sketchcast");
    expect(markedTitle("sketchcast", "failed")).toBe("✗ sketchcast");
  });
});
