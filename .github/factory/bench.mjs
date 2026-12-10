import { spawnSync } from "node:child_process";
import {
  closeSync,
  cpSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { parseDocument } from "yaml";
import { cleanEnv, loadConfig } from "./line.mjs";
import {
  DEFAULTS_AT,
  FRONTMATTER,
  loadScorer,
  loadSuites,
  NO_CHANGE,
  OWN,
  scoreOf,
  scorerErrors,
  startOf,
  suiteErrors,
} from "./suites.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const LOCAL = path.join(HERE, "local.mjs");
const RUNS = path.join(os.tmpdir(), "sketchcast-factory");
const KEPT = path.join(REPO, ".factory/bench");
const CONFIG_PARTS = ["factory.yaml", "stages", "workers"];

const HELP = `Compare factory configurations on the same fixed tasks: how often each is right, and what it costs.

  pnpm factory:bench                         this text and the suites
  pnpm factory:bench check                   check every suite and the judge
  pnpm factory:bench <suite>                 run every task under every configuration
  pnpm factory:bench <suite> --fake          no agent runs: tests the plumbing in seconds
  pnpm factory:bench <suite> --task <slug> --config <name> --reps 3
                                             fewer tasks or configurations, more repetitions

A suite is benchmarks/<suite>/suite.yaml and one file per task in benchmarks/<suite>/tasks/.
A trial is one task under one configuration. It runs the whole line in a fresh clone at the
task's commit, like \`pnpm factory\`. Then the judge of scorers/correctness/scorer.md reads the
change against the task's success criteria. The line never sees those criteria, and the judge
never sees which configuration made the change.
The result is kept in .factory/bench/<suite>/<time>/results.md.`;

export function writeConfig(configuration, target, source = HERE) {
  mkdirSync(target, { recursive: true });
  for (const part of CONFIG_PARTS) {
    cpSync(path.join(source, part), path.join(target, part), { recursive: true });
  }
  const defaults = configuration[OWN]?.defaults;
  if (defaults) {
    const file = path.join(target, "factory.yaml");
    const doc = parseDocument(readFileSync(file, "utf8"));
    for (const [key, value] of Object.entries(defaults)) doc.setIn(DEFAULTS_AT[key], value);
    writeFileSync(file, doc.toString());
  }
  for (const change of configuration.workers ?? []) {
    const file = path.join(target, "workers", change.worker, "worker.md");
    const match = existsSync(file) ? FRONTMATTER.exec(readFileSync(file, "utf8")) : undefined;
    if (!match) throw new Error(`configuration "${configuration.name}": ${file} is no worker`);
    const doc = parseDocument(match[1]);
    if (change.model !== undefined) doc.setIn(["harness", "model"], change.model);
    const effort = change[OWN]?.effort;
    if (effort !== undefined) doc.setIn(["harness", "reasoningLevel"], effort);
    writeFileSync(file, `---\n${doc.toString().trimEnd()}\n---\n${match[2]}`);
  }
}

function configAt(ref, into) {
  mkdirSync(into, { recursive: true });
  const paths = CONFIG_PARTS.map((part) => `.github/factory/${part}`);
  const packed = spawnSync("git", ["-C", REPO, "archive", ref, ...paths], {
    maxBuffer: 256 * 1024 * 1024,
  });
  if (packed.status !== 0) throw new Error(`ref "${ref}": ${String(packed.stderr).trim()}`);
  const unpacked = spawnSync("tar", ["-x", "-C", into], { input: packed.stdout });
  if (unpacked.status !== 0) throw new Error(`ref "${ref}": ${String(unpacked.stderr).trim()}`);
  return path.join(into, ".github/factory");
}

export function planTrials(suite, { tasks = [], configurations = [], repetitions } = {}) {
  const wanted = (list, name) => list.length === 0 || list.includes(name);
  const trials = [];
  for (const slug of suite.tasks.filter((name) => wanted(tasks, name))) {
    for (const configuration of suite.configurations.filter((c) =>
      wanted(configurations, c.name),
    )) {
      for (let rep = 1; rep <= (repetitions ?? suite[OWN]?.repetitions ?? 1); rep += 1) {
        trials.push({ task: slug, configuration: configuration.name, rep });
      }
    }
  }
  return trials.map((trial, index) => ({ ...trial, id: String(index + 1).padStart(2, "0") }));
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

function runLine(trial, task, configuration, dir, fake) {
  const factory = path.join(dir, "factory");
  const ref = configuration[OWN]?.ref;
  const source = ref ? configAt(ref, path.join(dir, "ref")) : HERE;
  writeConfig(configuration, factory, source);
  const request = path.join(dir, "request.md");
  writeFileSync(request, `${task.title.trim()}\n\n${task.prompt.trim()}\n`);
  const args = [LOCAL, "--dir", dir, "--at", startOf(task), "--config", factory, "--file", request];
  const size = configuration[OWN]?.size;
  if (size) args.push("--size", size);
  if (fake) args.push("--fake");
  const log = openSync(path.join(dir, "line.log"), "w");
  const started = Date.now();
  const done = spawnSync("node", args, { stdio: ["ignore", log, log] });
  closeSync(log);
  const state = readJson(path.join(dir, "out/state.json"));
  const patch = path.join(dir, "out/change.patch");
  return {
    ...trial,
    dir,
    shipped: done.status === 0,
    changed: existsSync(patch) && statSync(patch).size > 0,
    usd: state?.totals?.usd ?? 0,
    minutes: (Date.now() - started) / 60000,
    reworks: state?.reworks?.length ?? 0,
    playbook: state?.playbook?.name,
    size: state?.size?.name,
    stopped: state?.blocked?.reason,
  };
}

export function judgePrompt(scorer, task, patch) {
  const labels = scorer.labels.map((label) => `- \`${label.value}\`: ${label.description.trim()}`);
  return [
    "You are the judge of a benchmark. An unattended coding agent got the task below and changed this repository. You decide whether the change meets the success criteria. You change no file.",
    `## The task the agent got\n\n# ${task.title.trim()}\n\n${task.prompt.trim()}`,
    `## Success criteria\n\nThe agent did not see these.\n\n${task.successCriteria.trim()}`,
    `## The evidence\n\n- You are in the repository with the change applied on commit \`${startOf(task)}\`. Read the code and run commands to check a criterion.\n- The change as a patch: \`${patch}\``,
    `## Rubric\n\n${scorer.rubric}`,
    `## Labels\n\n${labels.join("\n")}`,
    "## How to finish\n\nYour last message is the result. `label` is exactly one of the labels. `reason` is one to three sentences: the criterion and the file or the command output that decided the label.",
  ].join("\n\n");
}

function scored(scorer, label, reason, usd) {
  const score = scoreOf(scorer.labels.find((entry) => entry.value === label));
  return { label, reason, usd, ...(score === undefined ? {} : { score }) };
}

function judge(scorer, task, trial, fake) {
  if (!trial.changed) {
    return { label: NO_CHANGE, score: 0, reason: "The line left no change to judge.", usd: 0 };
  }
  if (fake) return scored(scorer, scorer.labels[0].value, "A fake judge. No agent ran.", 0);
  const values = scorer.labels.map((label) => label.value);
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["label", "reason"],
    properties: { label: { type: "string", enum: values }, reason: { type: "string" } },
  };
  const done = spawnSync(
    "claude",
    [
      "-p",
      judgePrompt(scorer, task, path.join(trial.dir, "out/change.patch")),
      "--model",
      scorer.model,
      "--effort",
      scorer.effort ?? "high",
      "--output-format",
      "json",
      "--json-schema",
      JSON.stringify(schema),
      "--dangerously-skip-permissions",
      "--setting-sources",
      "project",
      "--strict-mcp-config",
      "--tools",
      "Read,Grep,Glob,Bash",
      "--max-budget-usd",
      String(scorer.max_usd ?? 3),
    ],
    {
      cwd: path.join(trial.dir, "tree"),
      encoding: "utf8",
      env: cleanEnv(["CLAUDE_CODE_OAUTH_TOKEN"]),
      timeout: (scorer.timeout_minutes ?? 15) * 60000,
      maxBuffer: 256 * 1024 * 1024,
    },
  );
  const reply = readReply(done.stdout);
  const usd = reply?.total_cost_usd ?? 0;
  if (!reply?.structured_output || reply.is_error) {
    const why = done.error?.message ?? reply?.result ?? reply?.subtype ?? done.stderr ?? "";
    return { error: `The judge gave no result: ${String(why).trim().split("\n").at(-1)}`, usd };
  }
  return scored(scorer, reply.structured_output.label, reply.structured_output.reason, usd);
}

function readReply(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const mean = (numbers) =>
  numbers.length === 0 ? undefined : numbers.reduce((sum, n) => sum + n, 0) / numbers.length;

export function summarize(trials, passingScore) {
  const names = [...new Set(trials.map((trial) => trial.configuration))];
  return names.map((name) => {
    const own = trials.filter((trial) => trial.configuration === name);
    const withScore = own.filter((trial) => trial.verdict?.score !== undefined);
    return {
      name,
      trials: own.length,
      scored: withScore.length,
      right: withScore.filter((trial) => trial.verdict.score >= passingScore).length,
      score: mean(withScore.map((trial) => trial.verdict.score)),
      shipped: own.filter((trial) => trial.shipped).length,
      reworks: mean(own.map((trial) => trial.reworks)),
      usd: mean(own.map((trial) => trial.usd)),
      minutes: mean(own.map((trial) => trial.minutes)),
      totalUsd: own.reduce((sum, trial) => sum + trial.usd, 0),
    };
  });
}

const money = (usd) => `$${usd.toFixed(2)}`;
const time = (minutes) =>
  minutes < 1.5 ? `${Math.round(minutes * 60)} s` : `${Math.round(minutes)} min`;
const table = (head, rows) =>
  [head, head.map(() => "---"), ...rows].map((row) => `| ${row.join(" | ")} |`).join("\n");

const verdictText = (trial) => trial.verdict?.label ?? "no score";

export function report({ suite, trials, passingScore, fake, at }) {
  const rows = summarize(trials, passingScore);
  const judgeUsd = trials.reduce((sum, trial) => sum + (trial.verdict?.usd ?? 0), 0);
  const lineUsd = trials.reduce((sum, trial) => sum + trial.usd, 0);
  const unscored = trials.filter((trial) => trial.verdict?.score === undefined);
  const tasks = [...new Set(trials.map((trial) => trial.task))];
  const lines = [
    `# Benchmark: ${suite.slug}`,
    suite.description.trim(),
    `${at} · ${trials.length} trial(s) · the factory config of commit \`${suite.commit}\`${suite.dirty ? " plus uncommitted changes" : ""}${fake ? " · FAKE: no agent ran, the numbers mean nothing" : ""}`,
    table(
      [
        "configuration",
        "right",
        "score",
        "shipped",
        "rework rounds",
        "cost per trial",
        "time per trial",
        "cost",
      ],
      rows.map((row) => [
        row.name,
        `${row.right}/${row.scored}`,
        row.score === undefined ? "–" : row.score.toFixed(2),
        `${row.shipped}/${row.trials}`,
        row.reworks.toFixed(1),
        money(row.usd),
        time(row.minutes),
        money(row.totalUsd),
      ]),
    ),
    `The lines cost ${money(lineUsd)} and the judge ${money(judgeUsd)}, at API prices. "right" counts the trials the judge scored ${passingScore} or more. "shipped" counts the trials where the line itself passed every station.`,
  ];
  if (unscored.length > 0) {
    lines.push(
      `**${unscored.length} trial(s) have no score** (${unscored.map((trial) => trial.id).join(", ")}). They are left out of "right" and "score", not counted as wrong. Read them below before you compare.`,
    );
  }
  lines.push(
    "## Per task",
    table(
      ["task", ...rows.map((row) => row.name)],
      tasks.map((task) => [
        task,
        ...rows.map((row) =>
          trials
            .filter((trial) => trial.task === task && trial.configuration === row.name)
            .map((trial) => `${verdictText(trial)} · ${money(trial.usd)}`)
            .join("<br>"),
        ),
      ]),
    ),
    "## Trials",
    ...trials.map((trial) =>
      [
        `### ${trial.id} · ${trial.task} · ${trial.configuration} · repetition ${trial.rep}`,
        `- Judge: **${verdictText(trial)}**. ${trial.verdict?.reason ?? trial.verdict?.error ?? ""}`,
        `- Line: ${trial.shipped ? "shipped" : `stopped. ${trial.stopped ?? "See line.log."}`} · ${trial.playbook ?? "no playbook"}, size ${trial.size ?? "none"} · ${trial.reworks} rework round(s) · ${money(trial.usd)} · ${time(trial.minutes)}`,
        `- Run: \`${trial.dir}\``,
      ].join("\n"),
    ),
  );
  return `${lines.join("\n\n")}\n`;
}

function git(args) {
  return spawnSync("git", ["-C", REPO, ...args], { encoding: "utf8" });
}

function fail(message) {
  console.error(message);
  process.exit(2);
}

function checkAll() {
  const config = loadConfig();
  const scorer = loadScorer("correctness");
  const suites = loadSuites();
  const errors = [
    ...scorerErrors(scorer, "correctness"),
    ...suites.flatMap((suite) => suiteErrors(suite, config)),
  ];
  if (errors.length > 0) {
    fail(`The benchmarks have ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
  }
  return { scorer, suites };
}

function runSuite(suite, scorer, options) {
  const trials = planTrials(suite, options);
  if (trials.length === 0) fail("No trial is left: check --task and --config against suite.yaml");
  for (const slug of new Set(trials.map((trial) => trial.task))) {
    const start = startOf(suite.taskFiles[slug]);
    if (git(["cat-file", "-e", `${start}^{commit}`]).status !== 0) {
      fail(`benchmarks/${suite.slug}/tasks/${slug}.yaml: this repository has no commit ${start}`);
    }
  }
  const stamp = new Date().toISOString().replaceAll(/[-:]/g, "").slice(0, 15);
  const dir = path.join(RUNS, `bench-${suite.slug}-${stamp}`);
  console.log(
    `${suite.slug}: ${trials.length} trial(s), one after the other. Each runs the whole line.\nRuns: ${dir}\n`,
  );
  const done = [];
  for (const trial of trials) {
    const task = suite.taskFiles[trial.task];
    const configuration = suite.configurations.find((c) => c.name === trial.configuration);
    const label = `${trial.id}/${trials.length} ${trial.task} · ${trial.configuration} · repetition ${trial.rep}`;
    console.log(`${label}: the line runs. Log: ${path.join(dir, trial.id, "line.log")}`);
    const ran = runLine(trial, task, configuration, path.join(dir, trial.id), options.fake);
    const verdict = judge(scorer, task, ran, options.fake);
    done.push({ ...ran, verdict });
    console.log(
      `${label}: ${ran.shipped ? "shipped" : "stopped"}, ${verdict.label ?? verdict.error} · ${money(ran.usd)} · ${time(ran.minutes)}\n`,
    );
  }
  const text = report({
    suite: {
      ...suite,
      commit: git(["rev-parse", "--short", "HEAD"]).stdout.trim(),
      dirty: git(["status", "--porcelain", "--", ".github/factory"]).stdout.trim().length > 0,
    },
    trials: done,
    passingScore: scorer.passingScore,
    fake: options.fake,
    at: stamp,
  });
  const kept = options.fake ? dir : path.join(KEPT, suite.slug, stamp);
  mkdirSync(kept, { recursive: true });
  writeFileSync(path.join(kept, "results.md"), text);
  writeFileSync(
    path.join(kept, "results.json"),
    JSON.stringify({ suite: suite.slug, trials: done }, null, 2),
  );
  console.log(text);
  console.log(`Kept: ${path.join(kept, "results.md")}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      fake: { type: "boolean" },
      reps: { type: "string" },
      task: { type: "string", multiple: true },
      config: { type: "string", multiple: true },
    },
  });
  const [name] = positionals;
  const { scorer, suites } = checkAll();
  if (values.help || !name) {
    const list = suites.map(
      (suite) =>
        `  ${suite.slug}: ${suite.tasks.length} task(s) × ${suite.configurations.map((c) => c.name).join(", ")}\n    ${suite.description.trim()}`,
    );
    console.log(`${HELP}\n\nSuites:\n${list.join("\n") || "  none yet"}`);
    process.exit(values.help ? 0 : 2);
  }
  if (name === "check") {
    console.log(
      `The benchmarks are fine: ${suites.length} suite(s), judged by scorers/correctness.`,
    );
    process.exit(0);
  }
  const suite = suites.find((entry) => entry.slug === name);
  if (!suite)
    fail(`No suite "${name}". There is: ${suites.map((s) => s.slug).join(", ") || "none"}`);
  const repetitions = values.reps === undefined ? undefined : Number(values.reps);
  if (repetitions !== undefined && !(Number.isInteger(repetitions) && repetitions > 0)) {
    fail("--reps is a whole number, 1 or more");
  }
  runSuite(suite, scorer, {
    fake: values.fake,
    repetitions,
    tasks: values.task ?? [],
    configurations: values.config ?? [],
  });
}
