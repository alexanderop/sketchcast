// @ts-check
// The state of a run as pure steps: each takes the run and returns the next one, and touches no
// file. run.mjs writes state.json, the logs and the status comment around them.
import { fullSize, sizeEffects } from "./config.mjs";
/** @import { Config, Line, Note, Problem, RunState, Stage, Station, StageResult, Totals, Usage } from "./shapes.mjs" */

/**
 * What a run keeps beside state.json: when each station began, what had been spent by then, and
 * which stations the current line put on the list.
 * @typedef {{ started: Record<string, number>, spentAt: Record<string, number>,
 *   modelsAt: Record<string, Record<string, number>>, shown: string[] }} Marks
 */
/** @typedef {{ state: RunState, marks: Marks }} Run */

/** @param {Record<string, Stage>} stages @returns {Station[]} */
const stationsOf = (stages) =>
  Object.entries(stages).map(([key, stage]) => ({
    key,
    title: stage.title,
    doing: stage.doing,
    status: "todo",
  }));

/** @param {Line} line the intake line @param {boolean} ownerReview @param {NodeJS.ProcessEnv} env @returns {Run} */
export function newRun(line, ownerReview, env) {
  /** @type {Station} */
  const restoring = {
    key: "restore",
    title: "Your review",
    doing: "reading your review comments and putting the change back",
    status: "todo",
  };
  /** @type {Station[]} */
  const stations = [
    { key: "setup", title: "Setup", doing: "", status: "done" },
    ...(ownerReview ? [restoring] : []),
    ...stationsOf(line.stages),
    {
      key: "ship",
      title: "Pull request",
      doing: "opening the pull request with the video",
      status: "todo",
    },
  ];
  const state = {
    repo: env.GH_REPO,
    issue: env.ISSUE,
    runUrl: env.RUN_URL,
    trigger: env.TRIGGER || undefined,
    commentId: env.COMMENT_ID || undefined,
    stations,
    reworks: [],
    notes: [],
    totals: { agents: 0, usd: 0, ms: 0, models: {} },
  };
  return { state, marks: { started: {}, spentAt: {}, modelsAt: {}, shown: [] } };
}

/** @param {RunState} state @param {string} key */
export const titleOf = (state, key) => state.stations.find((s) => s.key === key)?.title ?? key;

/** @param {RunState} state @param {string} key @param {Partial<Station>} change @returns {RunState} */
const withStation = (state, key, change) => ({
  ...state,
  stations: state.stations.map((s) => (s.key === key ? { ...s, ...change } : s)),
});

/** @param {Run} run @param {string} key @param {number} round @param {number} rounds @param {number} now */
export function beginStation({ state, marks }, key, round, rounds, now) {
  return {
    state: withStation(state, key, { status: "doing", round, rounds }),
    marks: {
      ...marks,
      started: { ...marks.started, [key]: now },
      spentAt: { ...marks.spentAt, [key]: state.totals.usd },
      modelsAt: { ...marks.modelsAt, [key]: { ...state.totals.models } },
    },
  };
}

/** What each model spent since `before`, in dollars. @param {Totals} totals @param {Record<string, number>} [before] */
export const modelsSince = (totals, before = {}) =>
  Object.fromEntries(
    Object.entries(totals.models ?? {})
      .map(([model, spent]) => [model, +(spent - (before[model] ?? 0)).toFixed(2)])
      .filter(([, spent]) => Number(spent) > 0),
  );

/** @param {Run} run @param {string} key @param {number} now @returns {Run} */
export function finishStation({ state, marks }, key, now) {
  const seconds = Math.round((now - Number(marks.started[key])) / 1000);
  const took = seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
  const usd = state.totals.usd - Number(marks.spentAt[key]);
  const note = usd > 0 ? `${took} · $${usd.toFixed(2)}` : took;
  const models = modelsSince(state.totals, marks.modelsAt[key]);
  return { state: withStation(state, key, { status: "done", note, models }), marks };
}

