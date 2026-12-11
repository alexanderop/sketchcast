// @ts-check
// Reads the factory tree (Open Factory Spec 0.1) and turns it into the shape line.mjs runs:
// the intake stage, one line of stages per playbook, and the workers.
// A playbook's stages are the blueprint stages whose name starts with `<playbook>-`. In the line
// they go by the rest of the name: `feature-build` is the stage `build` of the playbook `feature`.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse as parseYaml } from "yaml";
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

/** @param {string} dir @param {string} name @returns {Worker | undefined} */
function readWorker(dir, name) {
  const file = readFrontmatter(path.join(dir, "workers", name, "worker.md"));
  if (!file) return undefined;
  const { harness, model, workerRole, description } = file.data;
  return {
    description,
    role: workerRole ?? "custom",
    model: harness?.model ?? model,
    effort: harness?.reasoningLevel,
    ...file.data[OWN],
    instructions: file.body.trim(),
  };
}

/** @param {unknown} prompt a text, or `{ file }` in the tree @param {string} dir */
function promptText(prompt, dir) {
  if (typeof prompt === "string") return prompt;
  const named = /** @type {{ file?: string } | undefined} */ (prompt)?.file;
  const file = named ? path.join(dir, named) : undefined;
  return file && existsSync(file) ? readFileSync(file, "utf8") : undefined;
}

// One stage as the line runs it. A foreman stage is a command (`x-sketchcast.run`). Any other is
// an agent with the stage's prompt, and the playbook's `add` after it.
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
  const own = factory[OWN] ?? {};
  const blueprint = factory.blueprint ?? {};
  const all = blueprint.stages ?? {};
  const errors = [];
  const workers = Object.fromEntries(
    folders(path.join(dir, "workers")).map((name) => [name, readWorker(dir, name)]),
  );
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

  const books = blueprint[OWN]?.playbooks ?? {};
  /** @param {string} key */
  const owner = (key) => Object.keys(books).filter((name) => key.startsWith(`${name}-`));
  for (const key of Object.keys(all)) {
    if (key === INTAKE || ENDS.includes(key)) continue;
    const found = owner(key);
    if (found.length !== 1) {
      const names = Object.keys(books).join(", ");
      errors.push(
        `factory.yaml: blueprint.stages.${key}: its name starts with exactly one playbook and a dash (${names})`,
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
    // A name of another playbook or of no stage stays as it is, so an error can name it.
    /** @param {string} key */
    const local = (key) => (mine.has(key) ? key.slice(prefix.length) : key);
    /** @type {Record<string, Stage>} */
    const stages = {};
    for (const [key, stage] of Object.entries(all)) {
      if (!mine.has(key)) continue;
      const routes = routesOf(stage.to).map((route) => ({ ...route, stage: local(route.stage) }));
      stages[local(key)] = { ...lineStage(stage, foreman, dir), to: routes };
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
    intake: all[INTAKE] ? { ...lineStage(all[INTAKE], foreman, dir), edges: all[INTAKE].to } : {},
    playbooks,
    workers,
    treeErrors: errors,
  };
}

// Intake goes on to the first stage of the playbook and size it picked. Its edges in the
// blueprint name each of those stages, so a reader of the spec sees every way in.
// `startOf(playbook, size)` is that first stage, by its name in the playbook.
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
