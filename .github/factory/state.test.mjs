// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchPstack, intakeLine, lineOf, loadConfig } from "./config.mjs";
import {
  addUsage,
  beginStation,
  finishStation,
  modelsSince,
  newRun,
  secretFound,
  sendBack,
  showLine,
  sizeOf,
  stopAt,
  withResult,
} from "./state.mjs";

fetchPstack(loadConfig());
const config = loadConfig();
const env = { GH_REPO: "o/r", ISSUE: "7", RUN_URL: "https://example.test/run", TRIGGER: "" };
const fresh = () => newRun(intakeLine(config), false, env);
/** @param {import("./state.mjs").Run} run */
const statuses = (run) => run.state.stations.map((s) => `${s.key}:${s.status}`);

test("a new run lists setup, intake and the pull request, and the review only when sent back", () => {
  const run = fresh();
  assert.deepEqual(statuses(run), ["setup:done", "intake:todo", "ship:todo"]);
  assert.equal(run.state.trigger, undefined);
  assert.deepEqual(run.state.totals, { agents: 0, usd: 0, ms: 0, models: {} });
  const back = newRun(intakeLine(config), true, env);
  assert.deepEqual(back.state.stations[1]?.key, "restore");
});

test("a station that ends shows its time, what it cost and what each model spent since it began", () => {
  const started = beginStation(fresh(), "intake", 1, 3, 0);
  assert.deepEqual(started.state.stations[1], {
    key: "intake",
    title: "Intake",
    doing: started.state.stations[1]?.doing,
    status: "doing",
    round: 1,
    rounds: 3,
  });
  const usage = { usd: 1.25, ms: 1000, models: { opus: 1, sonnet: 0.25 } };
  const spent = {
    ...started,
    state: withResult(
      started.state,
      "intake",
      { outcome: "pass", document: "", problems: [] },
      usage,
    ),
  };
  const done = finishStation(spent, "intake", 120_000);
  assert.equal(done.state.stations[1]?.status, "done");
  assert.equal(done.state.stations[1]?.note, "2 min · $1.25");
  assert.deepEqual(done.state.stations[1]?.models, { opus: 1, sonnet: 0.25 });
  assert.equal(finishStation(started, "intake", 30_000).state.stations[1]?.note, "30 s");
});

test("the steps leave the state they were given as it was", () => {
  const run = fresh();
  const before = structuredClone(run);
  beginStation(run, "intake", 1, 3, 0);
  stopAt(run.state, "intake", "Intake needs you.", []);
  sendBack(run.state, "intake", "intake", 1, []);
  assert.deepEqual(run, before);
});

test("usage adds up per agent and per model, and a station with no agent adds nothing", () => {
  const totals = { agents: 1, usd: 1, ms: 10, models: { opus: 1 } };
  assert.equal(addUsage(totals, undefined), totals);
  assert.deepEqual(addUsage(totals, { usd: 0.5, ms: 5, models: { opus: 0.25, haiku: 0.25 } }), {
    agents: 2,
    usd: 1.5,
    ms: 15,
    models: { opus: 1.25, haiku: 0.25 },
  });
  assert.deepEqual(modelsSince({ ...totals, models: { opus: 3, haiku: 0.001 } }, { opus: 1 }), {
    opus: 2,
  });
});

test("work sent back makes its station and every later one todo again, and is kept as a round", () => {
  const line = lineOf(config, "feature");
  let run = showLine(fresh(), line, line.start);
  for (const key of ["plan", "build", "checks", "review"]) {
    run = finishStation(beginStation(run, key, 1, 3, 0), key, 0);
  }
  const problem = { title: "No test", detail: "Add one" };
  const state = sendBack(run.state, "review", "build", 1, [problem]);
  assert.deepEqual(statuses({ ...run, state }).slice(2), [
    "plan:done",
    "build:todo",
    "checks:todo",
    "review:todo",
    "verify:todo",
    "ship:todo",
  ]);
  assert.deepEqual(state.reworks, [{ round: 1, from: "Review", to: "Build", problems: [problem] }]);
});

test("a line that grows replaces the stations of the smaller one from where it goes on", () => {
  const small = lineOf(config, "feature", "small");
  const shown = showLine(fresh(), small, small.start);
  assert.deepEqual(
    shown.state.stations.map((s) => s.key),
    ["setup", "intake", "build", "checks", "review", "verify", "ship"],
  );
  const grown = showLine(shown, lineOf(config, "feature"), "plan");
  assert.deepEqual(
    grown.state.stations.map((s) => s.key),
    ["setup", "intake", "plan", "build", "checks", "review", "verify", "ship"],
  );
  assert.deepEqual(grown.marks.shown, ["plan", "build", "checks", "review", "verify"]);
});

test("a stop fails its station, and a leaked secret fails the pull request station", () => {
  const stopped = stopAt(fresh().state, "intake", "Intake needs you.", []);
  assert.equal(stopped.stations[1]?.status, "failed");
  assert.deepEqual(stopped.blocked, { reason: "Intake needs you.", problems: [] });
  const leak = [{ title: "The change contains a GitHub token", detail: "Look at the log." }];
  const found = secretFound(fresh().state, leak);
  assert.equal(found.stations.at(-1)?.status, "failed");
  assert.equal(found.blocked?.reason, "The line found a secret in its own output.");
});

test("a size says what it leaves out, and who found the change bigger", () => {
  const grew = { by: "Build", from: "small", why: "It needs a saved field" };
  const size = sizeOf(config, "feature", "standard", "started as small", grew);
  assert.equal(size.full, "standard");
  assert.deepEqual(size.grew, grew);
  assert.deepEqual(sizeOf(config, "feature", "small", "one label").skipped, ["Plan"]);
  assert.equal("grew" in sizeOf(config, "feature", "small", "one label"), false);
});
