import { spawnSync } from "node:child_process";
import {
  appendFileSync,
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
import { restore } from "./rework.mjs";
import { publish, render } from "./status.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENDS = new Set(["ship", "blocked"]);
const OUTCOMES = ["pass", "rework", "blocked"];
const WORK = ".factory";
const SECRETS = new Set(["GH_TOKEN", "GITHUB_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"]);
const REWORK_LABEL = "factory:rework";
const HIDDEN_COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u{E0000}-\u{E007F}]/gu;

export function requestText(title, body) {
  let text = String(body ?? "").replace(INVISIBLE, "");
  let before;
  do {
    before = text;
    text = text.replace(HIDDEN_COMMENT, "");
  } while (text !== before);
  return `# ${String(title ?? "").replace(INVISIBLE, "")}\n\n${text.trim()}\n`;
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
  return { ...base, ...own, prompt: [base.prompt, add].filter(Boolean).join("\n") };
}

function readFolder(dir, extension) {
  const folder = path.join(dir);
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((file) => file.endsWith(extension))
    .sort()
    .map((file) => [path.basename(file, extension), readFileSync(path.join(folder, file), "utf8")]);
}

export function loadConfig(dir = HERE) {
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
  const principles = Object.fromEntries(
    readFolder(path.join(dir, "principles"), ".md").map(([name, text]) => [name, text.trim()]),
  );
  return { ...config, intake, playbooks, workers, principles };
}

export const intakeLine = (config) => ({
  ...config,
  start: "intake",
  stages: { intake: config.intake },
});

export const lineOf = (config, name) => ({
  ...config,
  start: config.playbooks[name].start,
  stages: config.playbooks[name].stages,
});

