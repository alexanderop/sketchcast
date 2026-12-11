// @ts-check
// The benchmark suites and their judge as files: reading them and checking what the line can run.
// A suite is benchmarks/<suite>/suite.yaml with its tasks, the judge is scorers/<slug>/scorer.md.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { folders, HERE } from "./shared.mjs";
import { OWN, readYaml } from "./tree.mjs";
/** @import { Config } from "./shapes.mjs" */

/** @typedef {{ title: string, prompt: string, successCriteria: string, startingRepoRefs?: unknown }} Task */
/**
 * @typedef {{ name: string, workers?: { worker: string, model?: string, "x-sketchcast"?: { effort?: string } }[],
 *   "x-sketchcast"?: { size?: string, ref?: string, defaults?: Record<string, unknown> } }} Configuration
 */
/**
 * @typedef {{ slug: string, missing?: boolean, description?: string, tasks: string[], configurations: Configuration[],
 *   taskFiles: Record<string, Task>, commit?: string, "x-sketchcast"?: { repetitions?: number } }} Suite
 */
/**
 * @typedef {{ slug: string, model?: string, effort?: string, max_usd?: number, timeout_minutes?: number,
 *   passingScore: number, rubric: string, labels: Label[] }} Scorer
 * @typedef {{ value: string, description: string, score?: number, "x-sketchcast"?: { unscored?: boolean } }} Label
 */
// The label a trial gets when the line left no change to judge.
export const NO_CHANGE = "no_change";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The spec's short form of a pinned repository: `<host>:<owner>/<repo>@<40-character commit>`.
const REPO_REF = /^[^\s/:@]+:[^\s:@]+@([0-9a-f]{40})$/;
export const FRONTMATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
const MAX_CONFIGURATIONS = 6;
// What a configuration may change. The spec's own keys, and the line's under `x-sketchcast`.
const CHANGES = {
  configuration: ["name", "workers", OWN],
  own: ["size", "ref", "defaults"],
  defaults: ["model", "effort", "timeout_minutes", "max_usd"],
  worker: ["worker", "model", OWN],
  workerOwn: ["effort"],
};
// Where a change of `defaults` goes in factory.yaml.
export const DEFAULTS_AT = {
  model: ["workerDefaults", "harness", "model"],
  effort: ["workerDefaults", "harness", "reasoningLevel"],
  timeout_minutes: [OWN, "timeout_minutes"],
  max_usd: [OWN, "max_usd"],
};

// The commit a task starts at: its one entry of `startingRepoRefs`. The line works on one repository.
/** @param {{ startingRepoRefs?: unknown } | undefined} task @returns {string | undefined} */
export function startOf(task) {
  const refs = Array.isArray(task?.startingRepoRefs) ? task.startingRepoRefs : [];
  if (refs.length !== 1) return undefined;
  const ref = refs[0];
  if (typeof ref === "string") return REPO_REF.exec(ref)?.[1];
  return /^[0-9a-f]{40}$/.test(ref?.ref ?? "") ? ref.ref : undefined;
}
/** @param {unknown} value @returns {value is string} */
const isText = (value) => typeof value === "string" && value.trim().length > 0;

/** @param {object | undefined} object @param {string[]} allowed */
const unknownKeys = (object, allowed) =>
  Object.keys(object ?? {}).filter((key) => !allowed.includes(key));

/** @param {string} [dir] @returns {Suite[]} */
export function loadSuites(dir = HERE) {
  const root = path.join(dir, "benchmarks");
  return folders(root).map((slug) => {
    const folder = path.join(root, slug);
    const file = path.join(folder, "suite.yaml");
    const suite = existsSync(file) ? readYaml(file) : { missing: true };
    const tasksDir = path.join(folder, "tasks");
    const files = existsSync(tasksDir)
      ? readdirSync(tasksDir).filter((name) => name.endsWith(".yaml"))
      : [];
    const taskFiles = Object.fromEntries(
      files
        .sort()
        .map((name) => [path.basename(name, ".yaml"), readYaml(path.join(tasksDir, name))]),
    );
    return { ...suite, slug, taskFiles };
  });
}

