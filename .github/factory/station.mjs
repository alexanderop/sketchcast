// @ts-check
// One station at work: a command in a shell or an agent in `claude`, in the sandbox on CI, and
// what the line checks after it: the files it changed, the result it gave, the secrets it leaked.
import { denied } from "./hooks.mjs";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import process from "node:process";
import { GROW } from "./config.mjs";
import { agentArgs } from "./prompt.mjs";
import { runSecrets } from "./secrets.mjs";
import { AGENT_REPLY, shapeErrors, STAGE_RESULT } from "./shapes.mjs";
import { gitOrThrow, parseJson, run, tail, WORK } from "./shared.mjs";
/** @import { Config, Problem, Stage, StageResult, Usage, Worker } from "./shapes.mjs" */
/** @typedef {{ id: string, usd: number, models: Record<string, number> }} WorkerSession */

const SECRETS = new Set(["GH_TOKEN", "GITHUB_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN"]);
// A run that leaked a secret leaves this file, so collect uploads nothing of it.
export const SECRET_FOUND = `${WORK}/secret-found`;

/** The environment without the run's tokens. @param {string[]} [keep] the tokens to leave in */
export const cleanEnv = (keep = []) =>
  Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !SECRETS.has(name) || keep.includes(name)),
  );

// A line that names what failed. A bare "Error" is often noise a passing test prints, so it counts
// only when no line names a failure.
const FAILURE =
  /\bFAIL\b|[×✗✘]|error TS\d+|AssertionError|Unused |not ok|looks different|do not match|over the budget/;
const NOISE = /\bError\b/;

/** @param {string} output */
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
/** @param {string} command @param {string[]} args @param {string} [sandbox] @returns {[string, string[]]} */
export function sandboxed(command, args, sandbox = process.env.FACTORY_SANDBOX) {
  if (!sandbox) return [command, args];
  return [
    "sudo",
    ["-n", "-E", "env", `PATH=${process.env.PATH}`, sandbox, "exec", "--", command, ...args],
  ];
}

/** @param {string} command @param {number} timeoutMinutes */
function shell(command, timeoutMinutes) {
  const done = run(...sandboxed("bash", ["-c", command]), {
    env: cleanEnv(),
    timeout: timeoutMinutes * 60000,
  });
  const output = `${done.out}${done.err}`;
  if (!runSecrets(output).length) console.log(tail(output, 60));
  return { ok: done.ok, timedOut: done.error?.code === "ETIMEDOUT", output };
}

function snapshot() {
  gitOrThrow(["add", "-A"]);
  return gitOrThrow(["write-tree"]);
}

/** @param {string} before @param {string} after @param {Worker} worker @param {string[]} judges */
function forbiddenEdits(before, after, worker, judges) {
  if (before === after) return [];
  const changed = gitOrThrow(["diff", "--no-renames", "--name-only", "-z", before, after])
    .split("\0")
    .filter(Boolean);
  return changed.filter(
    (file) => denied(file, worker.hooks.edits) || judges.some((prefix) => file.startsWith(prefix)),
  );
}

/** @param {string} title @param {string} detail @returns {StageResult} */
function stop(title, detail) {
  return { outcome: "blocked", document: "", problems: [{ title, detail }] };
}

/** @param {Stage} stage @returns {StageResult} */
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

/**
 * @param {Pick<Stage, "title">} stage @param {{ out: string, err: string, error?: Error }} ran
 * @param {WorkerSession} [previous]
 * @returns {{ result: StageResult, usage?: Usage, session?: WorkerSession }}
 */
