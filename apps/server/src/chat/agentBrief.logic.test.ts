import { describe, expect, it } from "vite-plus/test";

import { claudeArgs, type ChatRequest } from "./agentBrief.logic.ts";

const request = (level: ChatRequest["level"]): ChatRequest => ({
  name: "demo",
  prompt: "Shorten it.",
  model: "sonnet",
  level,
});
const argsFor = (level: ChatRequest["level"]) =>
  claudeArgs(request(level), "http://127.0.0.1:1/mcp");
const after = (args: ReadonlyArray<string>, flag: string) =>
  args.includes(flag) ? (args[args.indexOf(flag) + 1] ?? "").split(",") : [];
const SLOW = "mcp__sketchcast__generate_voice";

describe("claudeArgs", () => {
  it("a run that may only look cannot edit files or start slow work", () => {
    const args = argsFor("look");
    expect(after(args, "--disallowedTools")).toEqual(
      expect.arrayContaining(["Edit", "Write", "NotebookEdit", "mcp__sketchcast__undo_edit", SLOW]),
    );
    expect(args).not.toContain("--dangerously-skip-permissions");
    expect(after(args, "--allowedTools")).not.toContain("Edit");
    expect(after(args, "--allowedTools")).not.toContain(SLOW);
    expect(after(args, "--allowedTools")).toContain("mcp__sketchcast__get_video");
  });

  it("a run that only looks can still read its sources: the web, GitHub and the browser", () => {
    const allowed = after(argsFor("look"), "--allowedTools");
    expect(allowed).toEqual(
      expect.arrayContaining(["WebFetch", "WebSearch", "Bash(gh:*)", "Bash(agent-browser:*)"]),
    );
  });

  it("a run that may edit has every permission, except starting slow work", () => {
    const args = argsFor("edit");
    // Nobody can answer a prompt in a headless run, so nothing may ask.
    expect(args).toContain("--dangerously-skip-permissions");
    expect(args).not.toContain("--allowedTools");
    expect(after(args, "--disallowedTools")).toContain(SLOW);
    expect(after(args, "--disallowedTools")).toContain("mcp__sketchcast__render_video");
  });

  it("only a run that may spend can start slow work, and only writing the script by hand is refused", () => {
    const args = argsFor("spend");
    expect(args).toContain("--dangerously-skip-permissions");
    expect(after(args, "--disallowedTools")).toEqual(["Edit(videos/*/script.json)"]);
    expect(args).not.toContain("--allowedTools");
  });

  it("a run that may edit changes the script only through the editor's tools", () => {
    const args = argsFor("edit");
    expect(after(args, "--disallowedTools")).toContain("Edit(videos/*/script.json)");
    expect(after(args, "--disallowedTools")).not.toContain("mcp__sketchcast__edit_script");
    const brief = args[args.indexOf("--append-system-prompt") + 1] ?? "";
    expect(brief).toContain("only with the sketchcast tools edit_script");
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
    expect(brief).toContain("For brainstorms and briefs");
    expect(brief).toContain("docs/authoring.md");
    expect(brief).toContain("You choose the structure, narration, pace and visuals");
    expect(brief).not.toMatch(/new-video skill|three storylines/);
    expect(brief).toContain("no tables, no headings, no bold markers");
    expect(brief).toContain("videos/demo/brief.md");
  });

  it("resumes a conversation when there is one", () => {
    const args = claudeArgs({ ...request("edit"), session: "s1" }, "http://127.0.0.1:1/mcp");
    expect(args.slice(-2)).toEqual(["--resume", "s1"]);
  });
});
