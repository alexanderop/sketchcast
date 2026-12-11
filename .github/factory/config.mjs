// @ts-check
// The factory config as the line runs it: the tree with its principles and pstack skills, the
// line of each playbook at each size, and every problem the config has.
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { CONFIG, gitAt, HERE, WORK } from "./shared.mjs";
import { ENDS as END_STAGES, intakeErrors, OWN, readTree } from "./tree.mjs";
/** @import { Config, Line, Stage } from "./shapes.mjs" */

export const ENDS = new Set(END_STAGES);
export const GROW = "bigger";
const OUTCOMES = ["pass", "rework", "blocked", GROW];
const SKIP = "skip";

/** @param {{ pstack?: { sha?: string } }} config */
function pstackDir(config) {
  if (process.env.FACTORY_PSTACK) return path.resolve(process.env.FACTORY_PSTACK);
  return path.join(HERE, "../../.factory", `pstack-${String(config.pstack?.sha).slice(0, 12)}`);
}

/** @param {{ pstack?: { repo?: string, sha?: string } }} config @returns {string} its folder */
export function fetchPstack(config) {
  const dir = pstackDir(config);
  if (existsSync(path.join(dir, "skills"))) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const args of [
    ["init", "-q"],
    ["fetch", "-q", "--depth", "1", String(config.pstack?.repo), String(config.pstack?.sha)],
    ["checkout", "-q", "FETCH_HEAD"],
  ]) {
    const done = gitAt(dir, args);
    if (!done.ok) {
      rmSync(dir, { recursive: true, force: true });
      throw new Error(`pstack: git ${args[0]} failed: ${done.err}`);
    }
  }
  return dir;
}

/** @param {string} dir @param {string} name */
function readSkill(dir, name) {
  const file = path.join(dir, "skills", name, "SKILL.md");
  if (!existsSync(file)) return undefined;
  return readFileSync(file, "utf8")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .trim();
}

/** @param {string} [dir] @returns {Config} */
export function loadConfig(dir = CONFIG) {
  const config = readTree(dir);
  const { playbooks, workers } = config;
  /** @type {Stage} */
  const intake = {
    ...config.intake,
    picks_playbook: Object.keys(playbooks),
    picks_size: Object.keys(config.sizes ?? {}),
    to: [
      { when: "pass", stage: "ship" },
      { when: "blocked", stage: "blocked" },
    ],
  };
  const stages = [intake, ...Object.values(playbooks).flatMap((p) => Object.values(p.stages))];
  const plugin = pstackDir(config);
  // A principle of the repo itself (.claude/skills/principle-*) comes before pstack's.
  const repo = path.join(HERE, "../../.claude");
  /** @type {Record<string, string | undefined>} */
  const principles = {};
  /** @type {Record<string, string | undefined>} */
  const skills = {};
  for (const worker of Object.values(workers)) {
    for (const name of worker?.principles ?? []) {
      principles[name] ??=
        readSkill(repo, `principle-${name}`) ?? readSkill(plugin, `principle-${name}`);
    }
  }
  for (const stage of stages) {
    for (const name of stage.skills ?? []) skills[name] ??= readSkill(plugin, name) && name;
  }
  const judges = stages
    .flatMap((stage) => stage.after ?? [])
    .map((command) => command.split(/\s+/)[0] ?? "")
    .filter((file) => file.includes("/"));
  return {
    ...config,
    intake,
    principles,
    skills,
    judges: [...new Set(judges)],
    pstackDir: plugin,
    pstackFetched: existsSync(path.join(plugin, "skills")),
  };
}

/** @param {Config} config @returns {Line} */
export const intakeLine = (config) => ({
  ...config,
  prefix: "",
  start: "intake",
  stages: { intake: config.intake },
});

/** @param {Config} config */
export const sizesOf = (config) => Object.keys(config.sizes ?? {});

/** @param {Config} config */
export const fullSize = (config) => sizesOf(config).at(-1);

/** @param {Config} config @param {string | undefined} labels the issue's labels, comma separated */
export function labelSize(config, labels) {
  const asked = new Set(
    String(labels ?? "")
      .split(",")
      .map((label) => label.trim()),
  );
  return sizesOf(config).findLast((size) => asked.has(`factory:${size}`));
}

