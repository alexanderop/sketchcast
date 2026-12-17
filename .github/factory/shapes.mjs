// @ts-check
// The shapes of the factory's data. The JSDoc types are what its files pass to each other. The
// schemas check what comes from outside, the JSON of `claude` and `gh` and the files of another
// job, before a script trusts it. No npm package: status.mjs loads this in jobs that install nothing.
import { validate } from "./schema.mjs";

const text = { type: "string" };
const number = { type: "number" };
const maybeText = { type: ["string", "null"] };

const PROBLEM = {
  type: "object",
  required: ["title", "detail"],
  properties: { title: text, detail: text, where: text },
};
export const PROBLEMS = { type: "array", items: PROBLEM };
const NOTES = {
  type: "array",
  items: {
    type: "object",
    required: ["title", "detail"],
    properties: { title: text, detail: text },
  },
};

/**
 * @typedef {{ session_id?: string, total_cost_usd?: number, duration_ms?: number, modelUsage?: Record<string, { costUSD?: number }>,
 *   is_error?: boolean, result?: string, subtype?: string, structured_output?: unknown }} AgentReply
 */

// `claude -p --output-format json`: only the fields the scripts count with.
export const AGENT_REPLY = {
  type: "object",
  properties: {
    session_id: text,
    total_cost_usd: number,
    duration_ms: number,
    modelUsage: {
      type: "object",
      additionalProperties: { type: "object", properties: { costUSD: number } },
    },
  },
};

// An agent's structured output. Its outcome is checked by the routes of its stage, and a
// missing list of problems or notes counts as empty.
export const STAGE_RESULT = {
  type: "object",
  required: ["outcome", "document"],
  properties: {
    outcome: text,
    document: text,
    title: text,
    playbook: text,
    size: text,
    size_reason: text,
    problems: PROBLEMS,
    notes: NOTES,
  },
};

// `gh api --paginate --slurp .../comments`: one list of comments per page.
export const ISSUE_COMMENTS = {
  type: "array",
  items: {
    type: "array",
    items: {
      type: "object",
      properties: {
        body: maybeText,
        user: { type: ["object", "null"], properties: { login: text } },
      },
    },
  },
};

/** @param {object} item */
const nodes = (item) => ({
  type: "object",
  required: ["nodes"],
  properties: { nodes: { type: "array", items: item } },
});
/** @param {string} at the field with the time it was said */
const said = (at) => ({
  type: "object",
  properties: { author: { type: ["object", "null"] }, body: maybeText, [at]: maybeText },
});
const PULL_REQUEST = {
  type: "object",
  required: ["url", "baseRefName", "headRefOid", "commits", "reviews", "comments", "reviewThreads"],
  properties: {
    url: text,
    baseRefName: text,
    headRefOid: text,
    commits: nodes({
      type: "object",
      required: ["commit"],
      properties: { commit: { type: "object" } },
    }),
    reviews: nodes(said("submittedAt")),
    comments: nodes(said("createdAt")),
    reviewThreads: nodes({
      type: "object",
      required: ["comments"],
      properties: {
        isResolved: { type: "boolean" },
        path: text,
        comments: nodes(said("createdAt")),
      },
    }),
  },
};

// The answer to the GraphQL question of rework.mjs.
export const PULL_REQUESTS = {
  type: "object",
  required: ["data"],
  properties: {
    data: {
      type: "object",
      required: ["repository"],
      properties: {
        repository: {
          type: "object",
          required: ["pullRequests"],
          properties: { pullRequests: nodes(PULL_REQUEST) },
        },
      },
    },
  },
};

export const RUN_STATE = {
  type: "object",
  required: ["stations", "reworks", "totals"],
  properties: {
    stations: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        required: ["key", "title", "status"],
        properties: {
          key: text,
          title: text,
          status: { enum: ["todo", "doing", "done", "failed"] },
        },
      },
    },
    reworks: {
      type: "array",
      items: { type: "object", required: ["problems"], properties: { problems: PROBLEMS } },
    },
    notes: NOTES,
    totals: {
      type: "object",
      required: ["agents", "usd", "ms"],
      properties: {
        agents: number,
        usd: number,
        ms: number,
        models: { type: "object", additionalProperties: number },
      },
    },
    blocked: {
      type: "object",
      required: ["reason", "problems"],
      properties: { reason: text, problems: PROBLEMS },
    },
  },
};

/**
 * Every way the value misses the schema, one line each. An empty list means it fits.
 * @param {object} schema @param {unknown} value @param {string} label what the lines call the value
 */