export const reworkLineOf = (config, name) => ({
  ...lineOf(config, name),
  start: config.playbooks[name].rework,
});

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
          errors.push(`workers/${stage.worker}: principles/${name}.md is missing`);
        }
      }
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
    if (!names.includes(route.stage) && !ENDS.has(route.stage)) {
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
    for (const route of config.stages[key]?.to ?? []) open.push(route.stage);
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

export function configErrors(config) {
  const errors = [];
  if (!Number.isInteger(config.limits?.rework_rounds) || config.limits.rework_rounds < 0) {
    errors.push("factory.yaml: limits.rework_rounds is a whole number, 0 or more");
  }
  if (!config.defaults?.model) errors.push("factory.yaml: defaults.model is needed");
  errors.push(...lineErrors(intakeLine(config), "factory.yaml"));
  const names = Object.keys(config.playbooks);
  if (names.length === 0) errors.push("playbooks/: needs at least one playbook");
  for (const name of names) {
    const label = `playbooks/${name}.yaml`;
    if (!config.playbooks[name].description) {
      errors.push(`${label}: needs a description, intake picks the playbook by it`);
    }
    errors.push(...lineErrors(lineOf(config, name), label));
    if (!config.playbooks[name].stages[config.playbooks[name].rework]) {
      errors.push(`${label}: needs "rework", the stage the owner's review comments go back to`);
    }
  }
  return [...new Set(errors)];
}

export function runLine(config, io) {
  const order = Object.keys(config.stages);
  const maxRounds = config.limits.rework_rounds + 1;
  let key = config.start;
  let round = 1;
  while (!ENDS.has(key)) {
    const stage = config.stages[key];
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

const cleanEnv = (keep = []) =>
  Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !SECRETS.has(name) || keep.includes(name)),
  );

const tail = (text, lines) => String(text).trim().split("\n").slice(-lines).join("\n");

function shell(command, timeoutMinutes) {
  const done = spawnSync("bash", ["-c", command], {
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
    required: ["outcome", "document", "problems", ...(stage.picks_playbook ? ["playbook"] : [])],
    properties: {
      outcome: { type: "string", enum: stage.to.map((route) => route.when) },
      ...(stage.picks_playbook ? { playbook: { type: "string", enum: stage.picks_playbook } } : {}),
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
    },
  };
}

export function promptFor(config, stage, round) {
  const worker = config.workers[stage.worker];
  const outcomes = stage.to.map((route) => `\`${route.when}\``).join(", ");
  const parts = [worker.instructions];
  const principles = (worker.principles ?? []).map((name) => config.principles[name]);
  if (principles.length > 0) parts.push(`## Principles you work by\n\n${principles.join("\n\n")}`);
  parts.push(
    `## Rules for every station\n\n${config.rules.trim()}`,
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
  );
  return parts.join("\n\n");
}

function stop(title, detail) {
  return { outcome: "blocked", document: "", problems: [{ title, detail }] };
}

function runAgent(config, stage, round, totals) {
  const worker = config.workers[stage.worker];
  const timeout = stage.timeout_minutes ?? config.defaults.timeout_minutes;
  const done = spawnSync(
    "claude",
    [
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
    ],
    {
      encoding: "utf8",
      env: cleanEnv(["CLAUDE_CODE_OAUTH_TOKEN"]),
      timeout: timeout * 60000,
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  if (done.error?.code === "ETIMEDOUT") {
    return stop(`${stage.title} ran longer than ${timeout} minutes`, "The agent was stopped.");
  }
  let reply;
  try {
    reply = JSON.parse(done.stdout);
  } catch {
    return stop(
      `${stage.title}: the agent did not answer`,
      tail(`${done.stdout}${done.stderr}`, 8),
    );
  }
  totals.agents += 1;
  totals.usd += reply.total_cost_usd ?? 0;
  totals.ms += reply.duration_ms ?? 0;
  if (reply.is_error || !reply.structured_output) {
    return stop(`${stage.title}: the agent ended without a result`, tail(reply.result ?? "", 8));
  }
  return { problems: [], ...reply.structured_output };
}

function execAgent(config, stage, round, totals) {
  const worker = config.workers[stage.worker];
  const before = snapshot();
  const result = runAgent(config, stage, round, totals);
  const forbidden = forbiddenEdits(
    before,
    snapshot(),
    worker.may_edit,
    config.limits.protected ?? [],
  );
  if (forbidden.length > 0) {
    return stop(
      `${stage.title} changed files it may not change`,
      forbidden.slice(0, 20).join(", "),
    );
  }
  if (result.document) writeFileSync(stage.output, `${result.document.trim()}\n`);
  if (stage.names_pull_request && result.title) {
    writeFileSync(`${WORK}/pr-title.txt`, `${result.title.trim()}\n`);
  }
  if (result.outcome !== "pass") return result;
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

function execCommand(config, stage) {
  const timeout = stage.timeout_minutes ?? config.defaults.timeout_minutes;
  const ran = shell(stage.run, timeout);
  if (ran.ok) return { outcome: "pass", document: "", problems: [] };
  const title = ran.timedOut
    ? `\`${stage.run}\` ran longer than ${timeout} minutes`
    : `\`${stage.run}\` failed`;
  return { outcome: "rework", document: "", problems: [{ title, detail: tail(ran.output, 120) }] };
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
    totals: { agents: 0, usd: 0, ms: 0 },
  };
}

function storedPlaybook(config) {
  const file = `${WORK}/playbook.txt`;
  const name = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  return config.playbooks[name] ? name : undefined;
}

function runFactory(base) {
  const ownerReview = process.env.TRIGGER === REWORK_LABEL;
  const config = { ...base, ownerReview };
  mkdirSync(WORK, { recursive: true });
  rmSync(`${WORK}/rework.md`, { force: true });
  const state = newState(config, ownerReview);
  const station = (key) => state.stations.find((s) => s.key === key);
  const started = {};
  let last;
  const save = () => {
    publish(state);
    writeFileSync(`${WORK}/state.json`, JSON.stringify(state, null, 2));
  };
  const io = {
    begin(key, round, rounds) {
      Object.assign(station(key), { status: "doing", round, rounds });
      started[key] = Date.now();
      console.log(`\n=== ${station(key).title}, round ${round} ===`);
      save();
    },
    exec(key, stage, round) {
      const result = stage.run
        ? execCommand(config, stage)
        : execAgent(config, stage, round, state.totals);
      console.log(`outcome: ${result.outcome}, problems: ${result.problems.length}`);
      for (const problem of result.problems) console.log(`- ${problem.title}: ${problem.detail}`);
      last = result;
      return result;
    },
    done(key) {
      const seconds = Math.round((Date.now() - started[key]) / 1000);
      const took = seconds < 90 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
      Object.assign(station(key), { status: "done", note: took });
    },
    rework(key, next, round, problems) {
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
  const finish = (end) => {
    save();
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(state));
    return end;
  };

  let name;
  if (ownerReview) {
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
    name = storedPlaybook(config);
  }
  if (name) {
    state.stations = state.stations.filter((s) => s.key !== "intake");
  } else {
    if (runLine(intakeLine(config), io) === "blocked") return finish("blocked");
    name = last.playbook;
    writeFileSync(`${WORK}/playbook.txt`, `${name}\n`);
  }
  const line = ownerReview ? reworkLineOf(config, name) : lineOf(config, name);
  const shown = stationsOf(line.stages);
  state.playbook = { name, description: config.playbooks[name].description.trim() };
  state.stations.splice(-1, 0, ...shown.slice(shown.findIndex((s) => s.key === line.start)));
  console.log(`\nPlaybook: ${name}`);
  return finish(runLine(line, io));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const config = loadConfig();
  const errors = configErrors(config);
  if (errors.length > 0) {
    console.error(`The factory config has ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
    process.exit(2);
  }
  const command = process.argv[2];
  if (command === "request") {
    mkdirSync(WORK, { recursive: true });
    writeFileSync(`${WORK}/issue.md`, requestText(process.env.ISSUE_TITLE, process.env.ISSUE_BODY));
  } else if (command === "check") {
    console.log(
      "The factory config is fine. Every request goes through intake, then one playbook:",
    );
    for (const [name, playbook] of Object.entries(config.playbooks)) {
      console.log(`- ${name}: ${Object.keys(playbook.stages).join(" → ")} → ship`);
    }
  } else if (command === "run") {
    process.exit(runFactory(config) === "ship" ? 0 : 1);
  } else {
    console.error("usage: node line.mjs <check|request|run>");
    process.exit(2);
  }
}
