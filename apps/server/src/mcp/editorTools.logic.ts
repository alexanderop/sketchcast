import * as NodeUtil from "node:util";
import { decodeVideoSync } from "@sketchcast/contracts/video";
import type { ScriptEdit, VideoState } from "@sketchcast/contracts/state";

import { editLine } from "../history/scriptDiff.logic.ts";

// The names the agent's CLI gives the tools: `mcp__<server>__<tool>`.
export const MCP_SERVER = "sketchcast";
export const MCP_PATH = "/mcp";
const named = (tools: ReadonlyArray<string>) => tools.map((tool) => `mcp__${MCP_SERVER}__${tool}`);

export const LOOK_TOOLS = named(["get_video", "show_scene", "play_from"]);
export const EDIT_TOOLS = named([
  "edit_script",
  "write_script",
  "undo_edit",
  "redo_edit",
  "report_stage",
  "make_image",
]);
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

// What a tool that writes answers: whether it saved, was refused (nothing to do, or not
// allowed) or failed, and what it touched. Kept small: the agent reads every byte of it.
export interface Receipt {
  readonly status: "saved" | "refused" | "failed";
  readonly note: string;
  // Scenes counted from 1, and the things on the picture, as `item:a` or `block:b`.
  readonly scenes?: ReadonlyArray<number>;
  readonly ids?: ReadonlyArray<string>;
  // One line per changed field, before and after.
  readonly changes?: ReadonlyArray<string>;
  readonly files?: ReadonlyArray<string>;
}

const SHOWN = 12;

const unique = <A>(values: ReadonlyArray<A | undefined>) =>
  [...new Set(values)].filter((value): value is A => value !== undefined);

// A receipt for a change to the script: the scenes and things it touched, field by field.
export const editReceipt = (note: string, edits: ReadonlyArray<ScriptEdit>): Receipt => {
  const scenes = unique(
    edits.map((edit) => (edit.scene === undefined ? undefined : edit.scene + 1)),
  );
  const ids = unique(edits.map((edit) => edit.mark)).filter((mark) => mark.includes(":"));
  const lines = edits.slice(0, SHOWN).map(editLine);
  const more = edits.length - lines.length;
  return {
    status: "saved",
    note: edits.length ? note : `${note} Nothing in the script changed.`,
    ...(scenes.length ? { scenes } : {}),
    ...(ids.length ? { ids } : {}),
    ...(lines.length ? { changes: more > 0 ? [...lines, `…and ${more} more`] : lines } : {}),
  };
};

export const fileReceipt = (note: string, files: ReadonlyArray<string>): Receipt => ({
  status: "saved",
  note,
  files,
});

// A tool that could not do its work. Asking for something there is nothing to do for, like an
// undo with no step, is refused; anything else failed.
export const failedReceipt = (error: {
  readonly _tag: string;
  readonly message: string;
}): Receipt => ({
  status:
    error._tag === "NothingToRestore" || error._tag === "EditNotApplied" ? "refused" : "failed",
  note: error.message,
});

// edit_script: `old` swapped for `next` in the script's text, or how often `old` was found when
// that is not once (and `all` is not set).
export const replaced = (
  text: string,
  old: string,
  next: string,
  all: boolean,
): { readonly text: string } | { readonly found: number } => {
  const found = old === "" ? 0 : text.split(old).length - 1;
  if (found === 0 || (found > 1 && !all)) return { found };
  return { text: all ? text.replaceAll(old, () => next) : text.replace(old, () => next) };
};

// Run inside the same history transaction as the proposed edit.
export function protectedChange(before: string, after: string) {
  const read = (text: string) => decodeVideoSync(JSON.parse(text)).parts.flatMap((p) => p.scenes);
  try {
    const previous = read(before);
    const changed = read(after);
    const at = previous.findIndex((scene, i) => {
      const next = scene.sceneId ? changed.find((s) => s.sceneId === scene.sceneId) : changed[i];
      if (scene.approved) return !NodeUtil.isDeepStrictEqual(scene, next);
      return (
        scene.type === "canvas" &&
        scene.items.some(
          (item) =>
            item.locked &&
            (next?.type !== "canvas" ||
              !NodeUtil.isDeepStrictEqual(
                item,
                next.items.find((other) => other.id === item.id),
              )),
        )
      );
    });
    return at < 0 ? undefined : at + 1;
  } catch {
    // Malformed drafts are handled by the normal script decoder.
    return undefined;
  }
}