export const shapeErrors = (schema, value, label) => validate({ [label]: schema }, label, value);

/** @typedef {{ title: string, detail: string, where?: string }} Problem */
/** @typedef {{ title: string, detail: string, from?: string }} Note */
/** @typedef {{ when: string, stage: string }} Route */

/**
 * @typedef {"skip" | { note?: string, add?: string }} SizeVariant
 * @typedef {{ description?: string, role: string, model?: string, effort?: string, instructions: string,
 *   hooks: import("./hooks.mjs").Hooks, principles?: string[], tools?: string[], deny_tools?: string[] }} Worker
 */

/**
 * @typedef {{ title: string, doing: string, worker?: string, run?: string, prompt?: string, to: Route[],
 *   output?: string, skills?: string[], after?: string[], timeout_minutes?: number, max_usd?: number,
 *   names_pull_request?: boolean, picks_playbook?: string[], picks_size?: string[],
 *   sizes?: Record<string, SizeVariant>, edges?: unknown }} Stage
 */

/**
 * @typedef {{ description?: string, start: string, rework: string, prefix: string,
 *   stages: Record<string, Stage> }} Playbook
 */

/**
 * The tree as tree.mjs reads it. The keys of `x-sketchcast` in factory.yaml are on it too.
 * @typedef {{ name?: string, foreman?: string, intake: Stage, playbooks: Record<string, Playbook>,
 *   workers: Record<string, Worker | undefined>, treeErrors: string[] } & TreeDefaults & OwnKeys} Tree
 */

/**
 * @typedef {{ defaults: { model?: string, effort?: string, timeout_minutes?: number, max_usd?: number },
 *   network: { allowed?: unknown } }} TreeDefaults
 */

/**
 * @typedef {{ pstack?: { repo?: string, sha?: string, models: string }, sizes?: Record<string, string>,
 *   limits: { rework_rounds: number, max_patch_mb?: number }, rules: string,
 *   always: string }} OwnKeys
 */

/**
 * The tree with what loadConfig adds. `ownerReview` is set for a run the owner sent back.
 * @typedef {Tree & { principles: Record<string, string | undefined>, skills: Record<string, string | undefined>,
 *   judges: string[], pstackDir: string, pstackFetched: boolean, ownerReview?: boolean }} Config
 */

/**
 * One blueprint route at one size: the stages a run walks. `grow` is the line one size bigger.
 * @typedef {Config & { size?: string, prefix: string, start: string, rework?: string,
 *   stages: Record<string, Stage>, grow?: () => Line }} Line
 */

/**
 * What a station ends with. An agent's `document` becomes its work order.
 * @typedef {{ outcome: string, document: string, problems: Problem[], notes?: Note[], title?: string,
 *   playbook?: string, size?: string, size_reason?: string }} StageResult
 */

/** @typedef {{ usd: number, ms: number, models: Record<string, number> }} Usage */

/**
 * What runLine tells the run about each step it takes.
 * @typedef {{ begin(key: string, round: number, rounds: number): void,
 *   exec(key: string, stage: Stage, round: number): StageResult, done(key: string, result?: StageResult): void,
 *   grew(key: string, next: string, line: Line, problems: Problem[]): void } & LineIoEnds} LineIo
 */

/**
 * @typedef {{ rework(key: string, next: string, round: number, problems: Problem[]): void,
 *   blocked(key: string, reason: string, problems: Problem[]): void }} LineIoEnds
 */

/**
 * @typedef {{ key: string, title: string, doing: string, status: "todo" | "doing" | "done" | "failed",
 *   round?: number, rounds?: number, note?: string, models?: Record<string, number> }} Station
 */

/** @typedef {{ round: number, from: string, to: string, problems: Problem[] }} Rework */
/** @typedef {{ agents: number, usd: number, ms: number, models?: Record<string, number> }} Totals */

/**
 * @typedef {{ name: string, why: string, full?: string, skipped: string[],
 *   changed: { title: string, note: string }[], grew?: { by: string, from: string, why: string } }} SizeState
 */

/**
 * state.json: line.mjs writes it, status.mjs and bench.mjs read it in other jobs and processes.
 * @typedef {{ repo?: string, issue?: string, runUrl?: string, trigger?: string, commentId?: string,
 *   stations: Station[], reworks: Rework[], notes?: Note[], totals: Totals, label?: string, prUrl?: string,
 *   playbook?: { name: string, description: string }, size?: SizeState, blocked?: Blocked }} RunState
 */

/** @typedef {{ reason: string, problems: Problem[] }} Blocked */