export function agentReply(stage, ran, previous) {
  const reply = parseJson(ran.out);
  if (reply === undefined) {
    return {
      result: stop(
        `${stage.title}: the agent did not answer`,
        tail(`${ran.error?.message ?? ""}\n${ran.out}${ran.err}`, 8),
      ),
    };
  }
  const wrong = shapeErrors(AGENT_REPLY, reply, "the reply");
  if (wrong.length > 0) {
    return {
      result: stop(
        `${stage.title}: the agent's reply has a shape the line does not know`,
        wrong.slice(0, 8).join("\n"),
      ),
    };
  }
  const answer = /** @type {import("./shapes.mjs").AgentReply} */ (reply);
  // Claude reports cumulative costs on --resume, but duration_ms covers just this call.
  const usd = answer.total_cost_usd ?? previous?.usd ?? 0;
  const models = { ...previous?.models };
  /** @type {Usage} */
  const usage = {
    usd: Math.max(0, usd - (previous?.usd ?? 0)),
    ms: answer.duration_ms ?? 0,
    models: {},
  };
  for (const [model, spent] of Object.entries(answer.modelUsage ?? {})) {
    const before = previous?.models[model] ?? 0;
    models[model] = spent.costUSD ?? before;
    usage.models[model] = Math.max(0, models[model] - before);
  }
  if (answer.is_error || !answer.structured_output) {
    return {
      result: stop(
        `${stage.title}: the agent ended without a result`,
        tail(answer.result ?? answer.subtype ?? "", 8),
      ),
      usage,
    };
  }
  const misfit = shapeErrors(STAGE_RESULT, answer.structured_output, "the result");
  if (misfit.length > 0) {
    return {
      result: stop(
        `${stage.title}: the agent's result has the wrong shape`,
        misfit.slice(0, 8).join("\n"),
      ),
      usage,
    };
  }
  const id = answer.session_id;
  if (
    !id ||
    !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ||
    (previous && previous.id !== id)
  ) {
    return {
      result: stop(
        `${stage.title}: invalid Claude session`,
        "Claude returned a missing, invalid or unexpected session ID.",
      ),
      usage,
    };
  }
  const result = /** @type {Omit<StageResult, "problems">} */ (answer.structured_output);
  return { result: { problems: [], notes: [], ...result }, usage, session: { id, usd, models } };
}

/** @param {Config} config @param {Stage} stage @param {number} round @param {Map<string, WorkerSession>} sessions */
function runAgent(config, stage, round, sessions) {
  if (process.env.FACTORY_FAKE) return { result: fakeAgent(stage) };
  const worker = String(stage.worker);
  const previous = sessions.get(worker);
  const timeout = stage.timeout_minutes ?? Number(config.defaults.timeout_minutes);
  const done = run(...sandboxed("claude", agentArgs(config, stage, round, previous?.id)), {
    env: cleanEnv(["CLAUDE_CODE_OAUTH_TOKEN"]),
    timeout: timeout * 60000,
  });
  if (done.error?.code === "ETIMEDOUT") {
    return {
      result: stop(`${stage.title} ran longer than ${timeout} minutes`, "The agent was stopped."),
    };
  }
  const reply = agentReply(stage, done, previous);
  if (previous && !reply.session) {
    for (const problem of reply.result.problems) {
      problem.detail = problem.detail.replaceAll(previous.id, "[session]");
    }
  }
  if (reply.session) {
    sessions.set(worker, reply.session);
    if (previous) console.log(`Resumed Claude session for worker ${worker}`);
  }
  return reply;
}

/** Stages the whole tree and writes it as a patch against HEAD. @returns {string} the patch */
export function writeChange() {
  const file = `${WORK}/change.patch`;
  gitOrThrow(["add", "-A"]);
  const done = run("git", ["diff", "--cached", "--binary", "HEAD"]);
  if (done.out) writeFileSync(file, done.out);
  else rmSync(file, { force: true });
  return done.out;
}

