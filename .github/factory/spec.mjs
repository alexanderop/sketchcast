// @ts-check
// Checks a factory tree against the Open Factory Spec 0.2.0: each file against its schema in
// open-factory-spec/, then the rules of SPEC.md §5 that span files and no schema can express.
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { loadSchemas, validate } from "./schema.mjs";
import { folders } from "./shared.mjs";
import { splitFrontmatter } from "./tree.mjs";
/** @import { Schemas } from "./schema.mjs" */

// The files as the spec describes them. Every key is optional: a file that breaks its schema
// still reaches the rules below, which guard each read.
/**
 * @typedef {{ worker?: string, to?: unknown, prompt?: { file?: unknown }, start?: { to?: unknown },
 *   stages?: Record<string, SpecStage> }} SpecStage
 * @typedef {{ owner?: string, name?: string, codeForge?: string }} SpecRepo
 */
/**
 * @typedef {{ blueprint?: SpecStage, codeForges?: string[], repositories?: SpecRepo[] }} SpecFactory
 * @typedef {{ workerRole?: string, spawnableBy?: unknown, runner?: string, requiredRepos?: unknown }} SpecWorker
 * @typedef {{ labels?: { value?: string, score?: number }[], passingScore?: number, workers?: string[],
 *   stages?: string[], name?: string }} SpecScorer
 */
/**
 * @typedef {{ tasks?: unknown, configurations?: { name?: string, workers?: { worker?: string }[] }[],
 *   stage?: string, worker?: string, name?: string }} SpecSuite
 * @typedef {SpecWorker & { stage?: string, worker?: unknown, triggers?: unknown }} SpecAutomation
 */

// The folders the spec reads. Anything else in the root, such as node_modules, is not the tree.
const PARTS = [
  "factory.yaml",
  "stages",
  "hooks",
  "workers",
  "skills",
  "automations",
  "runners",
  "webhooks",
  "scorers",
  "benchmarks",
];
const RESERVED = new Set(["start", "end", "foreman"]);

/** @param {string} root */
function symlinks(root) {
  /** @type {string[]} */
  const found = [];
  /** @param {string} relative */
  const walk = (relative) => {
    const full = path.join(root, relative);
    const stat = lstatOrUndefined(full);
    if (!stat) return;
    if (stat.isSymbolicLink())
      found.push(`${relative}: is a symlink, and the spec does not follow one`);
    else if (stat.isDirectory()) {
      for (const name of readdirSync(full).sort()) walk(path.join(relative, name));
    }
  };
  for (const part of PARTS) walk(part);
  return found;
}

/** @param {string} file */
function lstatOrUndefined(file) {
  try {
    return lstatSync(file);
  } catch {
    return undefined;
  }
}

// Reads one YAML document. A parse error, such as a key written twice, becomes an error line.
/** @param {string} text @param {string} label @param {string[]} errors @returns {Record<string, unknown> | undefined} */
function yamlOf(text, label, errors) {
  try {
    const value = parseYaml(text) ?? {};
    if (typeof value !== "object" || Array.isArray(value)) {
      errors.push(`${label}: is no mapping`);
      return undefined;
    }
    return value;
  } catch (error) {
    errors.push(
      `${label}: is no valid YAML: ${String(/** @type {Error} */ (error).message).split("\n")[0]}`,
    );
    return undefined;
  }
}

/** @param {string} root @param {string} relative @param {string[]} errors */
function readYamlFile(root, relative, errors) {
  return yamlOf(readFileSync(path.join(root, relative), "utf8"), relative, errors);
}

// A worker.md, scorer.md or automation.md: `---`, the YAML, `---`, the body.
/** @param {string} root @param {string} relative @param {string[]} errors */
function readMarkdown(root, relative, errors) {
  const parts = splitFrontmatter(readFileSync(path.join(root, relative), "utf8"));
  if (!parts) {
    errors.push(`${relative}: starts with a \`---\` line and closes its frontmatter with another`);
    return undefined;
  }
  const data = yamlOf(parts.yaml, relative, errors);
  return data && { data, body: parts.body };
}

/** @param {unknown} to @returns {(string | undefined)[]} */
const edgesOf = (to) =>
  typeof to === "string" ? [to] : Array.isArray(to) ? to.map((e) => e?.stage) : [];

