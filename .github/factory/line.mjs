import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse as parseYaml } from "yaml";
import { prBody } from "./pr.mjs";
import { restore } from "./rework.mjs";
import { secretsIn } from "./secrets.mjs";
import { publish, render, sizeLines } from "./status.mjs";

export { secretsIn };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = process.env.FACTORY_CONFIG ? path.resolve(process.env.FACTORY_CONFIG) : HERE;
const ENDS = new Set(["ship", "blocked"]);
const GROW = "bigger";
const OUTCOMES = ["pass", "rework", "blocked", GROW];
const SKIP = "skip";
const WORK = ".factory";
const SECRETS = new Set(["GH_TOKEN", "GITHUB_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"]);
const REWORK_LABEL = "factory:rework";
const SECRET_FOUND = `${WORK}/secret-found`;
const HIDDEN_COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;

function visibleText(raw) {
  let text = String(raw ?? "").replace(INVISIBLE, "");
  let before;
  do {
    before = text;
    text = text.replace(HIDDEN_COMMENT, "");
  } while (text !== before);
  return text.trim();
}

export function requestText(title, body, answers = []) {
  const request = `# ${String(title ?? "").replace(INVISIBLE, "")}\n\n${visibleText(body)}\n`;
  const said = answers.map(visibleText).filter(Boolean);
  if (said.length === 0) return request;
  const comments = said.map((text, index) => `### Comment ${index + 1}\n\n${text}\n`);
  return `${request}\n## Answers from the owner\n\nThe owner added these comments to the issue, oldest first. They are part of the request. Where two disagree, the later one counts.\n\n${comments.join("\n")}`;
}

export function ownerAnswers(comments, owner) {
  return comments
    .filter((comment) => comment.user?.login === owner && comment.body?.trim())
    .map((comment) => comment.body);
}

function issueComments(repo, issue) {
  const asked = spawnSync(
    "gh",
    ["api", "--paginate", "--slurp", `repos/${repo}/issues/${issue}/comments?per_page=100`],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (asked.status !== 0) {
    throw new Error(`GitHub did not give the comments of issue ${issue}:\n${asked.stderr}`);
  }
  return JSON.parse(asked.stdout).flat();
}

function readWorker(dir, name) {
  const file = path.join(dir, "workers", name, "worker.md");
  if (!existsSync(file)) return undefined;
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(readFileSync(file, "utf8"));
  if (!match) return undefined;
  return { ...parseYaml(match[1]), instructions: match[2].trim() };
}

function resolveStage(stage, stations) {
  if (!stage.use) return stage;
  const { use, add, ...own } = stage;
  const base = stations[use];
  if (!base) return { ...own, unknownStation: use };
  return {
    ...base,
    ...own,
    sizes: { ...base.sizes, ...own.sizes },
    prompt: [base.prompt, add].filter(Boolean).join("\n"),
  };
}

function readFolder(dir, extension) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => file.endsWith(extension))
    .sort()
    .map((file) => [path.basename(file, extension), readFileSync(path.join(dir, file), "utf8")]);
}

export function pstackDir(config) {
  if (process.env.FACTORY_PSTACK) return path.resolve(process.env.FACTORY_PSTACK);
  return path.join(HERE, "../../.factory", `pstack-${String(config.pstack?.sha).slice(0, 12)}`);
}

export function fetchPstack(config) {
  const dir = pstackDir(config);
  if (existsSync(path.join(dir, "skills"))) return dir;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const args of [
    ["init", "-q"],
    ["fetch", "-q", "--depth", "1", config.pstack.repo, config.pstack.sha],
    ["checkout", "-q", "FETCH_HEAD"],
  ]) {
    const done = spawnSync("git", ["-C", dir, ...args], { encoding: "utf8" });
    if (done.status !== 0) {
      rmSync(dir, { recursive: true, force: true });
      throw new Error(`pstack: git ${args[0]} failed: ${done.stderr}`);
    }
  }
  return dir;
}

function readSkill(dir, name) {
  const file = path.join(dir, "skills", name, "SKILL.md");
  if (!existsSync(file)) return undefined;
  return readFileSync(file, "utf8")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .trim();
}

export function loadConfig(dir = CONFIG) {
  const config = parseYaml(readFileSync(path.join(dir, "factory.yaml"), "utf8"));
  const playbooks = {};
  for (const [name, text] of readFolder(path.join(dir, "playbooks"), ".yaml")) {
    const playbook = parseYaml(text);
    const stages = Object.fromEntries(
      Object.entries(playbook.stages ?? {}).map(([key, stage]) => [
        key,
        resolveStage(stage, config.stations ?? {}),
      ]),
    );
    playbooks[name] = { ...playbook, stages };
  }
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
  const workers = {};
  for (const stage of stages) {
    if (stage.worker) workers[stage.worker] ??= readWorker(dir, stage.worker);
  }
  const plugin = pstackDir(config);
  // A principle of the repo itself (.claude/skills/principle-*) comes before pstack's.
  const repo = path.join(HERE, "../../.claude");
  const principles = {};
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
    .map((command) => command.split(/\s+/)[0])
    .filter((file) => file.includes("/"));
  return {
    ...config,
    intake,
    playbooks,
    workers,
    principles,
    skills,
    judges: [...new Set(judges)],
    pstackDir: plugin,
    pstackFetched: existsSync(path.join(plugin, "skills")),
  };
}

