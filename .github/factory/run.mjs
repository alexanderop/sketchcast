// @ts-check
// A run of the line: intake, then the stages for the selected route and size, round after
// round, with the status comment and the work orders kept up to date.
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import process from "node:process";
import { ENDS, GROW, intakeLine, labelSize, lineOf, reworkLineOf, fullSize } from "./config.mjs";
import { runSecrets } from "./secrets.mjs";
import { restore } from "./rework.mjs";
import { WORK } from "./shared.mjs";
import {
  beginStation,
  finishStation,
  modelsSince,
  newRun,
  notesText,
  secretFound,
  sendBack,
  showLine,
  sizeOf,
  stopAt,
  titleOf,
  withResult,
} from "./state.mjs";
import { execAgent, execCommand, SECRET_FOUND, secretProblems } from "./station.mjs";
import { publish, readState, render, sizeLines } from "./status.mjs";
/** @import { Config, Line, LineIo, Problem, StageResult } from "./shapes.mjs" */
/** @import { Run } from "./state.mjs" */

const REWORK_LABEL = "factory:rework";

/** Walks the line from its start to an end. @param {Line} first @param {LineIo} io @param {number} [startRound] @returns {"ship" | "blocked"} */
export function runLine(first, io, startRound = 1) {
  let line = first;
  const maxRounds = line.limits.rework_rounds + 1;
  let key = line.start;
  let round = startRound;
  while (!ENDS.has(key)) {
    const stage = /** @type {import("./shapes.mjs").Stage} */ (line.stages[key]);
    const order = Object.keys(line.stages);
    io.begin(key, round, maxRounds);
    const result = io.exec(key, stage, round);
    const next = stage.to.find((route) => route.when === result.outcome)?.stage;
    if (next === undefined) {
      io.blocked(
        key,
        `${stage.title} ended with "${result.outcome}", and no route takes that.`,
        result.problems,
      );
      return "blocked";
    }
    if (next === "blocked") {
      io.blocked(key, `${stage.title} needs you.`, result.problems);
      return "blocked";
    }
    if (result.outcome === GROW) {
      // lineOf gives a stage a "bigger" route only when there is a bigger line.
      line = /** @type {() => Line} */ (line.grow)();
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

/** @param {string} from @param {number} round @param {Problem[]} problems */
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

/** @param {Config} config */
function storedPlaybook(config) {
  const file = `${WORK}/playbook.txt`;
  const name = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  return config.playbooks[name] ? name : undefined;
}

/** @param {Config} config */
function storedSize(config) {
  const file = `${WORK}/size.txt`;
  if (!existsSync(file)) return undefined;
  const [name = "", ...why] = readFileSync(file, "utf8").trim().split("\n");
  return config.sizes?.[name] ? { name, why: why.join(" ").trim() } : undefined;
}

/** @param {Config} base @returns {"ship" | "blocked"} */
export function runFactory(base) {
  const from = process.env.FACTORY_FROM;
  const previous =
    from && existsSync(`${WORK}/state.json`) ? readState(`${WORK}/state.json`) : undefined;
  const ownerReview = process.env.TRIGGER === REWORK_LABEL || previous?.trigger === REWORK_LABEL;
  const config = { ...base, ownerReview };
  // Claude's transcripts live on this runner. Never publish session IDs in state or artifacts.
  /** @type {Map<string, import("./station.mjs").WorkerSession>} */
  const sessions = new Map();
  mkdirSync(WORK, { recursive: true });
  if (!from) rmSync(`${WORK}/rework.md`, { force: true });
  /** @type {Run} */
  let run = newRun(intakeLine(config), ownerReview, process.env);
  if (previous) {
    const { notes, reworks, totals, trigger } = previous;
    run.state = { ...run.state, notes, reworks, totals, trigger };
    writeFileSync(`${WORK}/notes.md`, notesText(notes ?? []));
  }
  let unsafe = false;
  /** @type {StageResult | undefined} */
  let last;
  /** @param {string} key */
  const title = (key) => titleOf(run.state, key);
  const save = () => {
    if (runSecrets(JSON.stringify(run.state)).length) throw new Error("Unsafe state withheld");
    publish(run.state);
    writeFileSync(`${WORK}/state.json`, JSON.stringify(run.state, null, 2));
  };
  /**
   * @param {string} playbook @param {string} size @param {string} why
   * @param {{ by: string, from: string, why: string }} [grew]
   */
  const setSize = (playbook, size, why, grew) => {
    const state = { ...run.state, size: sizeOf(config, playbook, size, why, grew) };
    run = { ...run, state };
    writeFileSync(`${WORK}/size.txt`, `${size}\n${why}\n`);
    const lines = [`Blueprint route: **${playbook}**`, ...sizeLines(state.size)];
    writeFileSync(`${WORK}/route.md`, `${lines.join("\n\n")}\n`);
  };
  /** @type {LineIo} */
  const io = {
    begin(key, round, rounds) {
      run = beginStation(run, key, round, rounds, Date.now());
      console.log(`\n=== ${title(key)}, round ${round} ===`);
      save();
    },
    exec(key, stage, round) {
      const { result, usage } = stage.run
        ? { result: execCommand(config, stage), usage: undefined }
        : execAgent(config, stage, round, sessions);
      if (runSecrets(JSON.stringify({ result, usage })).length) {
        unsafe = true;
        return { outcome: "blocked", document: "", problems: [] };
      }
      console.log(`outcome: ${result.outcome}, problems: ${result.problems.length}`);
      for (const problem of result.problems) console.log(`- ${problem.title}: ${problem.detail}`);
      run = { ...run, state: withResult(run.state, key, result, usage) };
      for (const note of result.notes ?? []) console.log(`note: ${note.title}: ${note.detail}`);
      writeFileSync(`${WORK}/notes.md`, notesText(run.state.notes ?? []));
      last = result;
      return result;
    },
    done(key) {
      run = finishStation(run, key, Date.now());
      const models = run.state.stations.find((s) => s.key === key)?.models;
      console.log(`cost by model: ${JSON.stringify(models)}`);
    },
    grew(key, next, line, problems) {
      const { playbook, size } = run.state;
      if (!playbook || !size) throw new Error("A line grows only after intake picked its size.");
      const why = problems[0]?.title ?? "it gave no reason";
      console.log(`${title(key)} found the change bigger than ${size.name}: ${why}`);
      const grew = { by: title(key), from: size.name, why };
      setSize(playbook.name, String(line.size), `started as ${size.name}`, grew);
      run = showLine(run, line, next);
    },
    rework(key, next, round, problems) {
      console.log(
        `cost by model: ${JSON.stringify(modelsSince(run.state.totals, run.marks.modelsAt[key]))}`,
      );
      writeRework(title(key), round, problems);
      run = { ...run, state: sendBack(run.state, key, next, round, problems) };
    },
    blocked(key, reason, problems) {
      run = { ...run, state: stopAt(run.state, key, reason, problems) };
    },
  };
  /** @param {"ship" | "blocked"} ended */
  const finish = (ended) => {
    let end = ended;
    const secrets = secretProblems();
    if (unsafe) secrets.push({ title: "A station returned a secret", detail: "Output withheld." });
    if (secrets.length > 0) {
      writeFileSync(SECRET_FOUND, "");
      run = { ...run, state: secretFound(run.state, secrets) };
      end = "blocked";
    } else rmSync(SECRET_FOUND, { force: true });
    save();
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, render(run.state));
    return end;
  };

  let name = from ? storedPlaybook(config) : undefined;
  if (from && !config.playbooks[String(name)]?.stages[from]) {
    throw new Error(`--from ${from}: the selected blueprint route does not include that stage`);
  }
  if (ownerReview && !existsSync(`${WORK}/owner-review.md`)) {
    io.begin("restore", 1, 1);
    const problems = restore({
      repo: String(run.state.repo),
      issue: String(run.state.issue),
      token: process.env.GH_TOKEN,
      work: WORK,
    });
    if (!runSecrets(JSON.stringify(problems)).length)
      for (const problem of problems) console.log(`- ${problem.title}: ${problem.detail}`);
    if (problems.length > 0) {
      io.blocked("restore", "The pull request could not be sent back.", problems);
      return finish("blocked");
    }
    io.done("restore");
  }
  if (ownerReview) {
    const stations = run.state.stations.filter((s) => s.key !== "restore" || s.status === "done");
    run = { ...run, state: { ...run.state, stations } };
    name = storedPlaybook(config);
  }
  let picked = storedSize(config);
  if (name) {
    const stations = run.state.stations.filter((s) => s.key !== "intake");
    run = { ...run, state: { ...run.state, stations } };
  } else {
    if (runLine(intakeLine(config), io) === "blocked") return finish("blocked");
    name = String(last?.playbook);
    writeFileSync(`${WORK}/playbook.txt`, `${name}\n`);
    const size = String(last?.size);
    picked = config.sizes?.[size] ? { name: size, why: last?.size_reason ?? "" } : undefined;
  }
  const asked = labelSize(config, process.env.ISSUE_LABELS);
  const size = String(asked ?? picked?.name ?? fullSize(config));
  const overruled = asked && picked && picked.name !== asked;
  const label = `your \`factory:${asked}\` label`;
  const why = overruled && picked ? `${label}. Intake picked ${picked.name}: ${picked.why}` : label;
  const line = ownerReview ? reworkLineOf(config, name, size) : lineOf(config, name, size);
  if (from && !line.stages[from]) {
    throw new Error(
      `--from ${from}: the ${name} blueprint route does not run that stage at size ${size}`,
    );
  }
  if (from) line.start = from;
  if (process.env.FACTORY_ONLY) {
    const only = /** @type {import("./shapes.mjs").Stage} */ (line.stages[line.start]);
    const to = only.to.map((r) => ({ ...r, stage: r.stage === "blocked" ? "blocked" : "ship" }));
    line.stages = { ...line.stages, [line.start]: { ...only, to } };
  }
  const description = String(config.playbooks[name]?.description).trim();
  run = { ...run, state: { ...run.state, playbook: { name, description } } };
  setSize(name, size, asked ? why : (picked?.why ?? ""));
  run = showLine(run, line, line.start);
  console.log(`\nBlueprint route: ${name}, size: ${size}`);
  return finish(runLine(line, io, run.state.reworks.length + 1));
}
