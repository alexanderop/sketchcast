// @ts-check
// `pnpm factory`: the whole line on this machine, in a fresh clone.
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  statSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";
import { checkArtifacts } from "./secrets.mjs";
import { fail, HERE, run } from "./shared.mjs";
import { OWN, readYaml } from "./tree.mjs";

const REPO = path.resolve(HERE, "../..");
const LINE = path.join(HERE, "line.mjs");
const RUNS = path.join(os.tmpdir(), "sketchcast-factory");

const HELP = `Run the factory line on this machine. No issue, no push, no pull request.

  pnpm factory "When I rename a part and press Undo, the old name comes back."
  pnpm factory --file request.md
  pnpm factory --fake "anything"            no agent runs: tests the line's own plumbing in seconds
  pnpm factory --size small "Rename the Save button to Store."
                                            pick the size yourself, like a factory:small label
  pnpm factory --run <dir> --from review    continue an earlier run at one station
  pnpm factory --run <dir> --only verify    run one station of an earlier run and stop
  pnpm factory --run <dir> --rework "Make the switch smaller."
                                            send an earlier run back with a review comment
  pnpm factory --at <commit> "..."          start from that commit instead of the last one
  pnpm factory --config <dir> "..."         read factory.yaml, stages and workers from <dir>
  pnpm factory --dir <dir> "..."            keep the run in <dir>

The line works in a fresh clone of the last commit under ${RUNS}.
Changes you have not committed are not in it. The factory config is read from this checkout,
so a change to .github/factory is tested before you commit it.
A run ends with the patch, the work orders, the proof and the pull request text in <dir>/out.`;

// The command writes to this terminal. One that cannot start ends the run.
/** @param {string} command @param {string[]} args @param {import("node:child_process").SpawnSyncOptions} [options] */
function shown(command, args, options = {}) {
  const done = run(command, args, { stdio: "inherit", ...options });
  if (done.error) fail(`${command}: ${done.error.message}`);
  return done.status ?? 1;
}

/** @param {{ at?: string, into?: string, install: boolean }} start @returns {string} the run's folder */
function newRun({ at = "HEAD", into, install }) {
  const stamp = new Date().toISOString().replaceAll(/[-:]/g, "").slice(0, 15);
  const dir = into ? path.resolve(into) : path.join(RUNS, stamp);
  const tree = path.join(dir, "tree");
  if (existsSync(tree)) fail(`${dir} already holds a run: continue it with --run`);
  mkdirSync(dir, { recursive: true });
  console.log(`A fresh clone at ${at}: ${tree}`);
  if (shown("git", ["clone", "-q", "--local", "--no-checkout", REPO, tree]) !== 0) process.exit(1);
  if (shown("git", ["checkout", "-q", "--detach", at], { cwd: tree }) !== 0) process.exit(1);
  if (!install) return dir;
  console.log("Installing the project in the clone.");
  const installed = shown("pnpm", ["install", "--frozen-lockfile", "--silent"], { cwd: tree });
  if (installed !== 0) process.exit(1);
  if (existsSync(path.join(tree, ".github/factory/tsconfig.json"))) {
    const tools = shown(
      "npm",
      ["ci", "--prefix", ".github/factory", "--ignore-scripts", "--omit=optional", "--no-audit"],
      { cwd: tree },
    );
    if (tools !== 0) process.exit(1);
  }
  return dir;
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    file: { type: "string" },
    fake: { type: "boolean" },
    run: { type: "string" },
    from: { type: "string" },
    only: { type: "string" },
    rework: { type: "string" },
    size: { type: "string" },
    at: { type: "string" },
    config: { type: "string" },
    dir: { type: "string" },
  },
});

const resumes = values.from ?? values.only ?? values.rework;
const request = values.file ? readFileSync(values.file, "utf8") : positionals.join(" ");
if (values.help || (!request.trim() && !resumes)) {
  console.log(HELP);
  process.exit(values.help ? 0 : 2);
}
if (resumes && !values.run)
  fail("--from, --only and --rework continue an earlier run: add --run <dir>");
if (values.run && !resumes) fail("--run needs --from, --only or --rework");
if (values.run && (values.at ?? values.dir)) fail("--at and --dir start a new run: drop --run");

const config = values.config ? path.resolve(values.config) : HERE;
const factory = readYaml(path.join(config, "factory.yaml"));
const sizes = Object.keys(factory[OWN]?.sizes ?? {});
if (values.size && !sizes.includes(values.size)) fail(`--size is one of: ${sizes.join(", ")}`);

const dir = values.run
  ? path.resolve(values.run)
  : newRun({ at: values.at, into: values.dir, install: !values.fake });
const tree = path.join(dir, "tree");
const out = path.join(dir, "out");
if (existsSync(out) && !statSync(out).isDirectory()) fail("Output path is not a directory");
if (!existsSync(path.join(tree, ".git"))) fail(`${dir} is no factory run: it has no tree/`);

/** @type {NodeJS.ProcessEnv} */
const env = {
  ...process.env,
  FACTORY_DRY: "1",
  ISSUE: "local",
  GH_REPO: "local/local",
  RUN_URL: dir,
};
if (values.fake) env.FACTORY_FAKE = "1";
if (values.config) env.FACTORY_CONFIG = config;
if (values.from ?? values.only) env.FACTORY_FROM = values.from ?? values.only;
if (values.only) env.FACTORY_ONLY = "1";
if (values.rework) env.TRIGGER = "factory:rework";
if (values.size) env.ISSUE_LABELS = `factory:${values.size}`;

/** @param {string[]} args */
const line = (args) => shown("node", [LINE, ...args], { cwd: tree, env });
if (line(["pstack"]) !== 0) process.exit(1);
mkdirSync(path.join(tree, ".factory"), { recursive: true });
if (values.rework) {
  writeFileSync(
    path.join(tree, ".factory/owner-review.md"),
    `# Review by the owner\n\nThe owner read the change and sent it back with these comments.\n\n## About the whole change\n\n${values.rework.trim()}\n`,
  );
} else if (!resumes) {
  const [title, ...body] = request.trim().split("\n");
  env.ISSUE_TITLE = title;
  env.ISSUE_BODY = body.join("\n");
  if (line(["request"]) !== 0) process.exit(1);
}

const ended = line(["run"]);
const pending = mkdtempSync(path.join(dir, "pending-"));
try {
  if (line(["collect", pending]) !== 0)
    throw new Error("Collection failed. No new output was published.");
  if (ended === 0 && !values.only && !values.fake && line(["ready", pending]) !== 0) {
    throw new Error("The run has incomplete deliverables.");
  }
  checkArtifacts(pending);
  if (existsSync(out)) {
    const backup = mkdtempSync(path.join(dir, "previous-"));
    renameSync(out, path.join(backup, "out"));
  }
  renameSync(pending, out);
} finally {
  rmSync(pending, { recursive: true, force: true });
}
const status = path.join(out, "status.md");
if (existsSync(status)) console.log(`\n${readFileSync(status, "utf8")}`);
console.log(
  [
    values.only
      ? "The station ran alone: its outcome is above."
      : ended === 0
        ? "The line shipped."
        : "The line stopped.",
    `Run:            ${dir}`,
    `Change:         ${path.join(out, "change.patch")}`,
    `Pull request:   ${path.join(out, "pr-body.md")}`,
    `Proof:          ${path.join(out, "proof.webm")}`,
    `Work orders:    ${out}`,
    `Go on from one station:  pnpm factory --run ${dir} --from <station>`,
  ].join("\n"),
);
process.exit(ended);