export const intakeLine = (config) => ({
  ...config,
  start: "intake",
  stages: { intake: config.intake },
});

export const sizesOf = (config) => Object.keys(config.sizes ?? {});

export const fullSize = (config) => sizesOf(config).at(-1);

export function labelSize(config, labels) {
  const asked = String(labels ?? "")
    .split(",")
    .map((label) => label.trim());
  return sizesOf(config).findLast((size) => asked.includes(`factory:${size}`));
}

export function lineOf(config, name, size = fullSize(config)) {
  const playbook = config.playbooks[name];
  const sizes = sizesOf(config);
  const bigger = sizes[sizes.indexOf(size) + 1];
  const skipped = (key) => playbook.stages[key]?.sizes?.[size] === SKIP;
  const landing = (key) => {
    const seen = new Set();
    let at = key;
    while (skipped(at) && !seen.has(at)) {
      seen.add(at);
      at = playbook.stages[at].to?.find((route) => route.when === "pass")?.stage;
    }
    return at;
  };
  const stages = {};
  for (const [key, stage] of Object.entries(playbook.stages)) {
    if (skipped(key)) continue;
    const { sizes: variants, ...rest } = stage;
    const add = variants?.[size]?.add;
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
    start: landing(playbook.start),
    rework: landing(playbook.rework),
    stages,
    grow: bigger ? () => lineOf(config, name, bigger) : undefined,
  };
}

export function reworkLineOf(config, name, size) {
  const line = lineOf(config, name, size);
  return { ...line, start: line.rework };
}

export function sizeEffects(config, name, size) {
  const stages = Object.values(config.playbooks[name].stages);
  return {
    skipped: stages.filter((stage) => stage.sizes?.[size] === SKIP).map((stage) => stage.title),
    changed: stages
      .filter((stage) => stage.sizes?.[size]?.note)
      .map((stage) => ({ title: stage.title, note: stage.sizes[size].note })),
  };
}

function stageErrors(key, stage, config, label) {
  const errors = [];
  const at = `${label}: stages.${key}`;
  const names = Object.keys(config.stages);
  if (stage.unknownStation) {
    return [`${at}: uses "${stage.unknownStation}", which is no station in factory.yaml`];
  }
  if (ENDS.has(key)) errors.push(`${at}: "${key}" is the name of an end, pick another`);
  if (!stage.title) errors.push(`${at}: needs a title`);
  if (!stage.doing) errors.push(`${at}: needs "doing", the words the status comment shows`);
  if (Boolean(stage.worker) === Boolean(stage.run)) {
    errors.push(`${at}: needs exactly one of "worker" (an agent) or "run" (a command)`);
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
      for (const key of ["tools", "deny_tools"]) {
        if (worker[key] !== undefined && !Array.isArray(worker[key])) {
          errors.push(`workers/${stage.worker}: ${key} is a list of tool names`);
        }
      }
    }
    for (const name of stage.skills ?? []) {
      if (!config.skills[name]) errors.push(`${at}: pstack has no skill ${name}`);
    }
    if (!stage.prompt) errors.push(`${at}: an agent stage needs a prompt`);
    if (!stage.output?.startsWith(`${WORK}/`)) errors.push(`${at}: output is a file in ${WORK}/`);
  }
  const routes = Array.isArray(stage.to) ? stage.to : [];
  if (routes.length === 0) errors.push(`${at}: needs "to", a list of {when, stage}`);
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
      errors.push(`${at}: route to "${route.stage}", which is no stage and no end`);
    }
  }
  if (new Set(routes.map((r) => r.when)).size !== routes.length) {
    errors.push(`${at}: an outcome has two routes`);
  }
  return errors;
}

function reachable(config) {
  const seen = new Set();
  const open = [config.start];
  while (open.length > 0) {
    const key = open.pop();
    if (seen.has(key)) continue;
    seen.add(key);
    for (const route of config.stages[key]?.to ?? []) {
      if (route.when !== GROW) open.push(route.stage);
    }
  }
  return seen;
}

function lineErrors(line, label) {
  if (!line.stages || !line.stages[line.start]) {
    return [`${label}: start "${line.start}" is not a stage`];
  }
  const errors = Object.entries(line.stages).flatMap(([key, stage]) =>
    stageErrors(key, stage, line, label),
  );
  if (errors.length > 0) return errors;
  const seen = reachable(line);
  for (const key of Object.keys(line.stages)) {
    if (!seen.has(key)) errors.push(`${label}: stages.${key}: no route leads here`);
  }
  if (!seen.has("ship")) {
    errors.push(`${label}: no route leads to "ship", so no pull request can open`);
  }
  return errors;
}