/** @param {Totals} totals @param {Usage} [usage] one agent's reply, none when no agent answered */
export function addUsage(totals, usage) {
  if (!usage) return totals;
  const models = { ...totals.models };
  for (const [model, usd] of Object.entries(usage.models)) {
    models[model] = (models[model] ?? 0) + usd;
  }
  return {
    agents: totals.agents + 1,
    usd: totals.usd + usage.usd,
    ms: totals.ms + usage.ms,
    models,
  };
}

/** @param {RunState} state @param {string} key @param {StageResult} result @param {Usage} [usage] @returns {RunState} */
export const withResult = (state, key, result, usage) => ({
  ...state,
  notes: mergeNotes(state.notes ?? [], result.notes ?? [], titleOf(state, key)),
  totals: addUsage(state.totals, usage),
});

/**
 * @param {RunState} state @param {string} key the station that sends the work back
 * @param {string} next the station it goes to @param {number} round @param {Problem[]} problems
 * @returns {RunState}
 */
export function sendBack(state, key, next, round, problems) {
  const rework = { round, from: titleOf(state, key), to: titleOf(state, next), problems };
  const again = new Set(state.stations.slice(state.stations.findIndex((s) => s.key === next)));
  return {
    ...state,
    stations: state.stations.map((s) => (again.has(s) ? { ...s, status: "todo" } : s)),
    reworks: [...state.reworks, rework],
  };
}

/** @param {RunState} state @param {string} key @param {string} reason @param {Problem[]} problems @returns {RunState} */
export const stopAt = (state, key, reason, problems) => ({
  ...withStation(state, key, { status: "failed" }),
  blocked: { reason, problems },
});

/** @param {RunState} state @param {Problem[]} problems @returns {RunState} */
export function secretFound(state, problems) {
  const last = state.stations.length - 1;
  return {
    ...state,
    stations: state.stations.map((s, at) => (at === last ? { ...s, status: "failed" } : s)),
    blocked: { reason: "The line found a secret in its own output.", problems },
  };
}

/**
 * Puts the stations of `line` from `start` on before the pull request, in place of those the
 * last line put there. A line that grew shows its own stations from where it goes on.
 * @param {Run} run @param {Line} line @param {string} start @returns {Run}
 */
export function showLine({ state, marks }, line, start) {
  const shown = stationsOf(line.stages);
  const fresh = shown.slice(shown.findIndex((s) => s.key === start));
  const kept = state.stations.filter((s) => !marks.shown.includes(s.key));
  kept.splice(-1, 0, ...fresh);
  return {
    state: { ...state, stations: kept },
    marks: { ...marks, shown: fresh.map((s) => s.key) },
  };
}

/**
 * @param {Config} config @param {string} playbook @param {string} size @param {string} why
 * @param {{ by: string, from: string, why: string }} [grew] set when a station found the change bigger
 */
export const sizeOf = (config, playbook, size, why, grew) => ({
  name: size,
  why,
  full: fullSize(config),
  ...sizeEffects(config, playbook, size),
  ...(grew ? { grew } : {}),
});

/** @param {string} title */
const sameNote = (title) =>
  title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, " ")
    .trim();

/** A note with the title of an older one replaces it. @param {Note[]} notes @param {Note[]} added @param {string} from */
export function mergeNotes(notes, added, from) {
  const fresh = added.map((note) => ({ ...note, from }));
  const titles = new Set(fresh.map((note) => sameNote(note.title)));
  return [...fresh, ...notes.filter((note) => !titles.has(sameNote(note.title)))];
}

/** @param {Note[]} notes */
export function notesText(notes) {
  if (notes.length === 0) return "";
  const body = notes
    .map((note) => `- **${note.title}** (${note.from}). ${note.detail.trim()}`)
    .join("\n");
  return `${body}\n`;
}