/** @param {Config} config @param {string} name @param {string} [size] @returns {Line} */
export function lineOf(config, name, size = fullSize(config)) {
  const playbook = /** @type {import("./shapes.mjs").Playbook} */ (config.playbooks[name]);
  const sizes = sizesOf(config);
  const bigger = sizes[sizes.indexOf(String(size)) + 1];
  /** @param {string} key */
  const skipped = (key) => playbook.stages[key]?.sizes?.[String(size)] === SKIP;
  /** @param {string} key @returns {string} */
  const landing = (key) => {
    const seen = new Set();
    let at = key;
    while (skipped(at) && !seen.has(at)) {
      seen.add(at);
      at = String(playbook.stages[at]?.to?.find((route) => route.when === "pass")?.stage);
    }
    return at;
  };
  /** @type {Record<string, Stage>} */
  const stages = {};
  for (const [key, stage] of Object.entries(playbook.stages)) {
    if (skipped(key)) continue;
    const { sizes: variants, ...rest } = stage;
    const variant = variants?.[String(size)];
    const add = typeof variant === "object" ? variant.add : undefined;
    const routes = Array.isArray(stage.to) ? stage.to : [];
    stages[key] = {
      ...rest,
      ...(add ? { prompt: [stage.prompt, add].filter(Boolean).join("\n") } : {}),
      to: routes
        .filter((route) => route.when !== GROW || bigger)
        .map((route) => (route.when === GROW ? route : { ...route, stage: landing(route.stage) })),
    };
  }
  return {
    ...config,
    size,
    prefix: playbook.prefix,
    start: landing(playbook.start),
    rework: landing(playbook.rework),
    stages,
    grow: bigger ? () => lineOf(config, name, bigger) : undefined,
  };
}

/** @param {Config} config @param {string} name @param {string} [size] @returns {Line} */
export function reworkLineOf(config, name, size) {
  const line = lineOf(config, name, size);
  return { ...line, start: String(line.rework) };
}

/** What a size leaves out and makes lighter, for the status comment. @param {Config} config @param {string} name @param {string} size */
export function sizeEffects(config, name, size) {
  const stages = Object.values(config.playbooks[name]?.stages ?? {});
  /** @param {Stage} stage */
  const variant = (stage) => stage.sizes?.[size];
  return {
    skipped: stages.filter((stage) => variant(stage) === SKIP).map((stage) => stage.title),
    changed: stages.flatMap((stage) => {
      const found = variant(stage);
      return typeof found === "object" && found.note
        ? [{ title: stage.title, note: found.note }]
        : [];
    }),
  };
}

/** @param {string} key @param {Stage} stage @param {Line} config @param {string} label */
function stageErrors(key, stage, config, label) {
  const errors = [];
  const at = `${label}: stages.${config.prefix ?? ""}${key}`;
  const names = Object.keys(config.stages);
  if (ENDS.has(key)) errors.push(`${at}: "${key}" is the name of an end, pick another`);
  if (!stage.title) errors.push(`${at}: needs a displayName`);
  if (!stage.doing) errors.push(`${at}: needs a description, the words the status comment shows`);
  if (Boolean(stage.worker) === Boolean(stage.run)) {
    errors.push(
      `${at}: needs exactly one of "worker" (an agent) or "worker: ${config.foreman}" with "${OWN}.run" (a command)`,
    );
  }
  if (stage.worker) {
    const worker = config.workers[stage.worker];
    if (!worker) {
      errors.push(`${at}: workers/${stage.worker}/worker.md is missing or has no frontmatter`);
    } else if (worker.may_edit !== "all" && !Array.isArray(worker.may_edit)) {
      errors.push(`workers/${stage.worker}: may_edit is "all" or a list of path prefixes`);
    } else {
      for (const name of worker.principles ?? []) {
        if (!config.principles[name]) {
          errors.push(
            `workers/${stage.worker}: neither .claude/skills nor pstack has principle-${name}`,
          );
        }
      }
      for (const key of /** @type {const} */ (["tools", "deny_tools"])) {
        if (worker[key] !== undefined && !Array.isArray(worker[key])) {
          errors.push(`workers/${stage.worker}: ${key} is a list of tool names`);
        }
      }
    }
    for (const name of stage.skills ?? []) {
      if (!config.skills[name]) errors.push(`${at}: pstack has no skill ${name}`);
    }
    if (!stage.prompt) errors.push(`${at}: an agent stage needs a prompt`);
    if (!stage.output?.startsWith(`${WORK}/`)) {
      errors.push(`${at}: ${OWN}.output is a file in ${WORK}/`);
    }
  }
  const routes = Array.isArray(stage.to) ? stage.to : [];
  if (routes.length === 0) errors.push(`${at}: needs "to", a list of {stage, when}`);
  for (const route of routes) {
    if (!OUTCOMES.includes(route.when)) {
      errors.push(`${at}: when "${route.when}" is not one of ${OUTCOMES.join(", ")}`);
    }
    if (stage.run && route.when === "blocked") {
      errors.push(`${at}: a command ends with pass or rework, never blocked`);
    }
    if (route.when === GROW) {
      if (!config.grow?.().stages[route.stage]) {
        errors.push(
          `${at}: "${GROW}" goes to "${route.stage}", which is no stage of the next size`,
        );
      }
    } else if (!names.includes(route.stage) && !ENDS.has(route.stage)) {
      errors.push(
        `${at}: route to "${route.stage}", which is no stage of this playbook and no end`,
      );
    }
  }
  if (new Set(routes.map((r) => r.when)).size !== routes.length) {
    errors.push(`${at}: an outcome has two routes`);
  }
  return errors;
}