function sizeErrors(config) {
  const sizes = sizesOf(config);
  if (sizes.length === 0) {
    return ["factory.yaml: needs `sizes`, the sizes intake picks from, the full line last"];
  }
  const errors = [];
  for (const size of sizes) {
    if (typeof config.sizes[size] !== "string" || !config.sizes[size].trim()) {
      errors.push(`factory.yaml: sizes.${size} needs a description, intake picks the size by it`);
    }
  }
  for (const [name, playbook] of Object.entries(config.playbooks)) {
    for (const [key, stage] of Object.entries(playbook.stages)) {
      const at = `playbooks/${name}.yaml: stages.${key}: sizes`;
      for (const [size, variant] of Object.entries(stage.sizes ?? {})) {
        if (!sizes.includes(size)) {
          errors.push(`${at}.${size}: is no size in factory.yaml`);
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

export function configErrors(config) {
  if (!config.pstack?.repo || !config.pstack?.sha) {
    return ["factory.yaml: pstack needs repo and sha, the pinned plugin the stations work by"];
  }
  if (!config.pstackFetched) {
    return [`pstack is not at ${config.pstackDir}. Fetch it: node .github/factory/line.mjs pstack`];
  }
  const errors = [];
  if (!Number.isInteger(config.limits?.rework_rounds) || config.limits.rework_rounds < 0) {
    errors.push("factory.yaml: limits.rework_rounds is a whole number, 0 or more");
  }
  const hosts = config.network?.allowed;
  const hostName = /^(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+$/;
  if (!Array.isArray(hosts) || hosts.length === 0 || !hosts.every((h) => hostName.test(h))) {
    errors.push("factory.yaml: network.allowed is a list of host names, like api.anthropic.com");
  }
  if (!config.defaults?.model) errors.push("factory.yaml: defaults.model is needed");
  if (!config.always?.trim()) {
    errors.push("factory.yaml: needs `always`, the standing criteria every change must meet");
  }
  errors.push(...sizeErrors(config));
  errors.push(...lineErrors(intakeLine(config), "factory.yaml"));
  const names = Object.keys(config.playbooks);
  if (names.length === 0) errors.push("playbooks/: needs at least one playbook");
  for (const name of names) {
    const label = `playbooks/${name}.yaml`;
    if (!config.playbooks[name].description) {
      errors.push(`${label}: needs a description, intake picks the playbook by it`);
    }
    const full = lineErrors(lineOf(config, name), label);
    errors.push(...full);
    for (const size of full.length === 0 ? sizesOf(config).slice(0, -1) : []) {
      errors.push(...lineErrors(lineOf(config, name, size), `${label}, size ${size}`));
    }
    if (!config.playbooks[name].stages[config.playbooks[name].rework]) {
      errors.push(`${label}: needs "rework", the stage the owner's review comments go back to`);
    }
  }
  return [...new Set(errors)];
}

export function runLine(first, io) {
  let line = first;
  const maxRounds = line.limits.rework_rounds + 1;
  let key = line.start;
  let round = 1;
  while (!ENDS.has(key)) {
    const stage = line.stages[key];
    const order = Object.keys(line.stages);
    io.begin(key, round, maxRounds);
    const result = io.exec(key, stage, round);
    const next = stage.to.find((route) => route.when === result.outcome)?.stage;
    if (next === undefined) {
      io.blocked(
        key,
        `${stage.title} ended with "${result.outcome}", and no route takes that.`,
        [],
      );
      return "blocked";
    }
    if (next === "blocked") {
      io.blocked(key, `${stage.title} needs you.`, result.problems);
      return "blocked";
    }
    if (result.outcome === GROW) {
      line = line.grow();
      io.grew(key, next, line, result.problems);
      key = next;
      continue;
    }
    const goesBack = next !== "ship" && order.indexOf(next) <= order.indexOf(key);
    if (goesBack && round >= maxRounds) {
      io.blocked(
        key,
        `Still not right after ${maxRounds} rounds. ${stage.title} found:`,
        result.problems,
      );
      return "blocked";
    }
    if (goesBack) {
      io.rework(key, next, round, result.problems);
      round += 1;
    } else {
      io.done(key, result);
    }
    key = next;
  }
  return "ship";
}

export const cleanEnv = (keep = []) =>
  Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !SECRETS.has(name) || keep.includes(name)),
  );

const tail = (text, lines) => String(text).trim().split("\n").slice(-lines).join("\n");

// A line that names what failed. A bare "Error" is often noise a passing test prints, so it counts
// only when no line names a failure.
const FAILURE =
  /\bFAIL\b|[×✗✘]|error TS\d+|AssertionError|Unused |not ok|looks different|do not match|over the budget/;
const NOISE = /\bError\b/;

export function failureOf(output) {
  const lines = String(output)
    .replaceAll(/\u001B\[[0-9;]*[A-Za-z]/g, "")
    .trim()
    .split("\n");
  const named = lines.filter((line) => FAILURE.test(line));
  const failed = (named.length > 0 ? named : lines.filter((line) => NOISE.test(line))).slice(0, 40);
  const end = lines.slice(-40);
  return failed.length > 0
    ? `${failed.join("\n")}\n\nThe end of the output:\n${end.join("\n")}`
    : end.join("\n");
}

// On CI, FACTORY_SANDBOX names sandbox.sh: every agent and every command of a station then runs
// in a network namespace whose only way out is the allowlist in factory.yaml, with no sudo.
export function sandboxed(command, args, sandbox = process.env.FACTORY_SANDBOX) {
  if (!sandbox) return [command, args];
  return [
    "sudo",
    ["-n", "-E", "env", `PATH=${process.env.PATH}`, sandbox, "exec", "--", command, ...args],
  ];
}

function shell(command, timeoutMinutes) {
  const done = spawnSync(...sandboxed("bash", ["-c", command]), {
    encoding: "utf8",
    env: cleanEnv(),
    timeout: timeoutMinutes * 60000,
    maxBuffer: 256 * 1024 * 1024,
  });
  const output = `${done.stdout ?? ""}${done.stderr ?? ""}`;
  console.log(tail(output, 60));
  return { ok: done.status === 0, timedOut: done.error?.code === "ETIMEDOUT", output };
}

function git(args) {
  const done = spawnSync("git", args, { encoding: "utf8" });
  if (done.status !== 0) throw new Error(`git ${args.join(" ")}: ${done.stderr}`);
  return done.stdout.trim();
}

function snapshot() {
  git(["add", "-A"]);
  return git(["write-tree"]);
}

function forbiddenEdits(before, after, mayEdit, protectedPaths) {
  if (before === after) return [];
  const changed = git(["diff", "--name-only", before, after]).split("\n").filter(Boolean);
  return changed.filter((file) => {
    if (protectedPaths.some((prefix) => file.startsWith(prefix))) return true;
    return mayEdit !== "all" && !mayEdit.some((prefix) => file.startsWith(prefix));
  });
}

function resultSchema(stage) {
  const text = { type: "string" };
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "outcome",
      "document",
      "problems",
      "notes",
      ...(stage.picks_playbook ? ["playbook"] : []),
      ...(stage.picks_size ? ["size", "size_reason"] : []),
    ],
    properties: {
      outcome: { type: "string", enum: stage.to.map((route) => route.when) },
      ...(stage.picks_playbook ? { playbook: { type: "string", enum: stage.picks_playbook } } : {}),
      ...(stage.picks_size
        ? { size: { type: "string", enum: stage.picks_size }, size_reason: text }
        : {}),
      document: text,
      title: text,
      problems: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "detail"],
          properties: { title: text, detail: text, where: text },
        },
      },
      notes: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "detail"],
          properties: { title: text, detail: text },
        },
      },
    },
  };
}

