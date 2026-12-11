import type { ChatModel, RunLevel } from "@sketchcast/contracts/state";

import { EDIT_TOOLS, LOOK_TOOLS, MCP_SERVER, SPEND_TOOLS } from "../mcp/editorTools.logic.ts";

// The chat runs the agent headless: nobody can answer a permission prompt, so a tool that would
// ask is refused. The owner works on his own machine and wants the agent to finish the job, so a
// run that may edit has every permission. The level still decides two things: a run that only
// looks cannot change a file, and only a run that may spend can start the slow work.
const LOOK = [
  "Read",
  "Glob",
  "Grep",
  "Skill",
  "WebSearch",
  "WebFetch",
  "Bash(pnpm video:*)",
  "Bash(agent-browser:*)",
  "Bash(gh:*)",
  ...LOOK_TOOLS,
];

// The script changes through edit_script and write_script only: the history takes them in turn
// with the owner's undo and saves, and shows each as Claude's. A direct write could land inside
// an undo and come back later as the owner's.
const SCRIPT_FILES = "Edit(videos/*/script.json)";

const permissionsFor = (level: RunLevel): ReadonlyArray<string> =>
  level === "look"
    ? [
        "--disallowedTools",
        // Nothing that changes a file or the script, by hand or through the editor's tools.
        ["Edit", "Write", "NotebookEdit", ...EDIT_TOOLS, ...SPEND_TOOLS].join(","),
        "--allowedTools",
        LOOK.join(","),
      ]
    : level === "edit"
      ? [
          "--dangerously-skip-permissions",
          "--disallowedTools",
          [SCRIPT_FILES, ...SPEND_TOOLS].join(","),
        ]
      : ["--dangerously-skip-permissions", "--disallowedTools", SCRIPT_FILES];

const levelBrief = (level: RunLevel) =>
  level === "look"
    ? "This run may only look. You cannot change any file: list what you would change and let the owner decide."
    : level === "edit"
      ? 'This run may change the script, but not start slow work: generate_voice, render_video, make_thumbnail and make_short are switched off. If the request needs one of them, do the rest and tell the owner to switch the run to "Edit and spend".'
      : "This run may also start slow work with generate_voice, render_video, make_thumbnail and make_short. Use them when the request calls for it, not by default.";

const briefFor = (
  name: string,
) => `You are working inside the sketchcast editor on the video "${name}". The owner types requests in a chat panel next to the preview.

- Change the video's script, videos/${name}/script.json, only with the sketchcast tools edit_script (swap a piece of text, like the Edit tool) and write_script (the whole file). Read the file as usual, but never write it with Edit, Write or a shell command: the owner may undo at the same moment, and only the tools take turns with him. Screenshots go in videos/${name}/shots/, and the brief from a brainstorm in videos/${name}/brief.md.
- After every edit run \`pnpm video ${name} check\` and fix what it reports before you answer.
- You may run \`pnpm video ${name} stills\` to look at the picture. Do not run \`voice\`, \`build\`, \`snapshot\` or \`render\` on the command line: the editor plays the video live, and slow work goes through the sketchcast tools.
- The sketchcast tools act on the editor the owner has open. get_video tells you what the check and the critic say. After you change a scene, call show_scene so he sees it.
- Every request ends with a line in brackets that says what this run may do. It changes from run to run, and the latest one counts.
- When he asks you to review or polish how the video looks, use the review-video skill.
- Do not touch apps/, packages/ or other videos unless the owner asks for exactly that.
- When the owner brings a new idea or topic for this video, use the new-video skill (.claude/skills/new-video/SKILL.md): propose three storylines first and wait for his pick before you write anything. When the request names a section of that skill, such as "Brainstorm mode", follow that section instead.
- If a request is unclear or would break a rule in CLAUDE.md, say so and suggest the closest thing that works.
- Answer in two or three short plain sentences: what you changed, and what he should look at.
- One exception: when the request asks for a brainstorm, a brief or options to pick from, follow the format and length the new-video skill gives for it.
- Either way, write plain text: the panel shows it as it is. Short lines, numbered lines for answers to pick from (the editor turns a numbered list at the very end of your answer into buttons), and no tables, no headings, no bold markers and no other Markdown.`;

export interface ChatRequest {
  readonly name: string;
  readonly prompt: string;
  readonly session?: string;
  readonly model: ChatModel;
  readonly level: RunLevel;
}

// The agent reaches the editor's tools over MCP, on the server it was started by.
const mcpConfig = (url: string) =>
  JSON.stringify({ mcpServers: { [MCP_SERVER]: { type: "http", url } } });

export const claudeArgs = (request: ChatRequest, mcpUrl: string): ReadonlyArray<string> => [
  "-p",
  // The level travels with the request, not the system prompt: a resumed conversation keeps
  // the system prompt it started with.
  `${request.prompt}\n\n(${levelBrief(request.level)})`,
  "--output-format",
  "stream-json",
  "--verbose",
  // Only this repo's settings: the owner's global plugins and hooks would add cost to every message.
  "--setting-sources",
  "project",
  "--strict-mcp-config",
  "--mcp-config",
  mcpConfig(mcpUrl),
  "--model",
  request.model,
  ...permissionsFor(request.level),
  "--append-system-prompt",
  briefFor(request.name),
  ...(request.session ? ["--resume", request.session] : []),
];
