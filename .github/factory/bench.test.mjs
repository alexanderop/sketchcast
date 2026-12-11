// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { judgePrompt, planTrials, report, summarize, writeConfig } from "./bench.mjs";
import { loadScorer, loadSuites, scorerErrors, startOf, suiteErrors } from "./suites.mjs";
import { fetchPstack, loadConfig } from "./config.mjs";

fetchPstack(loadConfig());
const config = loadConfig();
const loaded = loadScorer("correctness");
assert.ok(loaded, "scorers/correctness/scorer.md is there");
const scorer = loaded;
const START = "a".repeat(40);

const task = (changes = {}) => ({
  title: "A task",
  prompt: "Do it.",
  successCriteria: "1. It is done.",
  startingRepoRefs: [`github.com:alexanderop/sketchcast@${START}`],
  ...changes,
});

const suite = (changes = {}) => ({
  slug: "demo",
  description: "What a change costs.",
  configurations: [{ name: "baseline" }],
  tasks: ["one"],
  taskFiles: { one: task() },
  ...changes,
});

const trial = (changes = {}) => ({
  id: "01",
  task: "one",
  configuration: "baseline",
  rep: 1,
  dir: "/runs/01",
  shipped: true,
  changed: true,
  usd: 4,
  minutes: 10,
  reworks: 0,
  verdict: { label: "correct", score: 1, reason: "Every criterion holds.", usd: 0.5 },
  ...changes,
});

test("the suites and the judge in the repository are valid", () => {
  const suites = loadSuites();
  assert.ok(suites.length > 0);
  assert.deepEqual(scorerErrors(scorer, "correctness"), []);
  assert.deepEqual(
    suites.flatMap((entry) => suiteErrors(entry, config)),
    [],
  );
});

test("a valid suite has no problem", () => {
  assert.deepEqual(suiteErrors(suite(), config), []);
});

test("a task needs a prompt, success criteria and a full commit", () => {
  const errors = suiteErrors(
    suite({
      taskFiles: {
        one: task({ successCriteria: " ", startingRepoRefs: ["github.com:a/b@6b934f0"] }),
      },
    }),
    config,
  );
  assert.equal(errors.length, 2);
  assert.match(errors[0], /tasks\/one\.yaml: needs "successCriteria"/);
  assert.match(errors[1], /40-character commit/);
});

test("a task starts at the commit of its one pinned repository", () => {
  assert.equal(startOf(task()), START);
  const object = { codeForge: "github", owner: "alexanderop", repo: "sketchcast", ref: START };
  assert.equal(startOf(task({ startingRepoRefs: [object] })), START);
  assert.equal(startOf(task({ startingRepoRefs: [] })), undefined);
  assert.equal(startOf(task({ startingRepoRefs: [object, object] })), undefined);
});

test("the task list and the task files must name the same tasks", () => {
  const errors = suiteErrors(
    suite({ tasks: ["one", "two"], taskFiles: { one: task(), three: task() } }),
    config,
  );
  assert.match(errors[0], /tasks\/two\.yaml: is missing/);
  assert.match(errors[1], /tasks\/three\.yaml: is not listed/);
});

test("a configuration can change only what the line can take", () => {
  const configurations = [
    { name: "baseline" },
    { name: "baseline", "x-sketchcast": { size: "huge" } },
    { name: "Fast One" },
    {
      name: "odd",
      "x-sketchcast": { defaults: { speed: 2 } },
      workers: [{ worker: "nobody", model: "opus", mood: "calm", "x-sketchcast": { pace: 1 } }],
    },
    { name: "extra", prompt: "be quick", "x-sketchcast": { size: "small", speed: 2 } },
    { name: "map", workers: { builder: { model: "sonnet" } } },
  ];
  const errors = suiteErrors(suite({ configurations }), config).join("\n");
  assert.match(errors, /size "huge" is no size/);
  assert.match(errors, /needs a "name" of lower-case/);
  assert.match(errors, /defaults\.speed is not one of/);
  assert.match(errors, /workers nobody is no worker/);
  assert.match(errors, /workers nobody: mood is not one of/);
  assert.match(errors, /workers nobody: x-sketchcast\.pace is not one of/);
  assert.match(errors, /"prompt" is not one of/);
  assert.match(errors, /x-sketchcast\.speed is not one of size, ref, defaults/);
  assert.match(errors, /"workers" is a list of \{worker, model\}/);
  assert.match(errors, /two configurations share a name/);
});

test("a suite takes at most six configurations", () => {
  const configurations = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ name: `c${n}` }));
  assert.match(suiteErrors(suite({ configurations }), config)[0], /1 to 6 of them/);
});

test("a judge needs a label that can pass", () => {
  const errors = scorerErrors({ ...scorer, passingScore: 2 }, "correctness");
  assert.match(errors[0], /no label reaches the passingScore/);
  assert.match(scorerErrors(undefined, "gone")[0], /scorers\/gone\/scorer\.md: is missing/);
});

