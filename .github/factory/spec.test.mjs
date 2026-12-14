// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse as parseYaml, stringify } from "yaml";
import { configErrors, fetchPstack, loadConfig } from "./config.mjs";
import { specErrors } from "./spec.mjs";
import { readFrontmatter } from "./tree.mjs";

const HERE = import.meta.dirname;
const SCHEMAS = path.join(HERE, "open-factory-spec");
const PARTS = [
  "factory.yaml",
  "hooks",
  "stages",
  "workers",
  "automations",
  "scorers",
  "benchmarks",
];

fetchPstack(loadConfig());

// A copy of the real factory tree to break.
function copy() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "factory-spec-"));
  for (const part of PARTS)
    cpSync(path.join(HERE, part), path.join(dir, part), { recursive: true });
  return dir;
}

// The document is the yaml package's own `any`: each test changes whatever part it breaks.
/** @param {string} dir @param {string} file @param {(value: ReturnType<typeof parseYaml>) => void} change */
function editYaml(dir, file, change) {
  const full = path.join(dir, file);
  const value = parseYaml(readFileSync(full, "utf8"));
  change(value);
  writeFileSync(full, stringify(value));
}

/** @param {string} dir */
const errorsOf = (dir) => specErrors(dir, SCHEMAS).join("\n");

test("the factory tree follows the Open Factory Spec", () => {
  assert.deepEqual(specErrors(HERE, SCHEMAS), []);
});

test("a key of the line's own outside `x-` is refused, with the place it is at", () => {
  const dir = copy();
  editYaml(dir, "factory.yaml", (factory) => {
    factory.limits = { rework_rounds: 2 };
    factory.blueprint.stages["feature-plan"].skills = ["how"];
  });
  const errors = errorsOf(dir);
  assert.match(errors, /factory\.yaml \$\.limits: is no key of the spec/);
  assert.match(errors, /\$\.blueprint\.stages\.feature-plan\.skills: is no key of the spec/);
});