export function promptFor(config, stage, round) {
  const worker = config.workers[stage.worker];
  const outcomes = stage.to.map((route) => `\`${route.when}\``).join(", ");
  const parts = [worker.instructions];
  const principles = (worker.principles ?? []).map((name) => config.principles[name]);
  if (principles.length > 0) {
    parts.push(`## Principles you work by\n\n${principles.join("\n\n")}`);
  }
  parts.push(pstackSection(config, stage));
  parts.push(
    `## Rules for every station\n\n${config.rules.trim()}`,
    `## Always true\n\nEvery change must meet these standing criteria, whatever its spec says. One that the change breaks counts like a failed acceptance criterion.\n\n${config.always.trim()}`,
    `## Your stage: ${stage.title}\n\n${stage.prompt.trim()}`,
  );
  if (stage.picks_playbook) {
    const list = stage.picks_playbook
      .map((name) => `- \`${name}\`: ${config.playbooks[name].description.trim()}`)
      .join("\n");
    parts.push(
      `## Pick the playbook\n\n\`playbook\` names the line this request runs on. Pick the one that fits best:\n\n${list}`,
    );
  }
  if (stage.picks_size) {
    const list = stage.picks_size
      .map((name) => `- \`${name}\`: ${config.sizes[name].trim()}`)
      .join("\n");
    parts.push(
      `## Pick the size\n\n\`size\` says how much of the line this request gets. A smaller size skips stations or makes them lighter. Go through the list from the top and pick the first size whose description is fully true:\n\n${list}\n\nWhen you are not sure, pick the later one: a station too many costs minutes, a station too few costs a wrong change. \`size_reason\` is one short sentence for the owner: what in the request and the code made it this size.`,
    );
  }
  if (config.ownerReview) {
    parts.push(
      `## The owner sent this pull request back\n\nAn earlier run of the line made this change and opened a pull request. The owner read it and wants it changed. The change from that run is in the working tree. \`${WORK}/owner-review.md\` has the owner's comments. Each comment counts like an acceptance criterion: the change is not done until every one is dealt with.`,
    );
  }
  if (round > 1) {
    parts.push(
      `## This is round ${round}\n\nA station sent the work back after the last round. \`${WORK}/rework.md\` lists the problems it found. The change from the earlier round is still in the working tree.`,
    );
  }
  parts.push(
    `## How to finish\n\nYour last message is the result. \`outcome\` is one of ${outcomes}. The line saves \`document\` as \`${stage.output}\` for the next stations and the pull request. \`problems\` is an empty list unless your stage says to fill it.`,
    `## Notes for the owner\n\n\`notes\` is what the owner must see and decide before the merge: a defect you saw that your stage may not send back, a risk you could not close, a place where you left the spec or the plan. One entry per thing, with what you saw in \`detail\`. The line shows every note at the top of the pull request and gives it to the later stations as \`${WORK}/notes.md\`. Do not hide such a thing in \`document\`, and do not leave it for a later station to look at: a note is the only way it reaches the owner.\n\nThe line keeps every note of every station and round. Read \`${WORK}/notes.md\` first and do not repeat a note that is there. To correct or settle one, send a note with the same title: yours replaces it, so say what is true now. A choice the owner can see in the diff, such as a field name, is not a note. A test that failed once and passed again is not a note. An empty list means you add nothing to the notes that exist.`,
  );
  return parts.join("\n\n");
}

