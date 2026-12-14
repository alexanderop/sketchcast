// @ts-check
// Reads the factory tree (Open Factory Spec 0.2.0) and turns it into the shape line.mjs runs:
// the intake stage, the stages for each blueprint route and the workers.
// Each stage name starts with its route name and a dash. The runner uses the remaining
// part of the name, so `feature-build` becomes the `build` stage on the `feature` route.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { readHooks, afterPass } from "./hooks.mjs";
import { folders } from "./shared.mjs";
/** @import { Playbook, Route, Stage, Tree, Worker } from "./shapes.mjs" */

const INTAKE = "intake";
// The two stages that end a run. The workflow does them after the line, no agent runs.
export const ENDS = ["ship", "blocked"];
export const OWN = "x-sketchcast";

// The parsed document is the yaml package's `any`: the spec's schemas and configErrors check it.
/** @param {string} file */
export function readYaml(file) {
  return parseYaml(readFileSync(file, "utf8")) ?? {};
}

// A file that starts with a `---` line and has a second `---` line. Undefined when it has not.
/** @param {string} text @returns {{ yaml: string, body: string } | undefined} */
export function splitFrontmatter(text) {
  const lines = String(text).replaceAll(/\r\n?/g, "\n").split("\n");
  if (lines[0] !== "---") return undefined;
  const end = lines.indexOf("---", 1);
  if (end === -1) return undefined;
  return { yaml: lines.slice(1, end).join("\n"), body: lines.slice(end + 1).join("\n") };
}

/** @param {string} file */
export function readFrontmatter(file) {
  if (!existsSync(file)) return undefined;
  const parts = splitFrontmatter(readFileSync(file, "utf8"));
  if (!parts) return undefined;
  return { data: parseYaml(parts.yaml) ?? {}, body: parts.body };
}

/** @param {string} dir @param {string} name @param {ReturnType<typeof readYaml>} factory @returns {Worker | undefined} */
function readWorker(dir, name, factory) {
  const file = readFrontmatter(path.join(dir, "workers", name, "worker.md"));
  if (!file) return undefined;
  const { harness, model, workerRole, description } = file.data;
  return {
    description,
    role: workerRole ?? "custom",
    model: harness?.model ?? model,
    effort: harness?.reasoningLevel,
    ...file.data[OWN],
    hooks: readHooks(dir, factory, [
      ...(file.data.hooks ?? factory.workerDefaults?.hooks ?? []),
      ...(factory.hooks ?? []),
    ]),
    instructions: file.body.trim(),
  };
}