/** @param {string} root @param {string} file */
function insideRoot(root, file) {
  const relative = path.relative(root, path.resolve(root, file));
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

// The blueprint rules of SPEC.md §5.3, scope by scope.
/** @param {SpecStage} blueprint @param {Record<string, SpecWorker>} workers @param {string} root */
function blueprintErrors(blueprint, workers, root) {
  /** @type {string[]} */
  const errors = [];
  const seen = new Set();
  /**
   * @param {Record<string, SpecStage> | undefined} stages @param {{ to?: unknown } | undefined} start
   * @param {string | undefined} staff @param {string} label @param {(string | undefined)[]} outer
   */
  const scope = (stages, start, staff, label, outer) => {
    /** @type {(string | undefined)[]} */
    const names = Object.keys(stages ?? {});
    for (const target of edgesOf(start?.to)) {
      if (target === "end") errors.push(`${label}.start.to: goes to "end", it must enter a stage`);
      else if (!names.includes(target))
        errors.push(`${label}.start.to: "${target}" is no stage of this scope`);
    }
    const next = new Map();
    for (const [name, stage] of Object.entries(stages ?? {})) {
      const at = `${label}.stages.${name}`;
      if (seen.has(name))
        errors.push(
          `${at}: another stage has the same name, names are unique in the whole blueprint`,
        );
      seen.add(name);
      if (RESERVED.has(name)) errors.push(`${at}: "${name}" is a reserved name`);
      const staffed = workers[String(stage?.worker)];
      if (!staffed) errors.push(`${at}: worker "${stage?.worker}" is no folder in workers/`);
      if (outer.length > 0 && staffed?.workerRole === "foreman") {
        errors.push(`${at}: the foreman staffs the root scope only, not a nested one`);
      }
      const targets = edgesOf(stage?.to);
      for (const target of targets) {
        if (target !== "end" && !names.includes(target)) {
          errors.push(`${at}.to: "${target}" is no stage of this scope and not "end"`);
        }
      }
      next.set(name, targets);
      const file = stage?.prompt?.file;
      if (typeof file === "string") {
        const full = path.resolve(root, file);
        if (!insideRoot(root, file))
          errors.push(`${at}.prompt.file: ${file} is outside the factory root`);
        else if (!lstatOrUndefined(full)?.isFile())
          errors.push(`${at}.prompt.file: ${file} is no file`);
      }
      if (stage?.stages) {
        if (stage.worker === staff || outer.includes(stage.worker)) {
          errors.push(`${at}: worker "${stage.worker}" would contain a scope it staffs itself`);
        }
        scope(stage.stages, stage.start, stage.worker, at, [...outer, staff]);
      }
    }
    const reached = new Set();
    // An edge from start to end is already an error above, it does not make end reachable.
    const open = edgesOf(start?.to).filter((name) => name !== "end");
    while (open.length > 0) {
      const name = open.pop();
      if (reached.has(name)) continue;
      reached.add(name);
      open.push(...(next.get(name) ?? []));
    }
    if (!reached.has("end")) errors.push(`${label}: no route from start reaches "end"`);
  };
  scope(blueprint.stages, blueprint.start, blueprint.worker, "factory.yaml: blueprint", []);
  return errors;
}

/**
 * @param {{ data: SpecScorer, body: string }} scorer @param {string} at
 * @param {Record<string, SpecWorker>} workers @param {Set<string>} stages
 */
function scorerRules(scorer, at, workers, stages) {
  const errors = [];
  if (!scorer.body.trim()) errors.push(`${at}: needs a rubric under the frontmatter`);
  const { labels = [], passingScore } = scorer.data;
  if (new Set(labels.map((label) => label?.value)).size !== labels.length) {
    errors.push(`${at}: two labels share a value`);
  }
  if (!labels.some((label) => Number(label?.score) >= Number(passingScore))) {
    errors.push(`${at}: no label reaches passingScore`);
  }
  if (!labels.some((label) => Number(label?.score) < Number(passingScore))) {
    errors.push(`${at}: no label is below passingScore`);
  }
  for (const name of scorer.data.workers ?? []) {
    if (!workers[name]) errors.push(`${at}: worker "${name}" is no folder in workers/`);
  }
  for (const name of scorer.data.stages ?? []) {
    if (!stages.has(name)) errors.push(`${at}: stage "${name}" is no stage of the blueprint`);
  }
  return errors;
}

/**
 * @param {string} root @param {string} slug @param {SpecSuite} suite @param {Record<string, SpecWorker>} workers
 * @param {Set<string>} stages @param {string[]} errors @param {Schemas} schemas
 */
function suiteRules(root, slug, suite, workers, stages, errors, schemas) {
  const at = `benchmarks/${slug}/suite.yaml`;
  const dir = path.join("benchmarks", slug, "tasks");
  const files = existsSync(path.join(root, dir))
    ? readdirSync(path.join(root, dir)).filter((file) => file.endsWith(".yaml"))
    : [];
  const listed = Array.isArray(suite.tasks) ? suite.tasks : [];
  for (const task of listed) {
    if (!files.includes(`${task}.yaml`))
      errors.push(`${at}: task "${task}" has no file ${dir}/${task}.yaml`);
  }
  for (const file of files.sort()) {
    const slugOf = path.basename(file, ".yaml");
    if (listed.filter((task) => task === slugOf).length !== 1) {
      errors.push(`${dir}/${file}: is not listed once under "tasks" in suite.yaml`);
    }
    const task = readYamlFile(root, path.join(dir, file), errors);
    if (task)
      errors.push(...validate(schemas, "benchmark-task.schema.json", task, `${dir}/${file}`));
  }
  const names = (suite.configurations ?? []).map((configuration) => configuration?.name);
  if (new Set(names).size !== names.length) errors.push(`${at}: two configurations share a name`);
  for (const configuration of suite.configurations ?? []) {
    for (const entry of configuration?.workers ?? []) {
      if (!workers[String(entry?.worker)]) {
        errors.push(
          `${at}: configuration "${configuration.name}" names worker "${entry?.worker}", which is no folder in workers/`,
        );
      }
    }
  }
  if (suite.stage && !stages.has(suite.stage))
    errors.push(`${at}: stage "${suite.stage}" is no stage of the blueprint`);
  if (suite.worker && !workers[suite.worker])
    errors.push(`${at}: worker "${suite.worker}" is no folder in workers/`);
}

// SPEC.md §5.1: a worker or an automation asks only for a repository factory.yaml declares.
/** @param {unknown} required @param {SpecFactory} factory @param {string} at */
function repoErrors(required, factory, at) {
  const errors = [];
  /** @param {SpecRepo | undefined} repo */
  const forgeOf = (repo) => repo?.codeForge ?? factory.codeForges?.[0];
  for (const entry of Array.isArray(required) ? required : []) {
    const label = `${entry?.owner}/${entry?.name}`;
    const same = (factory.repositories ?? []).filter(
      (repo) => repo?.owner === entry?.owner && repo?.name === entry?.name,
    );
    /** @param {SpecRepo} repo */
    const fits = (repo) =>
      !entry?.codeForge || forgeOf(repo) === undefined || forgeOf(repo) === entry.codeForge;
    if (same.length > 1 && !entry?.codeForge) {
      errors.push(`${at}: requiredRepos ${label} is on several forges and needs codeForge`);
    } else if (!same.some(fits)) {
      errors.push(`${at}: requiredRepos ${label} is no repository of factory.yaml`);
    }
  }
  return errors;
}

/** @param {string | undefined} runner @param {string} root @param {string} at */
function runnerErrors(runner, root, at) {
  if (!runner || existsSync(path.join(root, "runners", `${runner}.yaml`))) return [];
  return [`${at}: runner "${runner}" has no runners/${runner}.yaml`];
}

// The automation rules of SPEC.md §5.4 that span files or triggers.
/**
 * @param {SpecAutomation} data @param {string} at @param {Record<string, SpecWorker>} workers
 * @param {Set<string>} stages @param {SpecFactory} factory @param {string} root
 */
function automationRules(data, at, workers, stages, factory, root) {
  const errors = [
    ...repoErrors(data.requiredRepos, factory, at),
    ...runnerErrors(data.runner, root, at),
  ];
  if (data.stage !== undefined && !stages.has(data.stage)) {
    errors.push(`${at}: stage "${data.stage}" is no stage of the blueprint`);
  }
  if (typeof data.worker === "string" && !workers[data.worker]) {
    errors.push(`${at}: worker "${data.worker}" is no folder in workers/`);
  }
  const triggers = Array.isArray(data.triggers) ? data.triggers : [];
  const unnamed = triggers.filter((trigger) => trigger?.schedule && !trigger.schedule.name).length;
  if (unnamed > 1) {
    errors.push(`${at}: ${unnamed} schedules have no name, and at most one may have none`);
  }
  return errors;
}

/** @param {Record<string, SpecStage> | undefined} stages @param {Set<string>} [into] */
function allStages(stages, into = new Set()) {
  for (const [name, stage] of Object.entries(stages ?? {})) {
    into.add(name);
    allStages(stage?.stages, into);
  }
  return into;
}

/** @param {unknown[]} values @param {string} label @param {string[]} errors */
function unique(values, label, errors) {
  const seen = new Set();
  for (const value of values) {
    if (seen.has(value)) errors.push(`${label} "${value}" is used twice`);
    seen.add(value);
  }
}

// Every error as one line that names the file. An empty list means the tree follows the spec.
/** @param {string} root the factory tree @param {string} schemaDir the spec's JSON schemas */
export function specErrors(root, schemaDir) {
  const schemas = loadSchemas(schemaDir);
  const errors = symlinks(root);
  if (!existsSync(path.join(root, "factory.yaml"))) return [...errors, "factory.yaml: is missing"];
  const read = readYamlFile(root, "factory.yaml", errors);
  if (!read) return errors;
  const factory = /** @type {SpecFactory} */ (read);
  errors.push(...validate(schemas, "factory.schema.json", factory, "factory.yaml"));
  if ((factory.codeForges ?? []).length > 1) {
    for (const repo of factory.repositories ?? []) {
      if (!repo?.codeForge)
        errors.push(`factory.yaml: repository ${repo?.owner}/${repo?.name} needs codeForge`);
    }
  }

  /** @type {Record<string, SpecWorker>} */
  const workers = {};
  for (const name of folders(path.join(root, "workers"))) {
    const file = path.join("workers", name, "worker.md");
    if (!existsSync(path.join(root, file))) {
      errors.push(`${file}: is missing`);
      continue;
    }
    const worker = readMarkdown(root, file, errors);
    if (!worker) continue;
    const data = /** @type {SpecWorker} */ (worker.data);
    workers[name] = data;
    errors.push(...validate(schemas, "worker.schema.json", worker.data, file));
    if (factory.blueprint && data.spawnableBy !== undefined) {
      errors.push(`${file}: spawnableBy is not allowed when factory.yaml has a blueprint`);
    }
    errors.push(...runnerErrors(data.runner, root, file));
    errors.push(...repoErrors(data.requiredRepos, factory, file));
  }
  if (Object.keys(workers).length === 0) errors.push("workers/: needs at least one worker");
  const foremen = Object.keys(workers).filter((name) => workers[name].workerRole === "foreman");
  if (foremen.length !== 1) {
    errors.push(
      `workers/: exactly one worker has workerRole foreman, and ${foremen.length} do (${foremen.join(", ")})`,
    );
  }

  const stages = allStages(factory.blueprint?.stages);
  if (factory.blueprint) {
    if (factory.blueprint.worker !== foremen[0] || foremen.length !== 1) {
      errors.push(
        `factory.yaml: blueprint.worker "${factory.blueprint.worker}" is not the foreman worker`,
      );
    }
    errors.push(...blueprintErrors(factory.blueprint, workers, root));
  }

  const scorerNames = [];
  for (const slug of folders(path.join(root, "scorers"))) {
    const file = path.join("scorers", slug, "scorer.md");
    if (!existsSync(path.join(root, file))) {
      errors.push(`${file}: is missing`);
      continue;
    }
    const scorer = readMarkdown(root, file, errors);
    if (!scorer) continue;
    scorerNames.push(scorer.data.name);
    errors.push(...validate(schemas, "scorer.schema.json", scorer.data, file));
    const rules = /** @type {{ data: SpecScorer, body: string }} */ (scorer);
    errors.push(...scorerRules(rules, file, workers, stages));
  }
  unique(scorerNames, "scorers/: the scorer name", errors);

  const suiteNames = [];
  for (const slug of folders(path.join(root, "benchmarks"))) {
    const file = path.join("benchmarks", slug, "suite.yaml");
    if (!existsSync(path.join(root, file))) {
      errors.push(`${file}: is missing`);
      continue;
    }
    const suite = readYamlFile(root, file, errors);
    if (!suite) continue;
    suiteNames.push(suite.name);
    errors.push(...validate(schemas, "benchmark-suite.schema.json", suite, file));
    suiteRules(root, slug, /** @type {SpecSuite} */ (suite), workers, stages, errors, schemas);
  }
  unique(suiteNames, "benchmarks/: the suite name", errors);

  for (const [dir, schema] of [
    ["runners", "runner.schema.json"],
    ["webhooks", "webhook.schema.json"],
  ]) {
    const full = path.join(root, dir);
    for (const name of existsSync(full)
      ? readdirSync(full).filter((f) => f.endsWith(".yaml"))
      : []) {
      const data = readYamlFile(root, path.join(dir, name), errors);
      if (data) errors.push(...validate(schemas, schema, data, path.join(dir, name)));
    }
  }
  for (const name of folders(path.join(root, "automations"))) {
    const file = path.join("automations", name, "automation.md");
    if (!existsSync(path.join(root, file))) {
      errors.push(`${file}: is missing`);
      continue;
    }
    const automation = readMarkdown(root, file, errors);
    if (!automation) continue;
    errors.push(...validate(schemas, "automation.schema.json", automation.data, file));
    const data = /** @type {SpecAutomation} */ (automation.data);
    errors.push(...automationRules(data, file, workers, stages, factory, root));
  }
  return errors;
}