test("a configuration writes its own copy of the factory config", () => {
  const target = mkdtempSync(path.join(os.tmpdir(), "bench-config-"));
  writeConfig(
    {
      name: "cheap",
      "x-sketchcast": { defaults: { max_usd: 5, effort: "medium" } },
      workers: [
        { worker: "builder", model: "sonnet" },
        { worker: "planner", model: "opus", "x-sketchcast": { effort: "low" } },
      ],
    },
    target,
  );
  const changed = loadConfig(target);
  assert.equal(changed.defaults.max_usd, 5);
  assert.equal(changed.defaults.effort, "medium");
  assert.equal(changed.defaults.model, config.defaults.model);
  assert.equal(changed.workers.builder?.model, "sonnet");
  assert.equal(changed.workers.builder?.effort, config.workers.builder?.effort);
  assert.equal(changed.workers.planner?.effort, "low");
  assert.equal(changed.workers.builder?.instructions, config.workers.builder?.instructions);
  assert.equal(changed.workers.reviewer?.model, config.workers.reviewer?.model);
  assert.deepEqual(Object.keys(changed.playbooks), Object.keys(config.playbooks));
});

test("a baseline configuration copies the factory config unchanged", () => {
  const target = mkdtempSync(path.join(os.tmpdir(), "bench-config-"));
  writeConfig({ name: "baseline" }, target);
  for (const file of ["factory.yaml", "workers/builder/worker.md", "stages/build.md"]) {
    assert.equal(
      readFileSync(path.join(target, file), "utf8"),
      readFileSync(path.join(import.meta.dirname, file), "utf8"),
    );
  }
});

test("a suite plans one trial per task, configuration and repetition", () => {
  const two = suite({
    configurations: [{ name: "baseline" }, { name: "cheap" }],
    tasks: ["one", "two"],
    "x-sketchcast": { repetitions: 2 },
  });
  const all = planTrials(two);
  assert.equal(all.length, 8);
  assert.deepEqual(all[0], { task: "one", configuration: "baseline", rep: 1, id: "01" });
  assert.deepEqual(all.at(-1), { task: "two", configuration: "cheap", rep: 2, id: "08" });
  const some = planTrials(two, { tasks: ["two"], configurations: ["cheap"], repetitions: 3 });
  assert.deepEqual(
    some.map((entry) => `${entry.task} ${entry.configuration} ${entry.rep}`),
    ["two cheap 1", "two cheap 2", "two cheap 3"],
  );
});

test("the judge reads the criteria and never the configuration", () => {
  const prompt = judgePrompt(scorer, task({ successCriteria: "1. Redo stays lit." }), "/p.patch");
  assert.match(prompt, /1\. Redo stays lit\./);
  assert.match(prompt, new RegExp(`on commit \`${START}\``));
  assert.match(prompt, /`\/p\.patch`/);
  for (const label of scorer.labels) assert.ok(prompt.includes(`\`${label.value}\``));
  assert.doesNotMatch(prompt, /baseline|configuration/);
});

test("a trial without a score is left out, not counted as wrong", () => {
  const trials = [
    trial(),
    trial({ id: "02", usd: 6, shipped: false, verdict: { label: "incorrect", score: 0, usd: 0 } }),
    trial({ id: "03", usd: 2, verdict: { error: "The judge gave no result", usd: 0 } }),
    trial({ id: "04", configuration: "cheap", usd: 1, verdict: { label: "correct", score: 1 } }),
  ];
  const [baseline, cheap] = summarize(trials, 1);
  assert.deepEqual(
    { ...baseline, minutes: undefined, reworks: undefined },
    {
      name: "baseline",
      trials: 3,
      scored: 2,
      right: 1,
      score: 0.5,
      shipped: 2,
      usd: 4,
      totalUsd: 12,
      minutes: undefined,
      reworks: undefined,
    },
  );
  assert.equal(cheap.right, 1);
  assert.equal(cheap.usd, 1);
});

test("the report shows right and cost side by side and names the trials with no score", () => {
  const text = report({
    suite: { ...suite(), commit: "6b934f0", dirty: true },
    trials: [
      trial(),
      trial({
        id: "02",
        shipped: false,
        stopped: "Review needs you.",
        verdict: { error: "The judge gave no result", usd: 0 },
      }),
    ],
    passingScore: 1,
    at: "20261209T180000",
  });
  assert.match(
    text,
    /\| baseline \| 1\/1 \| 1\.00 \| 1\/2 \| 0\.0 \| \$4\.00 \| 10 min \| \$8\.00 \|/,
  );
  assert.match(text, /\*\*1 trial\(s\) have no score\*\* \(02\)/);
  assert.match(text, /plus uncommitted changes/);
  assert.match(text, /The lines cost \$8\.00 and the judge \$0\.50/);
  assert.match(text, /Line: stopped\. Review needs you\./);
  assert.match(text, /\| one \| correct · \$4\.00<br>no score · \$4\.00 \|/);
});
