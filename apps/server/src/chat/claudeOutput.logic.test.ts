import { describe, expect, it } from "vite-plus/test";

import { describeTool, eventsOfLine, firstReportOf } from "./claudeOutput.logic.ts";

const ROOT = "/repo";
const line = (message: unknown) => JSON.stringify(message);

describe("eventsOfLine", () => {
  it.each([
    {
      name: "the init message starts the session",
      message: { type: "system", subtype: "init", session_id: "s1", model: "opus" },
      events: [{ type: "start", session: "s1", model: "opus" }],
    },
    {
      name: "text and tool use come out in order, and blank text is dropped",
      message: {
        type: "assistant",
        message: {
          content: [
            { type: "text", text: "Looking." },
            { type: "text", text: "  " },
            { type: "thinking", thinking: "..." },
            { type: "tool_use", name: "Read", input: { file_path: "/repo/videos/a/script.json" } },
          ],
        },
      },
      events: [
        { type: "text", text: "Looking." },
        { type: "tool", text: "Read videos/a/script.json" },
      ],
    },
    {
      name: "the result carries the cost and whether it failed",
      message: { type: "result", session_id: "s1", total_cost_usd: 0.12, is_error: true },
      events: [{ type: "done", session: "s1", cost: 0.12, failed: true }],
    },
    {
      name: "a result without cost counts as free and successful",
      message: { type: "result", session_id: "s1" },
      events: [{ type: "done", session: "s1", cost: 0, failed: false }],
    },
    { name: "an unknown message gives nothing", message: { type: "user" }, events: [] },
    {
      name: "the CLI looking a tool up is not reported",
      message: {
        type: "assistant",
        message: { content: [{ type: "tool_use", name: "ToolSearch", input: { query: "x" } }] },
      },
      events: [],
    },
  ])("$name", ({ message, events }) => {
    expect(eventsOfLine(ROOT, line(message))).toEqual(events);
  });

  it("ignores a line that is not JSON", () => {
    expect(eventsOfLine(ROOT, "not json")).toEqual([]);
  });
});

describe("firstReportOf", () => {
  it("reports a tool once when the CLI repeats its message, and a second use again", () => {
    const seen = new Set<string>();
    const use = (id: string) => firstReportOf(seen, { type: "tool", text: "Read a.json", id });
    expect(use("t1")).toEqual([{ type: "tool", text: "Read a.json" }]);
    expect(use("t1")).toEqual([]);
    expect(use("t2")).toEqual([{ type: "tool", text: "Read a.json" }]);
  });
});

describe("describeTool", () => {
  it.each([
    { tool: "Edit", input: { file_path: "/repo/a.json" }, text: "Edited a.json" },
    { tool: "Bash", input: { command: "pnpm video x check" }, text: "Ran pnpm video x check" },
    { tool: "Grep", input: { pattern: "say" }, text: "Searched for say" },
    { tool: "WebSearch", input: {}, text: "WebSearch" },
    { tool: "mcp__sketchcast__generate_voice", input: {}, text: "Generated the AI voice" },
    {
      tool: "mcp__sketchcast__edit_script",
      input: { video: "x" },
      text: "Edited videos/x/script.json",
    },
  ])("$tool", ({ tool, input, text }) => {
    expect(describeTool(ROOT, tool, input)).toBe(text);
  });
});