function pstackSection(config, stage) {
  const dir = config.pstackDir;
  const skills = (stage.skills ?? []).map(
    (name) => `- \`${name}\`: \`${dir}/skills/${name}/SKILL.md\``,
  );
  const lines = [
    `## pstack\n\nThis line works the pstack way. The plugin is at \`${dir}\`. Before you follow a pstack skill, read \`${dir}/docs/harness/claude-code.md\` once.`,
  ];
  if (skills.length > 0) {
    lines.push(
      `Your stage follows these pstack skills. Read each one in full and follow it, with the changes your stage names:\n\n${skills.join("\n")}`,
    );
  }
  lines.push(
    `Use subagents where a skill asks for them. Spawn every subagent in the foreground (\`run_in_background: false\`). Several Agent calls in one message run at the same time. Give a \`pstack:poteto-agent\` the path \`${dir}/skills/poteto-mode/SKILL.md\`.`,
    "Nobody can answer you. Where a skill says to ask the user or to wait for approval, decide yourself and write the decision in `document`. Where a skill says to commit, to open a pull request or to babysit one, do not: the line does that.",
    `The rule file \`pstack-models.md\` is not loaded here. These are its role lines:\n\n${config.pstack.models.trim()}`,
  );
  return lines.join("\n\n");
}

function stop(title, detail) {
  return { outcome: "blocked", document: "", problems: [{ title, detail }] };
}

function fakeAgent(stage) {
  if (process.env.FACTORY_FAKE_BIGGER && stage.to.some((route) => route.when === GROW)) {
    const title = `A fake ${stage.title} station found the change bigger`;
    return {
      outcome: GROW,
      document: "",
      notes: [],
      problems: [{ title, detail: "No agent ran" }],
    };
  }
  if (stage.names_pull_request) writeFileSync("factory-fake.txt", `fake change, ${Date.now()}\n`);
  return {
    outcome: "pass",
    document: `## Why\n\nA fake ${stage.title} station wrote this. No agent ran.`,
    title: "feat: fake change",
    notes: [],
    playbook: process.env.FACTORY_FAKE_PLAYBOOK || stage.picks_playbook?.[0],
    size: stage.picks_size?.at(-1),
    size_reason: "A fake intake picked the full line",
    problems: [],
  };
}

export function agentArgs(config, stage, round) {
  const worker = config.workers[stage.worker];
  const args = [
    "-p",
    promptFor(config, stage, round),
    "--model",
    worker.model ?? config.defaults.model,
    "--effort",
    worker.effort ?? config.defaults.effort,
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(resultSchema(stage)),
    "--dangerously-skip-permissions",
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--plugin-dir",
    config.pstackDir,
    "--max-budget-usd",
    String(stage.max_usd ?? config.defaults.max_usd),
  ];
  if (worker.tools) args.push("--tools", worker.tools.join(","));
  if (worker.deny_tools) args.push("--disallowedTools", worker.deny_tools.join(","));
  return args;
}

function runAgent(config, stage, round, totals) {
  if (process.env.FACTORY_FAKE) return fakeAgent(stage);
  const timeout = stage.timeout_minutes ?? config.defaults.timeout_minutes;
  const done = spawnSync(...sandboxed("claude", agentArgs(config, stage, round)), {
    encoding: "utf8",
    env: cleanEnv(["CLAUDE_CODE_OAUTH_TOKEN"]),
    timeout: timeout * 60000,
    maxBuffer: 256 * 1024 * 1024,
  });
  if (done.error?.code === "ETIMEDOUT") {
    return stop(`${stage.title} ran longer than ${timeout} minutes`, "The agent was stopped.");
  }
  let reply;
  try {
    reply = JSON.parse(done.stdout);
  } catch {
    return stop(
      `${stage.title}: the agent did not answer`,
      tail(`${done.error?.message ?? ""}\n${done.stdout ?? ""}${done.stderr ?? ""}`, 8),
    );
  }
  totals.agents += 1;
  totals.usd += reply.total_cost_usd ?? 0;
  totals.ms += reply.duration_ms ?? 0;
  totals.models ??= {};
  for (const [model, usage] of Object.entries(reply.modelUsage ?? {})) {
    totals.models[model] = (totals.models[model] ?? 0) + (usage.costUSD ?? 0);
  }
  if (reply.is_error || !reply.structured_output) {
    return stop(
      `${stage.title}: the agent ended without a result`,
      tail(reply.result ?? reply.subtype ?? "", 8),
    );
  }
  return { problems: [], notes: [], ...reply.structured_output };
}

