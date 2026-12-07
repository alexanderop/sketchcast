import assert from "node:assert/strict";
import { test } from "node:test";
import { configErrors, intakeLine, lineOf, loadConfig, promptFor, runLine } from "./line.mjs";
import { render } from "./status.mjs";

const config = loadConfig();
const feature = lineOf(config, "feature");

function drive(line, outcomes) {
  const visits = [];
  const events = [];
  const io = {
    begin: (key, round) => visits.push(`${key}#${round}`),
    exec(key) {
      const outcome = (outcomes[key] ?? []).shift() ?? "pass";
      const problems = outcome === "pass" ? [] : [{ title: "p", detail: "d" }];
      return { outcome, document: "", problems };
    },
    done: () => {},
    rework: (key, next, round) => events.push(`rework ${key}->${next} after ${round}`),
    blocked: (key, reason) => events.push(`blocked at ${key}: ${reason}`),
  };
  return { end: runLine(line, io), visits, events };
}

test("the real config has no problems", () => {
  assert.deepEqual(configErrors(config), []);
});

test("there is a playbook for a feature, a bug fix and a refactoring", () => {
  assert.deepEqual(Object.keys(config.playbooks), ["bug-fix", "feature", "refactoring"]);
});

test("a clean feature visits every stage once and ships", () => {
  const { end, visits } = drive(feature, {});
  assert.equal(end, "ship");
  assert.deepEqual(visits, ["plan#1", "build#1", "checks#1", "review#1", "verify#1"]);
});

test("a bug fix reproduces first and has no plan", () => {
  const { end, visits } = drive(lineOf(config, "bug-fix"), {});
  assert.equal(end, "ship");
  assert.deepEqual(visits, ["reproduce#1", "build#1", "checks#1", "review#1", "verify#1"]);
});

test("a bug that cannot be reproduced stops before anything is built", () => {
  const { end, visits } = drive(lineOf(config, "bug-fix"), { reproduce: ["blocked"] });
  assert.equal(end, "blocked");
  assert.deepEqual(visits, ["reproduce#1"]);
});

test("a review finding sends the work back to build and the rest of the line runs again", () => {
  const { end, visits, events } = drive(feature, { review: ["rework"] });
  assert.equal(end, "ship");
  assert.deepEqual(events, ["rework review->build after 1"]);
  assert.deepEqual(visits.slice(-4), ["build#2", "checks#2", "review#2", "verify#2"]);
});

test("the line stops when the rework limit is used up", () => {
  const { end, visits, events } = drive(feature, { review: ["rework", "rework", "rework"] });
  assert.equal(end, "blocked");
  assert.equal(visits.filter((v) => v.startsWith("build")).length, config.limits.rework_rounds + 1);
  assert.match(events.at(-1), /^blocked at review: Still not right after 3 rounds/);
});

test("rework from different stations shares one limit", () => {
  const { end, visits } = drive(feature, { checks: ["rework"], verify: ["rework", "rework"] });
  assert.equal(end, "blocked");
  assert.equal(visits.at(-1), "verify#3");
});

test("an unclear request stops at intake", () => {
  const { end, visits } = drive(intakeLine(config), { intake: ["blocked"] });
  assert.equal(end, "blocked");
  assert.deepEqual(visits, ["intake#1"]);
});

test("a broken playbook is reported in words, with its file", () => {
  const broken = structuredClone(config);
  broken.playbooks.feature.stages.review.to = [{ when: "pass", stage: "nowhere" }];
  delete broken.playbooks["bug-fix"].stages.checks.run;
  delete broken.playbooks.refactoring.description;
  const errors = configErrors(broken).join("\n");
  assert.match(errors, /playbooks\/feature\.yaml: stages\.review: route to "nowhere"/);
  assert.match(errors, /playbooks\/bug-fix\.yaml: stages\.checks: needs exactly one of "worker"/);
  assert.match(errors, /playbooks\/refactoring\.yaml: needs a description/);
});

test("the intake prompt lists the playbooks to pick from", () => {
  const prompt = promptFor(config, config.intake, 1);
  assert.match(prompt, /Pick the playbook/);
  assert.match(prompt, /- `bug-fix`: Something that exists works wrong/);
});

test("a prompt carries the worker, its principles, the rules, the stage and the playbook's addition", () => {
  const build = lineOf(config, "bug-fix").stages.build;
  const first = promptFor(config, build, 1);
  assert.match(first, /You are the build station/);
  assert.match(first, /\*\*Fix root causes\.\*\*/);
  assert.match(first, /Rules for every station/);
  assert.match(first, /Make the change and its tests/);
  assert.match(first, /First write a test that fails because of the bug/);
  assert.match(first, /`pass`, `blocked`/);
  assert.doesNotMatch(first, /This is round/);
  assert.match(promptFor(config, build, 2), /This is round 2/);
});

test("the status comment shows the playbook, the round, the rework and the stop reason", () => {
  const state = {
    runUrl: "https://example.test/run",
    playbook: { name: "bug-fix", description: "Something works wrong." },
    stations: [
      { key: "build", title: "Build", doing: "writing", status: "done", note: "4 min" },
      { key: "review", title: "Review", doing: "reading", status: "doing", round: 2, rounds: 3 },
      { key: "ship", title: "Pull request", doing: "opening", status: "todo" },
    ],
    reworks: [
      {
        round: 1,
        from: "Review",
        to: "Build",
        problems: [{ title: "No test", detail: "Add one" }],
      },
    ],
    totals: { agents: 4, usd: 2.5, ms: 600000 },
  };
  const body = render(state);
  assert.match(body, /Playbook: \*\*bug-fix\*\* · Something works wrong\./);
  assert.match(body, /✅ Build · 4 min/);
  assert.match(body, /🔄 \*\*Review\*\* · round 2 of 3 · reading/);
  assert.match(body, /Round 1: \*\*Review\*\* sent 1 problem\(s\) back to \*\*Build\*\*/);
  assert.match(body, /4 agent run\(s\) · 10 min of agent time · about \$2\.50/);
  state.blocked = { reason: "Review needs you.", problems: [{ title: "Unclear", detail: "Why?" }] };
  assert.match(render(state), /\*\*Stopped\. Review needs you\.\*\*/);
});
