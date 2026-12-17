// @ts-check
// JSON from outside the factory in a shape it does not expect: each script names the problem
// instead of failing on it later with a TypeError.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { stateOf, verdictOf } from "./bench.mjs";
import { commentsOf } from "./request.mjs";
import { pullRequestOf } from "./rework.mjs";
import { agentReply } from "./station.mjs";
import { guardProblems, readState } from "./status.mjs";

const stage = {
  title: "Build",
  doing: "building",
  to: [{ when: "pass", stage: "ship" }],
};
/** @param {unknown} reply */
const ran = (reply) => ({ out: JSON.stringify(reply), err: "" });

test("an agent's reply with a cost the line cannot add stops the station by name", () => {
  const { result, usage } = agentReply(stage, ran({ total_cost_usd: "1.20" }));
  assert.equal(result.outcome, "blocked");
  assert.equal(
    result.problems[0]?.title,
    "Build: the agent's reply has a shape the line does not know",
  );
  assert.match(String(result.problems[0]?.detail), /\$\.total_cost_usd: is string, not number/);
  assert.equal(usage, undefined);
  assert.match(
    String(agentReply(stage, ran(null)).result.problems[0]?.detail),
    /is null, not object/,
  );
  const silent = agentReply(stage, { out: "", err: "boom" }).result;
  assert.equal(silent.problems[0]?.title, "Build: the agent did not answer");
});

test("an agent's result of the wrong shape stops the station, and its cost still counts", () => {
  const reply = {
    total_cost_usd: 0.5,
    modelUsage: { opus: { costUSD: 0.5 } },
    structured_output: {
      outcome: "pass",
      document: "Done.",
      notes: [{ title: "A risk", detail: 3 }],
    },
  };
  const { result, usage } = agentReply(stage, ran(reply));
  assert.equal(result.problems[0]?.title, "Build: the agent's result has the wrong shape");
  assert.match(String(result.problems[0]?.detail), /\$\.notes\[0\]\.detail: is number, not string/);
  assert.deepEqual(usage, { usd: 0.5, ms: 0, models: { opus: 0.5 } });
});

test("an agent's good result has empty lists for what it left out", () => {
  const reply = {
    total_cost_usd: 1,
    duration_ms: 60000,
    session_id: "abc00000-0000-4000-8000-000000000001",
    structured_output: { outcome: "pass", document: "Done." },
  };
  const { result, usage } = agentReply(stage, ran(reply));
  assert.deepEqual(result, { problems: [], notes: [], outcome: "pass", document: "Done." });
  assert.deepEqual(usage, { usd: 1, ms: 60000, models: {} });
});

test("resuming charges only the additional spend, including new models and failed turns", () => {
  const previous = { id: "abc00000-0000-4000-8000-000000000001", usd: 3, models: { opus: 3 } };
  const reply = {
    session_id: previous.id,
    total_cost_usd: 5,
    duration_ms: 123,
    modelUsage: { opus: { costUSD: 4.5 }, sonnet: { costUSD: 0.5 } },
    structured_output: { outcome: "pass", document: "Fixed." },
  };
  const { usage, session } = agentReply(stage, ran(reply), previous);
  assert.deepEqual(usage, { usd: 2, ms: 123, models: { opus: 1.5, sonnet: 0.5 } });
  assert.deepEqual(session, { id: previous.id, usd: 5, models: { opus: 4.5, sonnet: 0.5 } });
  const failed = agentReply(stage, ran({ ...reply, is_error: true, total_cost_usd: 6 }), session);
  assert.equal(failed.result.outcome, "blocked");
  assert.equal(failed.usage?.usd, 1);
  assert.equal(failed.session, undefined);
});

test("a missing, malformed or switched session cannot continue the worker", () => {
  const previous = { id: "abc00000-0000-4000-8000-000000000001", usd: 1, models: {} };
  const structured_output = { outcome: "pass", document: "Done." };
  for (const session_id of [
    undefined,
    "/tmp/other.jsonl",
    "abc00000-0000-4000-8000-000000000002",
  ]) {
    const reply = agentReply(stage, ran({ session_id, structured_output }), previous);
    assert.equal(reply.result.outcome, "blocked");
    assert.equal(reply.session, undefined);
  }
});