function writeChange() {
  const file = `${WORK}/change.patch`;
  git(["add", "-A"]);
  const done = spawnSync("git", ["diff", "--cached", "--binary", "HEAD"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  if (done.stdout) writeFileSync(file, done.stdout);
  else rmSync(file, { force: true });
  return done.stdout ?? "";
}

function secretProblems() {
  const added = writeChange()
    .split("\n")
    .filter((line) => line.startsWith("+"))
    .join("\n");
  const orders = readdirSync(WORK)
    .filter((file) => file.endsWith(".md") || file.endsWith(".txt"))
    .map((file) => readFileSync(`${WORK}/${file}`, "utf8"))
    .join("\n");
  const values = [...SECRETS].map((name) => process.env[name]);
  return secretsIn(`${added}\n${orders}`, values).map((name) => ({
    title: `The change or a work order contains ${name}`,
    detail:
      "Nothing of this run is uploaded or pushed. Look at the run log, and change the secret if it is real.",
  }));
}

function execAgent(config, stage, round, totals) {
  const worker = config.workers[stage.worker];
  writeChange();
  const before = snapshot();
  const result = runAgent(config, stage, round, totals);
  const forbidden = forbiddenEdits(before, snapshot(), worker.may_edit, [
    ...(config.limits.protected ?? []),
    ...config.judges,
  ]);
  if (forbidden.length > 0) {
    return stop(
      `${stage.title} changed files it may not change`,
      forbidden.slice(0, 20).join(", "),
    );
  }
  if (result.outcome === GROW && snapshot() !== before) {
    return stop(
      `${stage.title} asked for a bigger line and changed files`,
      "A station that finds the change bigger leaves the working tree as it was.",
    );
  }
  if (stage.names_pull_request && round > 1 && result.outcome === "pass" && snapshot() === before) {
    return {
      ...stop(
        `${stage.title} changed nothing after the work was sent back`,
        `The station answered the problems in \`${WORK}/rework.md\` without a change to the code. Its answer:\n\n${tail(result.document, 40)}`,
      ),
      notes: result.notes,
    };
  }
  if (result.document) writeFileSync(stage.output, `${result.document.trim()}\n`);
  if (stage.names_pull_request && result.title) {
    writeFileSync(`${WORK}/pr-title.txt`, `${result.title.trim()}\n`);
  }
  if (result.outcome !== "pass" || process.env.FACTORY_FAKE) return result;
  for (const command of stage.after ?? []) {
    const ran = shell(command, 10);
    if (!ran.ok) {
      const canRework = stage.to.some((route) => route.when === "rework");
      return {
        ...result,
        outcome: canRework ? "rework" : "blocked",
        problems: [
          { title: `\`${command}\` failed after ${stage.title}`, detail: tail(ran.output, 25) },
        ],
      };
    }
  }
  return result;
}

export function execCommand(config, stage) {
  if (process.env.FACTORY_FAKE) return { outcome: "pass", document: "", problems: [] };
  const timeout = stage.timeout_minutes ?? config.defaults.timeout_minutes;
  const ran = shell(stage.run, timeout);
  if (ran.ok) return { outcome: "pass", document: "", problems: [] };
  if (!ran.timedOut) {
    console.log(
      `\`${stage.run}\` failed. Running it once more to tell a flaky test from a real failure.`,
    );
    if (shell(stage.run, timeout).ok) {
      const title = `\`${stage.run}\` failed once and passed on the second run`;
      return {
        outcome: "pass",
        document: "",
        problems: [],
        notes: [{ title, detail: `A flaky test, not this change:\n\n${failureOf(ran.output)}` }],
      };
    }
  }
  const title = ran.timedOut
    ? `\`${stage.run}\` ran longer than ${timeout} minutes`
    : `\`${stage.run}\` failed twice in a row`;
  return { outcome: "rework", document: "", problems: [{ title, detail: failureOf(ran.output) }] };
}

const sameNote = (title) =>
  title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, " ")
    .trim();

export function mergeNotes(notes, added, from) {
  const fresh = added.map((note) => ({ ...note, from }));
  const titles = new Set(fresh.map((note) => sameNote(note.title)));
  return [...fresh, ...notes.filter((note) => !titles.has(sameNote(note.title)))];
}

export function notesText(notes) {
  if (notes.length === 0) return "";
  const body = notes
    .map((note) => `- **${note.title}** (${note.from}). ${note.detail.trim()}`)
    .join("\n");
  return `${body}\n`;
}

function writeRework(from, round, problems) {
  const body = problems
    .map((p) => `## ${p.title}\n\n${p.where ? `Where: \`${p.where}\`\n\n` : ""}${p.detail}\n`)
    .join("\n");
  writeFileSync(
    `${WORK}/rework.md`,
    `# Rework after round ${round}\n\n${from} sent these problems back. Fix every one.\n\n${body}`,
  );
  appendFileSync(
    `${WORK}/rework-history.md`,
    `# Round ${round}: sent back by ${from}\n\n${body}\n`,
  );
}

const stationsOf = (stages) =>
  Object.entries(stages).map(([key, stage]) => ({
    key,
    title: stage.title,
    doing: stage.doing,
    status: "todo",
  }));

function newState(config, ownerReview) {
  const restoring = {
    key: "restore",
    title: "Your review",
    doing: "reading your review comments and putting the change back",
    status: "todo",
  };
  const stations = [
    { key: "setup", title: "Setup", doing: "", status: "done" },
    ...(ownerReview ? [restoring] : []),
    ...stationsOf(intakeLine(config).stages),
    {
      key: "ship",
      title: "Pull request",
      doing: "opening the pull request with the video",
      status: "todo",
    },
  ];
  return {
    repo: process.env.GH_REPO,
    issue: process.env.ISSUE,
    runUrl: process.env.RUN_URL,
    trigger: process.env.TRIGGER || undefined,
    commentId: process.env.COMMENT_ID || undefined,
    stations,
    reworks: [],
    notes: [],
    totals: { agents: 0, usd: 0, ms: 0, models: {} },
  };
}

function storedPlaybook(config) {
  const file = `${WORK}/playbook.txt`;
  const name = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  return config.playbooks[name] ? name : undefined;
}

function storedSize(config) {
  const file = `${WORK}/size.txt`;
  if (!existsSync(file)) return undefined;
  const [name, ...why] = readFileSync(file, "utf8").trim().split("\n");
  return config.sizes[name] ? { name, why: why.join(" ").trim() } : undefined;
}