test("a second foreman, a missing stage and a missing worker are found", () => {
  const dir = copy();
  writeFileSync(
    path.join(dir, "workers/builder/worker.md"),
    readFileSync(path.join(dir, "workers/builder/worker.md"), "utf8").replace(
      "workerRole: implement",
      "workerRole: foreman",
    ),
  );
  editYaml(dir, "factory.yaml", (factory) => {
    factory.blueprint.stages["feature-review"].to[0].stage = "feature-nowhere";
    factory.blueprint.stages["feature-plan"].worker = "architect";
  });
  const errors = errorsOf(dir);
  assert.match(errors, /exactly one worker has workerRole foreman, and 2 do \(builder, foreman\)/);
  assert.match(errors, /blueprint\.worker "foreman" is not the foreman worker/);
  assert.match(errors, /stages\.feature-review\.to: "feature-nowhere" is no stage of this scope/);
  assert.match(errors, /stages\.feature-plan: worker "architect" is no folder in workers\//);
});

test("start may not go to end, and end must be reachable", () => {
  const dir = copy();
  editYaml(dir, "factory.yaml", (factory) => {
    factory.blueprint.start.to = "end";
    factory.blueprint.stages.ship.to = "ship";
    factory.blueprint.stages.blocked.to = "blocked";
  });
  const errors = errorsOf(dir);
  assert.match(errors, /blueprint\.start\.to: goes to "end"/);
  assert.match(errors, /blueprint: no route from start reaches "end"/);
});

test("the foreman does not staff a nested scope, and stage names are unique across scopes", () => {
  const dir = copy();
  editYaml(dir, "factory.yaml", (factory) => {
    factory.blueprint.stages.inner = {
      worker: "builder",
      start: { to: "intake" },
      stages: { intake: { worker: "foreman", prompt: "Hi.", to: "end" } },
      to: "end",
    };
  });
  const errors = errorsOf(dir);
  assert.match(errors, /stages\.inner\.stages\.intake: another stage has the same name/);
  assert.match(errors, /stages\.inner\.stages\.intake: the foreman staffs the root scope only/);
});

test("a prompt file must be a file inside the root, and no part of the tree is a symlink", () => {
  const dir = copy();
  editYaml(dir, "factory.yaml", (factory) => {
    factory.blueprint.stages["feature-plan"].prompt = { file: "../outside.md" };
    factory.blueprint.stages["feature-build"].prompt = { file: "stages/gone.md" };
  });
  symlinkSync(path.join(dir, "stages/plan.md"), path.join(dir, "stages/linked.md"));
  const errors = errorsOf(dir);
  assert.match(errors, /feature-plan\.prompt\.file: \.\.\/outside\.md is outside the factory root/);
  assert.match(errors, /feature-build\.prompt\.file: stages\/gone\.md is no file/);
  assert.match(errors, /stages\/linked\.md: is a symlink/);
});

test("a worker needs its frontmatter fences, and may not name spawnableBy next to a blueprint", () => {
  const dir = copy();
  writeFileSync(path.join(dir, "workers/planner/worker.md"), "description: no fences\n\nPlan.\n");
  const reviewer = path.join(dir, "workers/reviewer/worker.md");
  writeFileSync(
    reviewer,
    readFileSync(reviewer, "utf8").replace(
      "workerRole: review",
      "workerRole: review\nspawnableBy: []",
    ),
  );
  const errors = errorsOf(dir);
  assert.match(errors, /workers\/planner\/worker\.md: starts with a `---` line/);
  assert.match(errors, /workers\/reviewer\/worker\.md: spawnableBy is not allowed/);
});

test("a scorer needs a passing and a failing label, and a suite lists each task file once", () => {
  const dir = copy();
  const scorer = path.join(dir, "scorers/correctness/scorer.md");
  writeFileSync(scorer, readFileSync(scorer, "utf8").replace("passingScore: 1", "passingScore: 0"));
  editYaml(dir, "benchmarks/line/suite.yaml", (suite) => {
    suite.tasks = ["one-word-counter", "gone"];
    suite.configurations.push({ name: "baseline" });
  });
  editYaml(dir, "benchmarks/line/tasks/one-word-counter.yaml", (task) => {
    task.startingRepoRefs = ["github.com:alexanderop/sketchcast@6b934f0"];
  });
  const errors = errorsOf(dir);
  assert.match(errors, /scorer\.md: no label is below passingScore/);
  assert.match(errors, /task "gone" has no file/);
  assert.match(errors, /scene-count-in-outline\.yaml: is not listed once/);
  assert.match(errors, /suite\.yaml: two configurations share a name/);
  assert.match(errors, /one-word-counter\.yaml \$\.startingRepoRefs\[0\]/);
});

test("an automation names a real stage, one unnamed schedule at most, and a declared repository", () => {
  const dir = copy();
  const go = path.join(dir, "automations/go/automation.md");
  writeFileSync(
    go,
    readFileSync(go, "utf8").replace(
      "triggers:",
      [
        "stage: feature-nowhere",
        "triggers:",
        '  - { provider: schedule, event: cron_fired, schedule: { cron: "0 3 * * *" } }',
        '  - { provider: schedule, event: cron_fired, schedule: { cron: "0 4 * * *" } }',
      ].join("\n"),
    ),
  );
  const rework = path.join(dir, "automations/rework/automation.md");
  writeFileSync(
    rework,
    readFileSync(rework, "utf8").replace(
      "triggers:",
      "worker: architect\nrequiredRepos:\n  - { owner: nobody, name: nothing }\ntriggers:",
    ),
  );
  const planner = path.join(dir, "workers/planner/worker.md");
  writeFileSync(
    planner,
    readFileSync(planner, "utf8").replace(
      "workerRole: spec",
      "workerRole: spec\nrequiredRepos:\n  - { owner: alexanderop, name: sketchcast, codeForge: gitlab }",
    ),
  );
  mkdirSync(path.join(dir, "automations/empty"));
  const errors = errorsOf(dir);
  assert.match(errors, /go\/automation\.md: stage "feature-nowhere" is no stage of the blueprint/);
  assert.match(errors, /go\/automation\.md: 2 schedules have no name/);
  assert.match(errors, /rework\/automation\.md: worker "architect" is no folder in workers\//);
  assert.match(errors, /rework\/automation\.md: requiredRepos nobody\/nothing is no repository/);
  assert.match(
    errors,
    /planner\/worker\.md: requiredRepos alexanderop\/sketchcast is no repository/,
  );
  assert.match(errors, /automations\/empty\/automation\.md: is missing/);
});

test("the workflow starts on the labels the automations name, with the secrets factory.yaml lists", () => {
  const workflow = readFileSync(path.join(HERE, "../workflows/factory.yml"), "utf8");
  /** @param {RegExp} pattern */
  const found = (pattern) => [...new Set([...workflow.matchAll(pattern)].map((m) => m[1]))].sort();
  const declared = readdirSync(path.join(HERE, "automations"))
    .flatMap(
      (name) =>
        readFrontmatter(path.join(HERE, "automations", name, "automation.md"))?.data.triggers,
    )
    .flatMap((trigger) => trigger.filter.labels.in)
    .sort();
  assert.deepEqual(declared, found(/github\.event\.label\.name == '([^']+)'/g));
  const factory = parseYaml(readFileSync(path.join(HERE, "factory.yaml"), "utf8"));
  assert.deepEqual(factory.secrets.toSorted(), found(/secrets\.([A-Z0-9_]+)/g));
});

test("the line needs an end stage pair, intake's ways in and one blueprint route per stage name", () => {
  const dir = copy();
  editYaml(dir, "factory.yaml", (factory) => {
    const stages = factory.blueprint.stages;
    stages.intake.to = stages.intake.to.filter(
      /** @param {{ stage: string }} edge */ (edge) => edge.stage !== "feature-build",
    );
    stages.ship.worker = "builder";
  });
  assert.match(
    configErrors(loadConfig(dir)).join("\n"),
    /stages\.ship: an end, with worker foreman/,
  );
  editYaml(dir, "factory.yaml", (factory) => {
    factory.blueprint.stages.ship.worker = "foreman";
  });
  assert.match(
    configErrors(loadConfig(dir)).join("\n"),
    /intake: needs an edge to "feature-build", where feature at size small starts/,
  );
  editYaml(dir, "factory.yaml", (factory) => {
    const stages = factory.blueprint.stages;
    stages["docs-plan"] = stages["feature-plan"];
  });
  assert.match(
    configErrors(loadConfig(dir)).join("\n"),
    /stages\.docs-plan: its name must start with one blueprint route name and a dash/,
  );
});

test("a checks stage is a command of the foreman, and the line reads it as one", () => {
  const config = loadConfig();
  const checks = config.playbooks.feature.stages.checks;
  assert.equal(checks.run, "pnpm check");
  assert.equal(checks.worker, undefined);
  assert.equal(checks.timeout_minutes, 20);
  assert.equal(config.workers.foreman?.role, "foreman");
});