/** @param {unknown} prompt a text, or `{ file }` in the tree @param {string} dir */
export function promptText(prompt, dir) {
  if (typeof prompt === "string") return prompt;
  const named = /** @type {{ file?: string } | undefined} */ (prompt)?.file;
  const file = named ? path.join(dir, named) : undefined;
  return file && existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

// One stage as the line runs it. A foreman stage is a command (`x-sketchcast.run`). Any other is
// an agent with the stage's prompt, and the route's `add` after it.
/**
 * @typedef {{ displayName: string, description: string, worker?: string, prompt?: unknown, to?: unknown,
 *   "x-sketchcast"?: Partial<Stage> & { add?: string } }} BlueprintStage a stage of factory.yaml
 */
/** @param {BlueprintStage} stage @param {string | undefined} foreman @param {string} dir @returns {Omit<Stage, "to">} */
function lineStage(stage, foreman, dir) {
  const { add, run, ...own } = stage[OWN] ?? {};
  const shown = { title: stage.displayName, doing: stage.description };
  if (stage.worker === foreman) return { ...shown, ...(run ? { run } : {}), ...own };
  const prompt = [promptText(stage.prompt, dir), add].filter(Boolean).join("\n");
  return { ...shown, worker: stage.worker, ...own, ...(prompt ? { prompt } : {}) };
}

/** @param {unknown} to @returns {Route[]} */
const routesOf = (to) =>
  Array.isArray(to) ? to.map((edge) => ({ when: edge?.when, stage: edge?.stage })) : [];

/** @param {string} dir @returns {Tree} */
export function readTree(dir) {
  const factory = readYaml(path.join(dir, "factory.yaml"));
  if (factory.schemaVersion !== "0.2.0") throw Error("Expected Open Factory Spec 0.2.0");
  const own = factory[OWN] ?? {};
  const blueprint = factory.blueprint ?? {};
  const all = blueprint.stages ?? {};
  const errors = [];
  const workers = Object.fromEntries(
    folders(path.join(dir, "workers")).map((name) => [name, readWorker(dir, name, factory)]),
  );
  /** @param {string} key @param {BlueprintStage} stage */
  function compile(key, stage) {
    const result = lineStage(stage, blueprint.worker, dir);
    const worker = workers[String(result.worker)];
    return worker ? { ...result, after: afterPass(worker.hooks, key) } : result;
  }
  const foreman = blueprint.worker;
  if (workers[foreman]?.role !== "foreman") {
    errors.push(`factory.yaml: blueprint.worker "${foreman}" is no worker with workerRole foreman`);
  }
  if (blueprint.start?.to !== INTAKE) {
    errors.push(`factory.yaml: blueprint.start.to is "${INTAKE}", the stage every run begins at`);
  }
  for (const end of ENDS) {
    const stage = all[end];
    if (stage?.worker !== foreman || stage?.to !== "end") {
      errors.push(
        `factory.yaml: blueprint.stages.${end}: an end, with worker ${foreman} and "to: end"`,
      );
    }
  }

  const books = blueprint[OWN]?.routes ?? {};
  /** @param {string} key */
  const owner = (key) => Object.keys(books).filter((name) => key.startsWith(`${name}-`));
  for (const key of Object.keys(all)) {
    if (key === INTAKE || ENDS.includes(key)) continue;
    const found = owner(key);
    if (found.length !== 1) {
      const names = Object.keys(books).join(", ");
      errors.push(
        `factory.yaml: blueprint.stages.${key}: its name must start with one blueprint route name and a dash (${names})`,
      );
    }
  }
  for (const [key, stage] of Object.entries(all)) {
    const file = stage?.prompt?.file;
    if (file && !existsSync(path.join(dir, file))) {
      errors.push(`factory.yaml: blueprint.stages.${key}: the prompt file ${file} is missing`);
    }
  }

  /** @type {Record<string, Playbook>} */
  const playbooks = {};
  for (const [name, book] of Object.entries(books)) {
    const prefix = `${name}-`;
    const mine = new Set(Object.keys(all).filter((key) => key.startsWith(prefix)));
    // A name on another route or of no stage stays as it is, so an error can name it.
    /** @param {string} key */
    const local = (key) => (mine.has(key) ? key.slice(prefix.length) : key);
    /** @type {Record<string, Stage>} */
    const stages = {};
    for (const [key, stage] of Object.entries(all)) {
      if (!mine.has(key)) continue;
      const routes = routesOf(stage.to).map((route) => ({ ...route, stage: local(route.stage) }));
      stages[local(key)] = { ...compile(key, stage), to: routes };
    }
    playbooks[name] = {
      description: book?.description,
      start: local(book?.start),
      rework: local(book?.rework),
      prefix,
      stages,
    };
  }

  const harness = factory.workerDefaults?.harness ?? {};
  return {
    ...own,
    name: factory.name,
    defaults: {
      model: harness.model ?? factory.workerDefaults?.model,
      effort: harness.reasoningLevel,
      timeout_minutes: own.timeout_minutes,
      max_usd: own.max_usd,
    },
    network: { allowed: factory.networkPolicy?.allowedHosts },
    foreman,
    intake: all[INTAKE] ? { ...compile(INTAKE, all[INTAKE]), edges: all[INTAKE].to } : {},
    playbooks,
    workers,
    treeErrors: errors,
  };
}

// The blueprint must show every possible handoff from Intake. For each route and
// size, startOf returns the first stage name without the route prefix.
/** @param {Tree} config @param {(playbook: string, size: string) => string} startOf */
export function intakeErrors(config, startOf) {
  const edges = Array.isArray(config.intake.edges) ? config.intake.edges : [];
  const named = new Set(edges.map((edge) => edge?.stage));
  const errors = [];
  for (const [name, playbook] of Object.entries(config.playbooks)) {
    for (const size of Object.keys(config.sizes ?? {})) {
      const first = `${playbook.prefix}${startOf(name, size)}`;
      if (!named.has(first)) {
        errors.push(
          `factory.yaml: blueprint.stages.intake: needs an edge to "${first}", where ${name} at size ${size} starts`,
        );
      }
    }
  }
  if (!edges.some((edge) => edge?.stage === "blocked" && edge?.when === "blocked")) {
    errors.push(
      "factory.yaml: blueprint.stages.intake: needs the edge {stage: blocked, when: blocked}",
    );
  }
  return errors;
}
