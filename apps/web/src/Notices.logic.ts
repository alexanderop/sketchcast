import type { Notice } from "./domain/Editor.ts";

// A done note leaves after this long, unless the pointer or the focus is on it.
export const DONE_MS = 6000;

const MARKS = { done: "✓", failed: "✗", tip: "i" } as const;

/** The tab's title while a slow job ended out of sight. */
export const markedTitle = (title: string, tone: Notice["tone"]) => `${MARKS[tone]} ${title}`;
