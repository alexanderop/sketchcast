import type { VideoState } from "@sketchcast/contracts/state";

// The names the agent's CLI gives the tools: `mcp__<server>__<tool>`.
export const MCP_SERVER = "sketchcast";
export const MCP_PATH = "/mcp";
const named = (tools: ReadonlyArray<string>) => tools.map((tool) => `mcp__${MCP_SERVER}__${tool}`);

export const LOOK_TOOLS = named(["get_video", "show_scene", "play_from"]);
export const EDIT_TOOLS = named(["undo_edit", "redo_edit", "report_stage", "make_image"]);
// Work that takes minutes of this machine. The owner switches it on per run.
export const SPEND_TOOLS = named([
  "generate_voice",
  "render_video",
  "make_thumbnail",
  "make_short",
]);

const list = (title: string, items: ReadonlyArray<string>) =>
  items.length ? `${title}:\n${items.map((item) => `  - ${item}`).join("\n")}` : `${title}: none`;

// What the editor knows about a video, as text for the agent.
export const summaryOf = (state: VideoState) => {
  const withoutVoice = state.lines.filter((line) => line.source === "none").length;
  const recorded = state.lines.filter((line) => line.source === "recorded").length;
  let first = 1;
  const parts = state.video.parts.map((part) => {
    const last = first + part.scenes.length - 1;
    const line = `${part.name}: scenes ${first} to ${last}`;
    first = last + 1;
    return line;
  });
  return [
    `"${state.video.title}" (videos/${state.name}): ${state.scenes.length} scenes, ${state.lines.length} sentences, ${Math.round(state.total)} seconds.`,
    list("Parts", parts),
    list("The check", state.problems),
    list("The critic", state.advice),
    `Voice: ${recorded} sentences are the owner's recording, ${state.lines.length - recorded - withoutVoice} are the AI draft, ${withoutVoice} have none.`,
    state.rendered === 0
      ? "Not rendered yet."
      : state.stale
        ? "The render is out of date."
        : "The render is up to date.",
    `History: ${state.history.undo} change(s) can be undone, ${state.history.redo} redone.`,
  ].join("\n");
};