/** @returns {Problem[]} */
export function secretProblems() {
  const added = writeChange()
    .split("\n")
    .filter((line) => line.startsWith("+"))
    .join("\n");
  const orders = readdirSync(WORK)
    .filter((file) => file.endsWith(".md") || file.endsWith(".txt"))
    .map((file) => readFileSync(`${WORK}/${file}`, "utf8"))
    .join("\n");
  return runSecrets(`${added}\n${orders}`).map((name) => ({
    title: `The change or a work order contains ${name}`,
    detail:
      "Nothing of this run is uploaded or pushed. Look at the run log, and change the secret if it is real.",
  }));
}

/**
 * @param {Config} config @param {Stage} stage @param {number} round
 * @param {Map<string, WorkerSession>} [sessions]
 * @returns {{ result: StageResult, usage?: Usage }}
 */
export function execAgent(config, stage, round, sessions = new Map()) {
  const worker = /** @type {Worker} */ (config.workers[String(stage.worker)]);
  writeChange();
  const before = snapshot();
  const { result, usage } = runAgent(config, stage, round, sessions);
  /** @param {StageResult} checked */
  const spent = (checked) => ({ result: checked, usage });
  const forbidden = forbiddenEdits(before, snapshot(), worker, config.judges);
  if (forbidden.length > 0) {
    return spent(
      stop(`${stage.title} changed files it may not change`, forbidden.slice(0, 20).join(", ")),
    );
  }
  if (result.outcome === GROW && snapshot() !== before) {
    return spent(
      stop(
        `${stage.title} asked for a bigger line and changed files`,
        "A station that finds the change bigger leaves the working tree as it was.",
      ),
    );
  }
  if (
    stage.names_pull_request &&
    (config.ownerReview || round > 1) &&
    result.outcome === "pass" &&
    snapshot() === before
  ) {
    const feedback = round > 1 ? "rework.md" : "owner-review.md";
    return spent({
      ...stop(
        `${stage.title} changed nothing after the work was sent back`,
        `The station answered the problems in \`${WORK}/${feedback}\` without a change to the code. Its answer:\n\n${tail(result.document, 40)}`,
      ),
      notes: result.notes,
    });
  }
  if (result.document) writeFileSync(String(stage.output), `${result.document.trim()}\n`);
  if (stage.names_pull_request && result.title) {
    writeFileSync(`${WORK}/pr-title.txt`, `${result.title.trim()}\n`);
  }
  if (result.outcome !== "pass" || process.env.FACTORY_FAKE) return spent(result);
  for (const command of stage.after ?? []) {
    const ran = shell(command, 10);
    if (!ran.ok) {
      const canRework = stage.to.some((route) => route.when === "rework");
      return spent({
        ...result,
        outcome: canRework ? "rework" : "blocked",
        problems: [
          { title: `\`${command}\` failed after ${stage.title}`, detail: tail(ran.output, 25) },
        ],
      });
    }
  }
  return spent(result);
}

/** @param {Config} config @param {Pick<Stage, "run" | "timeout_minutes">} stage @returns {StageResult} */
export function execCommand(config, stage) {
  if (process.env.FACTORY_FAKE) return { outcome: "pass", document: "", problems: [] };
  const timeout = stage.timeout_minutes ?? Number(config.defaults.timeout_minutes);
  const command = String(stage.run);
  const ran = shell(command, timeout);
  if (ran.ok) return { outcome: "pass", document: "", problems: [] };
  if (!ran.timedOut) {
    console.log(
      `\`${command}\` failed. Running it once more to tell a flaky test from a real failure.`,
    );
    if (shell(command, timeout).ok) {
      const title = `\`${command}\` failed once and passed on the second run`;
      return {
        outcome: "pass",
        document: "",
        problems: [],
        notes: [{ title, detail: `A flaky test, not this change:\n\n${failureOf(ran.output)}` }],
      };
    }
  }
  const title = ran.timedOut
    ? `\`${command}\` ran longer than ${timeout} minutes`
    : `\`${command}\` failed twice in a row`;
  return { outcome: "rework", document: "", problems: [{ title, detail: failureOf(ran.output) }] };
}