function runFactory(base) {
  const ownerReview = process.env.TRIGGER === REWORK_LABEL;
  const config = { ...base, ownerReview };
  mkdirSync(WORK, { recursive: true });
  rmSync(`${WORK}/rework.md`, { force: true });
  const state = newState(config, ownerReview);
  const station = (key) => state.stations.find((s) => s.key === key);
  const started = {};
  const spentAt = {};
  const modelsAt = {};
  let last;
  const save = () => {
    publish(state);
    writeFileSync(`${WORK}/state.json`, JSON.stringify(state, null, 2));
  };
  const modelsOf = (key) =>
    Object.fromEntries(
      Object.entries(state.totals.models ?? {})
        .map(([model, spent]) => [model, +(spent - (modelsAt[key]?.[model] ?? 0)).toFixed(2)])
        .filter(([, spent]) => spent > 0),
    );
  const io = {
    begin(key, round, rounds) {
      Object.assign(station(key), { status: "doing", round, rounds });
      started[key] = Date.now();
      spentAt[key] = state.totals.usd;
      modelsAt[key] = { ...state.totals.models };
      console.log(`\n=== ${station(key).title}, round ${round} ===`);
      save();
    },
    exec(key, stage, round) {
      const result = stage.run
        ? execCommand(config, stage)
        : execAgent(config, stage, round, state.totals);
      console.log(`outcome: ${result.outcome}, problems: ${result.problems.length}`);
      for (const problem of result.problems) console.log(`- ${problem.title}: ${problem.detail}`);
      const from = station(key).title;
      state.notes = mergeNotes(state.notes, result.notes ?? [], from);
      for (const note of result.notes ?? []) console.log(`note: ${note.title}: ${note.detail}`);
      writeFileSync(`${WORK}/notes.md`, notesText(state.notes));
      last = result;
      return result;
    },
    done(key) {
      const seconds = Math.round((Date.now() - started[key]) / 1000);
      const took = seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
      const usd = state.totals.usd - spentAt[key];
      const note = usd > 0 ? `${took} · $${usd.toFixed(2)}` : took;
      const models = modelsOf(key);
      console.log(`cost by model: ${JSON.stringify(models)}`);
      Object.assign(station(key), { status: "done", note, models });
    },
    grew(key, next, line, problems) {
      const from = state.size.name;
      const why = problems[0]?.title ?? "it gave no reason";
      console.log(`${station(key).title} found the change bigger than ${from}: ${why}`);
      setSize(line.size, `started as ${from}`, { by: station(key).title, from, why });
      show(line, next);
    },
    rework(key, next, round, problems) {
      console.log(`cost by model: ${JSON.stringify(modelsOf(key))}`);
      writeRework(station(key).title, round, problems);
      state.reworks.push({ round, from: station(key).title, to: station(next).title, problems });
      const from = state.stations.findIndex((s) => s.key === next);
      for (const later of state.stations.slice(from)) later.status = "todo";
    },
    blocked(key, reason, problems) {
      station(key).status = "failed";
      state.blocked = { reason, problems };
    },
  };
  let shownKeys = [];
  const show = (line, start) => {
    const shown = stationsOf(line.stages);
    const fresh = shown.slice(shown.findIndex((s) => s.key === start));
    const kept = state.stations.filter((s) => !shownKeys.includes(s.key));
    kept.splice(-1, 0, ...fresh);
    shownKeys = fresh.map((s) => s.key);
    state.stations = kept;
  };
  const setSize = (size, why, grew) => {
    state.size = {
      name: size,
      why,
      full: fullSize(config),
      ...sizeEffects(config, state.playbook.name, size),
      ...(grew ? { grew } : {}),
    };
    writeFileSync(`${WORK}/size.txt`, `${size}\n${why}\n`);
    const lines = [`Playbook: **${state.playbook.name}**`, ...sizeLines(state.size)];
    writeFileSync(`${WORK}/route.md`, `${lines.join("\n\n")}\n`);
  };
  const finish = (ended) => {
    let end = ended;
    rmSync(SECRET_FOUND, { force: true });
    const secrets = secretProblems();
    if (secrets.length > 0) {
      writeFileSync(SECRET_FOUND, "");
      state.stations.at(-1).status = "failed";
      state.blocked = { reason: "The line found a secret in its own output.", problems: secrets };
      end = "blocked";
    }
    save();
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(state));
    return end;
  };

  const from = process.env.FACTORY_FROM;
  let name = from ? storedPlaybook(config) : undefined;
  if (from && !config.playbooks[name]?.stages[from]) {
    throw new Error(`--from ${from}: the run has no playbook with that stage`);
  }
  if (ownerReview && !existsSync(`${WORK}/owner-review.md`)) {
    io.begin("restore", 1, 1);
    const problems = restore({
      repo: state.repo,
      issue: state.issue,
      token: process.env.GH_TOKEN,
      work: WORK,
    });
    for (const problem of problems) console.log(`- ${problem.title}: ${problem.detail}`);
    if (problems.length > 0) {
      io.blocked("restore", "The pull request could not be sent back.", problems);
      return finish("blocked");
    }
    io.done("restore");
  }
  if (ownerReview) {
    state.stations = state.stations.filter((s) => s.key !== "restore" || s.status === "done");
    name = storedPlaybook(config);
  }
  let picked = storedSize(config);
  if (name) {
    state.stations = state.stations.filter((s) => s.key !== "intake");
  } else {
    if (runLine(intakeLine(config), io) === "blocked") return finish("blocked");
    name = last.playbook;
    writeFileSync(`${WORK}/playbook.txt`, `${name}\n`);
    picked = config.sizes[last.size] ? { name: last.size, why: last.size_reason ?? "" } : undefined;
  }
  const asked = labelSize(config, process.env.ISSUE_LABELS);
  const size = asked ?? picked?.name ?? fullSize(config);
  const overruled = asked && picked && picked.name !== asked;
  const label = `your \`factory:${asked}\` label`;
  const why = overruled ? `${label}. Intake picked ${picked.name}: ${picked.why}` : label;
  const line = ownerReview ? reworkLineOf(config, name, size) : lineOf(config, name, size);
  if (from && !line.stages[from]) {
    throw new Error(`--from ${from}: the ${name} playbook does not run that stage at size ${size}`);
  }
  if (from) line.start = from;
  if (process.env.FACTORY_ONLY) {
    const only = line.stages[line.start];
    const to = only.to.map((r) => ({ ...r, stage: r.stage === "blocked" ? "blocked" : "ship" }));
    line.stages = { ...line.stages, [line.start]: { ...only, to } };
  }
  state.playbook = { name, description: config.playbooks[name].description.trim() };
  setSize(size, asked ? why : (picked?.why ?? ""));
  show(line, line.start);
  console.log(`\nPlaybook: ${name}, size: ${size}`);
  return finish(runLine(line, io));
}