// A scorer's model comes from factory.yaml `scorerDefaults` when its own file names none.
/** @param {string} slug @param {string} [dir] @returns {Scorer | undefined} */
export function loadScorer(slug, dir = HERE) {
  const file = path.join(dir, "scorers", slug, "scorer.md");
  if (!existsSync(file)) return undefined;
  const match = FRONTMATTER.exec(readFileSync(file, "utf8"));
  if (!match) return undefined;
  const scorer = parseYaml(String(match[1])) ?? {};
  const defaults = readYaml(path.join(dir, "factory.yaml")).scorerDefaults ?? {};
  return {
    ...scorer,
    ...scorer[OWN],
    model: scorer.model ?? defaults.model,
    slug,
    rubric: String(match[2]).trim(),
  };
}

// A label with `x-sketchcast.unscored` gives a trial no score, whatever its `score`.
/** @param {Label | undefined} label */
export const scoreOf = (label) => (label?.[OWN]?.unscored ? undefined : label?.score);

/** @param {Scorer | undefined} scorer @param {string} slug */
export function scorerErrors(scorer, slug) {
  const at = `scorers/${slug}/scorer.md`;
  if (!scorer) return [`${at}: is missing or has no frontmatter`];
  const errors = [];
  if (!isText(scorer.model)) errors.push(`${at}: needs "model", the model that judges`);
  if (!isText(scorer.rubric)) errors.push(`${at}: needs a rubric under the frontmatter`);
  if (typeof scorer.passingScore !== "number") {
    errors.push(`${at}: needs "passingScore", the score a trial needs to count as right`);
  }
  const labels = Array.isArray(scorer.labels) ? scorer.labels : [];
  if (labels.length < 2) errors.push(`${at}: needs "labels", at least two the judge picks from`);
  for (const label of labels) {
    if (!isText(label?.value) || !isText(label?.description)) {
      errors.push(`${at}: every label needs a value and a description`);
    } else if (label.value === NO_CHANGE) {
      errors.push(`${at}: "${NO_CHANGE}" is the label the benchmark gives itself, pick another`);
    } else if (typeof label.score !== "number") {
      errors.push(
        `${at}: the score of "${label.value}" is a number. For no score add \`${OWN}: {unscored: true}\``,
      );
    }
  }
  if (new Set(labels.map((label) => label?.value)).size !== labels.length) {
    errors.push(`${at}: two labels share a value`);
  }
  if (!labels.some((label) => Number(scoreOf(label)) >= scorer.passingScore)) {
    errors.push(`${at}: no label reaches the passingScore, so no trial can be right`);
  }
  return errors;
}

/** @param {Configuration} configuration @param {Config} config @param {string} at */
function configurationErrors(configuration, config, at) {
  if (!SLUG.test(configuration?.name ?? "")) {
    return [`${at}: needs a "name" of lower-case letters, digits and dashes`];
  }
  const errors = [];
  const here = `${at} "${configuration.name}"`;
  const own = configuration[OWN] ?? {};
  for (const key of unknownKeys(configuration, CHANGES.configuration)) {
    errors.push(`${here}: "${key}" is not one of ${CHANGES.configuration.join(", ")}`);
  }
  for (const key of unknownKeys(own, CHANGES.own)) {
    errors.push(`${here}: ${OWN}.${key} is not one of ${CHANGES.own.join(", ")}`);
  }
  if (own.size !== undefined && !config.sizes?.[own.size]) {
    errors.push(`${here}: size "${own.size}" is no size in factory.yaml`);
  }
  if (own.ref !== undefined && !isText(own.ref)) {
    errors.push(`${here}: "ref" is a commit or a branch whose factory config the trials use`);
  }
  for (const key of unknownKeys(own.defaults, CHANGES.defaults)) {
    errors.push(`${here}: defaults.${key} is not one of ${CHANGES.defaults.join(", ")}`);
  }
  if (configuration.workers !== undefined && !Array.isArray(configuration.workers)) {
    errors.push(`${here}: "workers" is a list of {worker, model}`);
  }
  for (const change of Array.isArray(configuration.workers) ? configuration.workers : []) {
    const worker = change?.worker;
    if (!own.ref && !config.workers?.[String(worker)]) {
      errors.push(`${here}: workers ${worker} is no worker of the line`);
    }
    for (const key of unknownKeys(change, CHANGES.worker)) {
      errors.push(`${here}: workers ${worker}: ${key} is not one of ${CHANGES.worker.join(", ")}`);
    }
    for (const key of unknownKeys(change?.[OWN], CHANGES.workerOwn)) {
      errors.push(
        `${here}: workers ${worker}: ${OWN}.${key} is not one of ${CHANGES.workerOwn.join(", ")}`,
      );
    }
  }
  return errors;
}