/** @param {Line} config */
function reachable(config) {
  const seen = new Set();
  const open = [config.start];
  while (open.length > 0) {
    const key = /** @type {string} */ (open.pop());
    if (seen.has(key)) continue;
    seen.add(key);
    for (const route of config.stages[key]?.to ?? []) {
      if (route.when !== GROW) open.push(route.stage);
    }
  }
  return seen;
}

/** @param {Line} line @param {string} label @returns {string[]} */
function lineErrors(line, label) {
  if (!line.stages || !line.stages[line.start]) {
    return [`${label}: start "${line.start}" is not a stage of it`];
  }
  const errors = Object.entries(line.stages).flatMap(([key, stage]) =>
    stageErrors(key, stage, line, label),
  );
  if (errors.length > 0) return errors;
  const seen = reachable(line);
  for (const key of Object.keys(line.stages)) {
    if (!seen.has(key)) errors.push(`${label}: stages.${line.prefix}${key}: no route leads here`);
  }
  if (!seen.has("ship")) {
    errors.push(`${label}: no route leads to "ship", so no pull request can open`);
  }
  return errors;
}

/** @param {Config} config */
function sizeErrors(config) {
  const sizes = sizesOf(config);
  if (sizes.length === 0) {
    return [
      `factory.yaml: needs \`${OWN}.sizes\`, the sizes intake picks from, the full line last`,
    ];
  }
  const errors = [];
  for (const size of sizes) {
    const description = config.sizes?.[size];
    if (typeof description !== "string" || !description.trim()) {
      errors.push(
        `factory.yaml: ${OWN}.sizes.${size} needs a description, intake picks the size by it`,
      );
    }
  }
  for (const playbook of Object.values(config.playbooks)) {
    for (const [key, stage] of Object.entries(playbook.stages)) {
      const at = `factory.yaml: blueprint.stages.${playbook.prefix}${key}: ${OWN}.sizes`;
      for (const [size, variant] of Object.entries(stage.sizes ?? {})) {
        if (!sizes.includes(size)) {
          errors.push(`${at}.${size}: is no size of ${OWN}.sizes`);
        } else if (size === sizes.at(-1)) {
          errors.push(`${at}.${size}: the last size is the full line, it changes no stage`);
        } else if (variant === SKIP) {
          if (!stage.to?.some((route) => route.when === "pass")) {
            errors.push(`${at}.${size}: a skipped stage needs a "pass" route, the line takes it`);
          }
        } else if (!variant?.note || !variant?.add) {
          errors.push(
            `${at}.${size}: is "${SKIP}", or "note" (words for the owner) and "add" (sentences for the agent)`,
          );
        }
      }
    }
  }
  return errors;
}

/** Every problem of the config, one line each. An empty list means the line can run. @param {Config} config */
export function configErrors(config) {
  if (config.treeErrors.length > 0) return config.treeErrors;
  if (!config.pstack?.repo || !config.pstack?.sha) {
    return [`factory.yaml: ${OWN}.pstack needs repo and sha, the pinned plugin the stages work by`];
  }
  if (!config.pstackFetched) {
    return [`pstack is not at ${config.pstackDir}. Fetch it: node .github/factory/line.mjs pstack`];
  }
  const errors = [];
  if (!Number.isInteger(config.limits?.rework_rounds) || config.limits.rework_rounds < 0) {
    errors.push(`factory.yaml: ${OWN}.limits.rework_rounds is a whole number, 0 or more`);
  }
  const hosts = config.network?.allowed;
  const hostName = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/;
  if (!Array.isArray(hosts) || hosts.length === 0 || !hosts.every((h) => hostName.test(h))) {
    errors.push(
      "factory.yaml: networkPolicy.allowedHosts is a list of host names, like api.anthropic.com",
    );
  }
  if (!config.defaults?.model) errors.push("factory.yaml: workerDefaults.harness.model is needed");
  if (!config.always?.trim()) {
    errors.push(
      `factory.yaml: needs \`${OWN}.always\`, the standing criteria every change must meet`,
    );
  }
  errors.push(...sizeErrors(config));
  errors.push(...lineErrors(intakeLine(config), "factory.yaml: blueprint"));
  const names = Object.keys(config.playbooks);
  if (names.length === 0) {
    errors.push(`factory.yaml: blueprint.${OWN}.playbooks needs at least one playbook`);
  }
  for (const name of names) {
    const label = `factory.yaml: playbook ${name}`;
    const playbook = /** @type {import("./shapes.mjs").Playbook} */ (config.playbooks[name]);
    if (!playbook.description) {
      errors.push(`${label}: needs a description, intake picks the playbook by it`);
    }
    const full = lineErrors(lineOf(config, name), label);
    errors.push(...full);
    for (const size of full.length === 0 ? sizesOf(config).slice(0, -1) : []) {
      errors.push(...lineErrors(lineOf(config, name, size), `${label}, size ${size}`));
    }
    if (!playbook.stages[playbook.rework]) {
      errors.push(`${label}: needs "rework", the stage the owner's review comments go back to`);
    }
  }
  if (errors.length === 0)
    errors.push(...intakeErrors(config, (name, size) => lineOf(config, name, size).start));
  return [...new Set(errors)];
}
