// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { guardProblems, patchFiles } from "./guard.mjs";
import { sandboxed } from "./station.mjs";
import { allowedHost, decide, refusedHosts } from "./network.mjs";
import { secretsIn } from "./secrets.mjs";

/** @param {string} file @param {...string} added */
const diff = (file, ...added) =>
  [
    `diff --git a/${file} b/${file}`,
    `--- a/${file}`,
    `+++ b/${file}`,
    "@@ -1 +1 @@",
    ...added.map((line) => `+${line}`),
  ].join("\n");

/** @param {{ title: string }[]} problems */
const titles = (problems) => problems.map((problem) => problem.title);

test("the guard lets an ordinary change through", () => {
  const patch = diff("apps/web/src/Timeline.ts", 'export const label = "Play";');
  assert.deepEqual(guardProblems({ patch, rules: [{ name: "Test", protect: [".github/"] }] }), []);
});

test("the guard reads every file and every added line of a patch", () => {
  const patch = `${diff("a.ts", "one", "two")}\n${diff("b.ts", "three")}`;
  assert.deepEqual(patchFiles(patch), [
    { paths: ["a.ts"], added: ["one", "two"] },
    { paths: ["b.ts"], added: ["three"] },
  ]);
});

test("the guard stops a change to a protected path, under either name of a rename", () => {
  const patch = "diff --git a/.claude/hooks/x.sh b/tools/x.sh\nsimilarity index 100%";
  const problems = guardProblems({ patch, rules: [{ name: "Test", protect: [".claude/hooks/"] }] });
  assert.deepEqual(titles(problems), ["The change touches protected files"]);
});

test("the guard stops a secret in the patch or in a work order", () => {
  const token = `ghp_${"a".repeat(36)}`;
  assert.deepEqual(titles(guardProblems({ patch: diff("x.ts", `const t = "${token}";`) })), [
    "The change or a work order contains a GitHub token",
  ]);
  assert.equal(guardProblems({ patch: "", texts: [`note ${token}`] }).length, 1);
});

test("the guard stops an install script, and lets other scripts through", () => {
  const install = diff("package.json", '    "postinstall": "node x.js",');
  assert.deepEqual(titles(guardProblems({ patch: install })), [
    "The change adds an install script",
  ]);
  const ordinary = diff("package.json", '    "lint": "oxlint",');
  assert.deepEqual(guardProblems({ patch: ordinary }), []);
});

test("the guard stops a lockfile entry from outside the npm registry", () => {
  const outside = diff("pnpm-lock.yaml", "    resolution: {tarball: https://evil.test/x.tgz}");
  assert.deepEqual(titles(guardProblems({ patch: outside })), [
    "The lockfile takes a package from outside the npm registry",
  ]);
  const registry = diff(
    "pnpm-lock.yaml",
    "    resolution: {integrity: sha512-abc, tarball: https://registry.npmjs.org/x/-/x-1.0.0.tgz}",
  );
  assert.deepEqual(guardProblems({ patch: registry }), []);
});

test("the guard stops a change that is too large", () => {
  const patch = diff("big.bin", "x".repeat(2 * 1024 * 1024));
  assert.deepEqual(titles(guardProblems({ patch, maxPatchMb: 1 })), ["The change is 2.0 MB"]);
});

test("a token of the run is found in base64, hex or backwards too", () => {
  const value = "some-opaque-run-value-123";
  for (const written of [
    Buffer.from(value).toString("base64").replace(/=+$/, ""),
    Buffer.from(value).toString("hex"),
    [...value].reverse().join(""),
  ]) {
    assert.deepEqual(secretsIn(`+x = "${written}"`, [value]), ["a token of this run"]);
  }
});

test("the proxy lets through only listed names on port 443", () => {
  const allowed = ["api.anthropic.com", "*.jsdelivr.net"];
  assert.equal(allowedHost("API.anthropic.com.", allowed), true);
  assert.equal(allowedHost("cdn.jsdelivr.net", allowed), true);
  assert.equal(allowedHost("jsdelivr.net", allowed), false);
  assert.equal(allowedHost("api.anthropic.com.evil.test", allowed), false);
  assert.equal(decide("api.anthropic.com:443", allowed).allow, true);
  assert.equal(decide("api.anthropic.com:22", allowed).allow, false);
  assert.equal(decide("160.79.104.10:443", allowed).allow, false);
  assert.equal(decide("[::1]:443", allowed).allow, false);
});

test("the network report counts each refused host", () => {
  const log =
    "allow api.anthropic.com:443\ndeny evil.test:443\ndeny evil.test:443\ndeny x.test:443\n";
  assert.deepEqual(refusedHosts(log), [
    ["evil.test:443", 2],
    ["x.test:443", 1],
  ]);
});

test("with a sandbox, a command runs through sudo and sandbox.sh exec", () => {
  assert.deepEqual(sandboxed("claude", ["-p"], ""), ["claude", ["-p"]]);
  const [command, args] = sandboxed("claude", ["-p"], "/w/sandbox.sh");
  assert.equal(command, "sudo");
  assert.deepEqual(args.slice(-5), ["/w/sandbox.sh", "exec", "--", "claude", "-p"]);
});