function copyInto(out, files) {
  for (const file of files) {
    if (existsSync(file)) copyFileSync(file, path.join(out, path.basename(file)));
  }
}

function collect(out) {
  mkdirSync(path.join(out, "shots"), { recursive: true });
  copyInto(out, [`${WORK}/state.json`, `${WORK}/status.md`]);
  if (existsSync(SECRET_FOUND)) return;
  const orders = existsSync(WORK)
    ? readdirSync(WORK).filter((file) => file.endsWith(".md") || file.endsWith(".txt"))
    : [];
  copyInto(out, [
    ...orders.map((file) => `${WORK}/${file}`),
    ".verify/proof.webm",
    ".verify/report.md",
  ]);
  writeFileSync(path.join(out, "change.patch"), writeChange());
  if (existsSync(".verify/shots")) {
    copyInto(
      path.join(out, "shots"),
      readdirSync(".verify/shots")
        .filter((file) => file.endsWith(".png"))
        .map((file) => `.verify/shots/${file}`),
    );
  }
  writeFileSync(path.join(out, "pr-body.md"), prBody({ out, issue: process.env.ISSUE }));
}

function ready(out) {
  const has = (file) =>
    existsSync(path.join(out, file)) && readFileSync(path.join(out, file)).length > 0;
  if (!has("change.patch")) throw new Error("The line shipped, but no file changed.");
  if (!has("proof.webm") || !has("report.md")) {
    throw new Error("The line shipped without a proof video or a report.");
  }
  const gif = spawnSync(
    "ffmpeg",
    [
      "-loglevel",
      "error",
      "-y",
      "-t",
      "90",
      "-i",
      path.join(out, "proof.webm"),
      "-vf",
      "fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse",
      path.join(out, "proof.gif"),
    ],
    { encoding: "utf8" },
  );
  if (gif.status !== 0) throw new Error(`ffmpeg could not make the preview: ${gif.stderr}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv[2] === "pstack") {
    const raw = parseYaml(readFileSync(path.join(CONFIG, "factory.yaml"), "utf8"));
    console.log(`pstack is at ${fetchPstack(raw)}`);
    process.exit(0);
  }
  const config = loadConfig();
  const errors = configErrors(config);
  if (errors.length > 0) {
    console.error(`The factory config has ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(2);
  }
  const command = process.argv[2];
  if (command === "collect" || command === "ready") {
    const out = path.resolve(process.argv[3] ?? "");
    if (!process.argv[3]) throw new Error(`usage: node line.mjs ${command} <dir>`);
    if (command === "collect") collect(out);
    else ready(out);
  } else if (command === "request") {
    mkdirSync(WORK, { recursive: true });
    const { GH_REPO: repo = "", GH_TOKEN: token, ISSUE: issue = "" } = process.env;
    const answers =
      token && /^\d+$/.test(issue)
        ? ownerAnswers(issueComments(repo, issue), repo.split("/")[0])
        : [];
    writeFileSync(
      `${WORK}/issue.md`,
      requestText(process.env.ISSUE_TITLE, process.env.ISSUE_BODY, answers),
    );
  } else if (command === "check") {
    console.log(
      "The factory config is fine. Every request goes through intake. Intake picks a playbook and a size:",
    );
    const wide = (text, width) => text.padEnd(width);
    const names = Object.keys(config.playbooks);
    const nameWidth = Math.max(...names.map((name) => name.length));
    const sizeWidth = Math.max(...sizesOf(config).map((size) => size.length));
    for (const name of names) {
      for (const size of sizesOf(config)) {
        const stages = lineOf(config, name, size).stages;
        const lighter = config.playbooks[name].stages;
        const stations = Object.keys(stages).map((key) =>
          lighter[key].sizes?.[size]?.note ? `${key} (${lighter[key].sizes[size].note})` : key,
        );
        console.log(
          `- ${wide(name, nameWidth)}  ${wide(size, sizeWidth)}  ${stations.join(" → ")} → ship`,
        );
      }
    }
  } else if (command === "run") {
    process.exit(runFactory(config) === "ship" ? 0 : 1);
  } else {
    console.error("usage: node line.mjs <pstack|check|request|run|collect|ready>");
    process.exit(2);
  }
}
