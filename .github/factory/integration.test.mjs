// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { HERE, run } from "./shared.mjs";

for (const scenario of ["sessions", "resume", "owner", "secret", "collect", "publish"]) {
  test(`factory integration: ${scenario}`, (t) => {
    const cwd = mkdtempSync(path.join(os.tmpdir(), "factory-test-"));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const done = run("bash", [path.join(HERE, "integration.sh"), scenario], {
      cwd,
      env: {
        PATH: process.env.PATH,
        HOME: cwd,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_AUTHOR_NAME: "Test",
        GIT_AUTHOR_EMAIL: "test@example.org",
        GIT_COMMITTER_NAME: "Test",
        GIT_COMMITTER_EMAIL: "test@example.org",
      },
    });
    assert.equal(done.status, 0, done.out + done.err);
  });
}