/** @param {Task} task @param {string} at */
function taskErrors(task, at) {
  const errors = [];
  for (const key of /** @type {const} */ (["title", "prompt", "successCriteria"])) {
    if (!isText(task?.[key])) errors.push(`${at}: needs "${key}"`);
  }
  if (isText(task?.title) && task.title.includes("\n")) errors.push(`${at}: the title is one line`);
  if (!startOf(task)) {
    errors.push(
      `${at}: "startingRepoRefs" names the one full 40-character commit the task begins at`,
    );
  }
  return errors;
}

/** @param {Suite} suite @param {Config} config */
export function suiteErrors(suite, config) {
  const at = `benchmarks/${suite.slug}/suite.yaml`;
  if (suite.missing) return [`${at}: is missing`];
  const errors = [];
  if (!SLUG.test(suite.slug)) {
    errors.push(
      `benchmarks/${suite.slug}: name the folder in lower-case letters, digits and dashes`,
    );
  }
  if (!isText(suite.description))
    errors.push(`${at}: needs a description, the question it answers`);
  const repetitions = suite[OWN]?.repetitions;
  if (repetitions !== undefined && !(Number.isInteger(repetitions) && repetitions > 0)) {
    errors.push(`${at}: repetitions is a whole number, 1 or more`);
  }
  const configurations = Array.isArray(suite.configurations) ? suite.configurations : [];
  if (configurations.length === 0 || configurations.length > MAX_CONFIGURATIONS) {
    errors.push(`${at}: needs "configurations", 1 to ${MAX_CONFIGURATIONS} of them`);
  }
  for (const configuration of configurations) {
    errors.push(...configurationErrors(configuration, config, `${at}: configuration`));
  }
  if (new Set(configurations.map((c) => c?.name)).size !== configurations.length) {
    errors.push(`${at}: two configurations share a name`);
  }
  const listed = Array.isArray(suite.tasks) ? suite.tasks : [];
  if (listed.length === 0)
    errors.push(`${at}: needs "tasks", the task files in the order they run`);
  if (new Set(listed).size !== listed.length) errors.push(`${at}: a task is listed twice`);
  for (const slug of listed) {
    const file = `benchmarks/${suite.slug}/tasks/${slug}.yaml`;
    if (!SLUG.test(String(slug))) {
      errors.push(`${at}: task "${slug}" is not lower-case letters, digits and dashes`);
    } else if (!suite.taskFiles[slug]) {
      errors.push(`${file}: is missing, and suite.yaml lists it`);
    } else {
      errors.push(...taskErrors(suite.taskFiles[slug], file));
    }
  }
  for (const slug of Object.keys(suite.taskFiles)) {
    if (!listed.includes(slug)) {
      errors.push(
        `benchmarks/${suite.slug}/tasks/${slug}.yaml: is not listed under "tasks" in suite.yaml`,
      );
    }
  }
  return errors;
}
