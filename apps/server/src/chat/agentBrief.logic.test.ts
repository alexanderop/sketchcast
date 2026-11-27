import { describe, expect, it } from "vite-plus/test";

import { claudeArgs, type ChatRequest } from "./agentBrief.logic.ts";

const request = (level: ChatRequest["level"]): ChatRequest => ({
  name: "demo",
  prompt: "Shorten it.",
  model: "sonnet",
  level,
});
const allowed = (level: ChatRequest["level"]) => {
  const args = claudeArgs(request(level), "http://127.0.0.1:1/mcp");
  return (args[args.indexOf("--allowedTools") + 1] ?? "").split(",");
};
const SLOW = "mcp__sketchcast__generate_voice";

describe("claudeArgs", () => {
  it("a run that may only look cannot edit files or start slow work", () => {
    const args = claudeArgs(request("look"), "http://127.0.0.1:1/mcp");
    expect(args[args.indexOf("--disallowedTools") + 1]).toBe("Edit,Write,NotebookEdit");
    expect(args).not.toContain("acceptEdits");
    expect(allowed("look")).not.toContain("Edit");
    expect(allowed("look")).not.toContain(SLOW);
    expect(allowed("look")).toContain("mcp__sketchcast__get_video");
  });

  it("a run that may edit can change the script but not start slow work", () => {
    expect(allowed("edit")).toContain("Edit");
    expect(allowed("edit")).toContain("mcp__sketchcast__undo_edit");
    expect(allowed("edit")).not.toContain(SLOW);
  });

  it("only a run that may spend can start slow work", () => {
    expect(allowed("spend")).toContain(SLOW);
    expect(allowed("spend")).toContain("mcp__sketchcast__render_video");
  });

  it("points the agent at the editor's own tools and nothing else", () => {
    const args = claudeArgs(request("edit"), "http://127.0.0.1:4184/mcp");
    expect(args).toContain("--strict-mcp-config");
    expect(JSON.parse(args[args.indexOf("--mcp-config") + 1] ?? "{}")).toEqual({
      mcpServers: { sketchcast: { type: "http", url: "http://127.0.0.1:4184/mcp" } },
    });
  });

  it("says in the request itself what the run may do, so a resumed conversation hears it", () => {
    const args = claudeArgs({ ...request("spend"), session: "s1" }, "http://127.0.0.1:1/mcp");
    expect(args[args.indexOf("-p") + 1]).toMatch(
      /^Shorten it\.\n\n\(This run may also start slow work/,
    );
  });

  it("keeps answers short unless the request asks for a brainstorm, and plain either way", () => {
    const args = claudeArgs(request("edit"), "http://127.0.0.1:1/mcp");
    const brief = args[args.indexOf("--append-system-prompt") + 1] ?? "";
    expect(brief).toContain("two or three short plain sentences");
    expect(brief).toMatch(/exception: when the request asks for a brainstorm, a brief or options/);
    expect(brief).toContain("no tables, no headings, no bold markers");
    expect(brief).toContain("videos/demo/brief.md");
  });

  it("resumes a conversation when there is one", () => {
    const args = claudeArgs({ ...request("edit"), session: "s1" }, "http://127.0.0.1:1/mcp");
    expect(args.slice(-2)).toEqual(["--resume", "s1"]);
  });
});
