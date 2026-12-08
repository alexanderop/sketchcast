import type { ScriptEdit } from "./domain/State.ts";

// What a conversation would have cost at API prices: the sum of its runs.
export const totalCost = (messages: ReadonlyArray<{ readonly cost?: number }>) =>
  messages.reduce((sum, message) => sum + (message.cost ?? 0), 0);

export interface Answer {
  readonly number: number;
  readonly label: string;
  readonly recommended: boolean;
  // What is sent when you pick it, so the conversation reads well later.
  readonly text: string;
}

const OPTION = /^\s*(\d+)\s*(?:[.)]|\s-)\s+(.+?)\s*$/;
// "(recommended)" alone, or "(recommended: why)", whose reason stays in the label.
const RECOMMENDED = /\(\s*recommended\b/i;
const unmark = (text: string) =>
  text
    .replace(/\s*\(\s*recommended\s*\)/i, "")
    .replace(/\(\s*recommended\s*[:,;.\u2013\u2014-]+\s*/i, "(");

/**
 * The answers to pick from when a message ends on a numbered list: two to six options numbered
 * from 1, each on its own line, with nothing after them but blank lines. "(recommended" marks one.
 */
export const answersOf = (message: string): ReadonlyArray<Answer> => {
  const options: Array<{ number: number; text: string }> = [];
  for (const line of message.split("\n").toReversed()) {
    if (!line.trim()) continue;
    const match = OPTION.exec(line);
    if (!match) break;
    options.unshift({ number: Number(match[1]), text: match[2] ?? "" });
  }
  // The choice is the last list counted from 1. A long list is not a choice.
  const list = options.slice(
    Math.max(
      0,
      options.findLastIndex((option) => option.number === 1),
    ),
  );
  if (list.length < 2 || list.length > 6) return [];
  if (list.some((option, at) => option.number !== at + 1)) return [];
  return list.map(({ number, text }) => {
    const label = unmark(text).replace(/\*\*/g, "").trim();
    return { number, label, recommended: RECOMMENDED.test(text), text: `${number}. ${label}` };
  });
};

interface Said {
  readonly type: "text" | "tool" | "note";
  readonly text: string;
}

// How an answer is drawn: what the agent said and noted, and what it did as steps.
// `going` marks the step the agent is doing right now. `Steps` folds earlier steps into one row.
export type Row =
  | { readonly type: "text" | "note"; readonly text: string }
  | { readonly type: "tool"; readonly text: string; readonly going: boolean }
  | { readonly type: "steps"; readonly steps: ReadonlyArray<string> };

// More steps in a row than this, and all but the newest fold into one row.
const SHOWN_STEPS = 4;

/**
 * The rows of one answer. Steps in a row stay apart up to four; from five on, all but the newest
 * fold into one row. While the answer is `running`, its last part, when it is a step, is going.
 */
export const rowsOf = (parts: ReadonlyArray<Said>, running: boolean): ReadonlyArray<Row> => {
  const rows: Row[] = [];
  let steps: string[] = [];
  const flush = (last: boolean) => {
    const newest = steps.at(-1);
    if (newest === undefined) return;
    const step = (text: string, going = false): Row => ({ type: "tool", text, going });
    if (steps.length > SHOWN_STEPS)
      rows.push({ type: "steps", steps: steps.slice(0, -1) }, step(newest, last && running));
    else
      rows.push(...steps.map((text, at) => step(text, last && running && at === steps.length - 1)));
    steps = [];
  };
  for (const part of parts) {
    if (part.type === "tool") {
      steps.push(part.text);
      continue;
    }
    flush(false);
    rows.push({ type: part.type, text: part.text });
  }
  flush(true);
  return rows;
};

// What a run changed, in one line for the chat: the fields of each scene it touched.
export const changesLine = (edits: ReadonlyArray<ScriptEdit>) => {
  if (edits.length === 0) return "The script changed.";
  const fields = new Map<string, Array<string>>();
  for (const edit of edits) {
    const where = edit.scene === undefined ? "the video" : `scene ${edit.scene + 1}`;
    const field = edit.path === "" ? (edit.after === undefined ? "removed" : "added") : edit.path;
    const list = fields.get(where) ?? [];
    if (!list.includes(field)) list.push(field);
    fields.set(where, list);
  }
  const parts = [...fields].map(([where, list]) =>
    list.length > 4
      ? `${where}: ${list.slice(0, 4).join(", ")} and ${list.length - 4} more`
      : `${where}: ${list.join(", ")}`,
  );
  return `Changed ${parts.slice(0, 4).join("; ")}${parts.length > 4 ? ` and ${parts.length - 4} more scenes` : ""}.`;
};
