import assert from "node:assert/strict";
import { test } from "node:test";
import { configErrors, loadConfig, promptFor, runLine } from "./line.mjs";
import { render } from "./status.mjs";

const config = loadConfig();

function drive(outcomes) {
  const visits = [];
  const events = [];
  const io = {
    begin: (key, round) => visits.push(`${key}#${round}`),
    exec(key) {
      const queue = outcomes[key] ?? [];
      const outcome = queue.shift() ?? "pass";
      return {
        outcome,
        document: "",
        problems: outcome === "pass" ? [] : [{ title: "p", detail: "d" }],
      };
    },
    done: () => {},
    rework: (key, next, round) => events.push(`rework ${key}->${next} after ${round}`),
    blocked: (key, reason) => events.push(`blocked at ${key}: ${reason}`),
  };
  return { end: runLine(config, io), visits, events };
}

test("the real factory.yaml has no problems", () => {
  assert.deepEqual(configErrors(config), []);
});

test("a clean pass visits every stage once and ships", () => {
  const { end, visits } = drive({});
  assert.equal(end, "ship");
  assert.deepEqual(visits, ["intake#1", "plan#1", "build#1", "checks#1", "review#1", "verify#1"]);
});

test("a review finding sends the work back to build and the whole line runs again", () => {
  const { end, visits, events } = drive({ review: ["rework"] });
  assert.equal(end, "ship");
  assert.deepEqual(events, ["rework review->build after 1"]);
  assert.deepEqual(visits.slice(-4), ["build#2", "checks#2", "review#2", "verify#2"]);
});

test("the line stops when the rework limit is used up", () => {
  const { end, visits, events } = drive({ review: ["rework", "rework", "rework", "rework"] });
  assert.equal(end, "blocked");
  assert.equal(visits.filter((v) => v.startsWith("build")).length, config.limits.rework_rounds + 1);
  assert.match(events.at(-1), /^blocked at review: Still not right after 3 rounds/);
});

test("rework from different stations shares one limit", () => {
  const { end, visits } = drive({ checks: ["rework"], verify: ["rework", "rework"] });
  assert.equal(end, "blocked");
  assert.equal(visits.at(-1), "verify#3");
});

test("an unclear request stops at intake and nothing is built", () => {
  const { end, visits } = drive({ intake: ["blocked"] });
  assert.equal(end, "blocked");
  assert.deepEqual(visits, ["intake#1"]);
});

test("a broken config is reported in words", () => {
  const broken = structuredClone(config);
  broken.stages.review.to = [{ when: "pass", stage: "nowhere" }];
  delete broken.stages.checks.run;
  const errors = configErrors(broken).join("\n");
  assert.match(errors, /stages\.review: route to "nowhere"/);
  assert.match(errors, /stages\.checks: needs exactly one of "worker"/);
});

test("the prompt carries the worker, the rules, the stage and the rework note", () => {
  const first = promptFor(config, config.stages.build, 1);
  assert.match(first, /You are the build station/);
  assert.match(first, /Rules for every station/);
  assert.match(first, /`pass`, `blocked`/);
  assert.doesNotMatch(first, /This is round/);
  assert.match(promptFor(config, config.stages.build, 2), /This is round 2/);
});

test("the status comment shows the round, the rework and the stop reason", () => {
  const state = {
    runUrl: "https://example.test/run",
    stations: [
      { key: "build", title: "Build", doing: "writing", status: "done", note: "4 min" },
      {
        key: "review",
        title: "Review",
        doing: "reading the diff",
        status: "doing",
        round: 2,
        rounds: 3,
      },
      { key: "ship", title: "Pull request", doing: "opening", status: "todo" },
    ],
    reworks: [
      {
        round: 1,
        from: "Review",
        to: "Build",
        problems: [{ title: "No test", detail: "Add one", where: "a.ts:3" }],
      },
    ],
    totals: { agents: 4, usd: 2.5, ms: 600000 },
  };
  const body = render(state);
  assert.match(body, /✅ Build · 4 min/);
  assert.match(body, /🔄 \*\*Review\*\* · round 2 of 3 · reading the diff/);
  assert.match(body, /Round 1: \*\*Review\*\* sent 1 problem\(s\) back to \*\*Build\*\*/);
  assert.match(body, /4 agent run\(s\) · 10 min of agent time · about \$2\.50/);
  state.blocked = {
    reason: "Review needs you.",
    problems: [{ title: "Unclear", detail: "Which part?" }],
  };
  assert.match(render(state), /\*\*Stopped\. Review needs you\.\*\*/);
});
