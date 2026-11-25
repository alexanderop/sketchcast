import type { ChatModel } from "@sketchcast/contracts/state";

// What the agent may do without asking: read and edit files, check the script, take screenshots,
// and look things up, because a video has to rest on real sources.
const TOOLS =
  "Read,Edit,Write,Glob,Grep,Skill,WebSearch,WebFetch,Bash(pnpm video:*),Bash(agent-browser:*),Bash(gh:*)";

// A review only looks. It cannot edit a file, whatever it is asked: the owner decides what gets fixed.
const REVIEW_TOOLS = "Read,Glob,Grep,Skill,Bash(pnpm video:*)";

const briefFor = (
  name: string,
) => `You are working inside the sketchcast editor on the video "${name}". The owner types requests in a chat panel next to the preview.

- Change the video by editing videos/${name}/script.json. Screenshots go in videos/${name}/shots/.
- After every edit run \`pnpm video ${name} check\` and fix what it reports before you answer.
- You may run \`pnpm video ${name} stills\` to look at the picture. Do not run \`voice\`, \`build\`, \`snapshot\` or \`render\`: the editor makes the voice and plays the video live.
- When he asks you to review or polish how the video looks, use the review-video skill.
- Do not touch apps/, packages/ or other videos unless the owner asks for exactly that.
- When the owner brings a new idea or topic for this video, use the new-video skill (.claude/skills/new-video/SKILL.md): propose three storylines first and wait for his pick before you write anything.
- If a request is unclear or would break a rule in CLAUDE.md, say so and suggest the closest thing that works.
- Answer in two or three short plain sentences: what you changed, and what he should look at. No tables, no headings.`;

export interface ChatRequest {
  readonly name: string;
  readonly prompt: string;
  readonly session?: string;
  readonly model: ChatModel;
  readonly review?: boolean;
}

export const claudeArgs = (request: ChatRequest): ReadonlyArray<string> => [
  "-p",
  request.prompt,
  "--output-format",
  "stream-json",
  "--verbose",
  // Only this repo's settings: the owner's global plugins and hooks would add cost to every message.
  "--setting-sources",
  "project",
  "--strict-mcp-config",
  "--model",
  request.model,
  ...(request.review
    ? ["--allowedTools", REVIEW_TOOLS, "--disallowedTools", "Edit,Write,NotebookEdit"]
    : ["--permission-mode", "acceptEdits", "--allowedTools", TOOLS]),
  "--append-system-prompt",
  briefFor(request.name),
  ...(request.session ? ["--resume", request.session] : []),
];