test("comments of an issue that are no list of pages are a named error", () => {
  const page = [
    { user: { login: "owner" }, body: "Yes." },
    { user: null, body: null },
  ];
  assert.deepEqual(commentsOf(JSON.stringify([page]), "4"), page);
  assert.throws(
    () => commentsOf(JSON.stringify({ message: "Not Found" }), "4"),
    /GitHub gave the comments of issue 4 in a shape the line does not know:\nthe comments \$: is object, not array/,
  );
  assert.throws(() => commentsOf("<html>", "4"), /is undefined, not array/);
});

test("a GraphQL answer without the repository is a problem, not a crash", () => {
  const { pr, problems } = pullRequestOf(JSON.stringify({ data: { repository: null } }));
  assert.equal(pr, undefined);
  assert.match(String(problems[0]?.title), /answered the question for the pull request in a shape/);
  assert.match(String(problems[0]?.detail), /\$\.data\.repository: is null, not object/);
  const none = pullRequestOf(
    JSON.stringify({ data: { repository: { pullRequests: { nodes: [] } } } }),
  );
  assert.deepEqual(none, { pr: undefined, problems: [] });
});

test("guard problems that arrive broken still stop the change, with a problem that says so", () => {
  const problem = { title: "The change touches protected files", detail: "`.github/x`." };
  assert.deepEqual(guardProblems(JSON.stringify([problem])), [problem]);
  assert.deepEqual(guardProblems(undefined), []);
  for (const broken of ["[{", JSON.stringify([{ title: 1 }]), JSON.stringify({})]) {
    assert.match(String(guardProblems(broken)[0]?.title), /did not arrive in a shape/);
  }
});

test("a state file of the wrong shape names the file, and the bench reads it as no state", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "factory-state-"));
  const file = path.join(dir, "state.json");
  writeFileSync(
    file,
    JSON.stringify({ stations: [], reworks: [], totals: { agents: 0, usd: "0", ms: 0 } }),
  );
  assert.throws(
    () => readState(file),
    (error) => {
      assert.match(String(error), new RegExp(`${file} is no state of the line`));
      assert.match(String(error), /\$\.stations: needs at least 1 item/);
      assert.match(String(error), /\$\.totals\.usd: is string, not number/);
      return true;
    },
  );
  assert.equal(stateOf(file), undefined);
  const good = {
    stations: [{ key: "ship", title: "Pull request", status: "todo" }],
    reworks: [],
    totals: { agents: 0, usd: 0, ms: 0 },
  };
  writeFileSync(file, JSON.stringify(good));
  assert.deepEqual(readState(file), good);
  assert.deepEqual(stateOf(file), good);
});

test("a judge's reply of the wrong shape is a verdict with an error and no cost", () => {
  const scorer = {
    slug: "correctness",
    passingScore: 1,
    rubric: "Judge.",
    labels: [
      { value: "right", description: "Meets it.", score: 1 },
      { value: "wrong", description: "Does not.", score: 0 },
    ],
  };
  /** @param {unknown} reply */
  const judged = (reply) =>
    verdictOf(scorer, { ...ran(reply), ok: true, status: 0, error: undefined });
  assert.deepEqual(judged({ total_cost_usd: [1] }), {
    error:
      "The judge's reply has a shape the bench does not know: the reply $.total_cost_usd: is array, not number",
    usd: 0,
  });
  assert.deepEqual(
    judged({ total_cost_usd: 2, structured_output: { label: 1 } }).error,
    "The judge gave no result: ",
  );
  assert.deepEqual(
    judged({ total_cost_usd: 2, structured_output: { label: "right", reason: "It works." } }),
    {
      label: "right",
      reason: "It works.",
      usd: 2,
      score: 1,
    },
  );
});
