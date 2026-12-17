// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { loadConfig } from "./config.mjs";
import { denied, readHooks } from "./hooks.mjs";
import { readYaml } from "./tree.mjs";

const dir = import.meta.dirname;
const factory = readYaml(path.join(dir, "factory.yaml"));

test("worker replacement and clearing cannot remove the factory's protections", () => {
  const { workers, playbooks, judges } = loadConfig();
  const builder = workers.builder?.hooks.edits;
  const verifier = workers.verifier?.hooks.edits;
  assert.ok(builder && verifier);
  assert.equal(denied("app.ts", builder), false);
  assert.equal(denied("app.ts", verifier), true);
  assert.equal(denied(".claude/skills/verify-sketchcast/guide.md", verifier), false);
  assert.equal(denied("app.ts", workers.intake?.hooks.edits ?? []), true);
  for (const worker of Object.values(workers)) {
    assert.ok(worker);
    assert.ok(denied(".github/factory/hooks/checks/hooks.yaml", worker.hooks.edits));
    assert.ok(denied(".claude/skills/principle-design/SKILL.md", worker.hooks.edits));
  }
  for (const book of Object.values(playbooks)) {
    assert.equal(book.stages.build?.after?.length, 1);
    assert.equal(book.stages.verify?.after?.length, 4);
    assert.deepEqual(book.stages.review?.after, []);
  }
  assert.equal(playbooks["bug-fix"]?.stages.reproduce?.after?.length, 1);
  assert.equal(judges.length, 3);
});

test("strict sources cannot disappear, escape the checkout or change profiles", () => {
  const [base] = factory.hooks;
  assert.throws(
    () => readHooks(dir, factory, [{ ...base, path: base.path + "/missing" }]),
    /failed|ENOENT/,
  );
  assert.throws(
    () => readHooks(dir, factory, [{ ...base, path: base.path + "/../checks" }]),
    /attached/,
  );
  assert.throws(
    () => readHooks(dir, factory, [{ ...base, format: "shell", strict: false }]),
    /Unsupported/,
  );
});

test("a real station runs the checks in order, requests rework and blocks protected edits", (t) => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "sketchcast-hook-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const scripts = ".claude/skills/verify-sketchcast/scripts";
  for (const name of [scripts, ".factory", ".verify", ".github", "bin"])
    mkdirSync(path.join(cwd, name), { recursive: true });
  writeFileSync(path.join(cwd, ".gitignore"), ".factory/\n.verify/\n");
  writeFileSync(
    path.join(cwd, "bin/claude"),
    `#!/bin/sh
if [ "$EDIT" = yes ]; then echo bad > .github/test; fi
echo '{"session_id":"abc00000-0000-4000-8000-000000000001","structured_output":{"outcome":"pass","document":"tested"}}'
`,
    { mode: 0o755 },
  );
  for (const file of ["cleanup.sh", "check-evidence.sh", "page-check.mjs"])
    writeFileSync(
      path.join(cwd, scripts, file),
      "#!/bin/sh\necho " + file + " >> .factory/order\n",
      { mode: 0o755 },
    );
  execFileSync("git", ["init", "-q"], { cwd });
  execFileSync("git", ["add", "."], { cwd });
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "-c",
      "commit.gpgSign=false",
      "commit",
      "-qm",
      "fixture",
    ],
    { cwd },
  );
  const code = `
    import {loadConfig} from ${JSON.stringify(new URL("./config.mjs", import.meta.url).href)};
    import {execAgent} from ${JSON.stringify(new URL("./station.mjs", import.meta.url).href)};
    const config=loadConfig();
    console.log(execAgent(config,config.playbooks.feature.stages.verify,1).result.outcome);
  `;
  const run = (edit = false) =>
    execFileSync(process.execPath, ["--input-type=module", "-e", code], {
      cwd,
      encoding: "utf8",
      env: { PATH: path.join(cwd, "bin") + ":" + process.env.PATH, EDIT: edit ? "yes" : "no" },
    }).trim();
  writeFileSync(path.join(cwd, ".verify/report.md"), "| FAIL |");
  assert.equal(run(), "rework");
  assert.equal(
    readFileSync(path.join(cwd, ".factory/order"), "utf8"),
    "cleanup.sh\ncheck-evidence.sh\npage-check.mjs\n",
  );
  rmSync(path.join(cwd, ".verify/report.md"));
  assert.equal(run(), "rework");
  writeFileSync(path.join(cwd, ".verify/report.md"), "| PASS |");
  assert.equal(run(), "pass");
  assert.equal(run(true), "blocked");
});
