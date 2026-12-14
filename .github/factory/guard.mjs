// The guard: a job with no token and a machine no agent touched reads what the line made,
// before the ship job may publish it. It trusts nothing the line says about the change.
//
//   node guard.mjs <dir>   the output of the line: change.patch and the work orders
// @ts-check
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { secretsIn } from "./secrets.mjs";
import { CONFIG, fail, isMain } from "./shared.mjs";
import { readHooks, denied } from "./hooks.mjs";
import { OWN, readYaml } from "./tree.mjs";
/** @import { Problem } from "./shapes.mjs" */
const LIFECYCLE = /^\s*"(?:pre|post)?(?:install|prepare|prepublish|prepack|postpack)"\s*:/;
const REGISTRY = "https://registry.npmjs.org/";

/** @param {string} patch @returns {{ paths: string[], added: string[] }[]} */
export function patchFiles(patch) {
  /** @type {{ paths: string[], added: string[] }[]} */
  const files = [];
  /** @type {{ paths: string[], added: string[] } | undefined} */
  let current;
  for (const line of String(patch).split("\n")) {
    const head = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (head) {
      current = { paths: [...new Set([String(head[1]), String(head[2])])], added: [] };
      files.push(current);
    } else if (current && line.startsWith("+") && !line.startsWith("+++ ")) {
      current.added.push(line.slice(1));
    }
  }
  return files;
}

/** @param {string[]} items */
const list = (items) =>
  items
    .slice(0, 20)
    .map((item) => `\`${item}\``)
    .join(", ");

/**
 * @param {{ patch: string, texts?: string[], rules?: import("./hooks.mjs").EditRule[], maxPatchMb?: number }} change
 * @returns {Problem[]}
 */
export function guardProblems({ patch, texts = [], rules = [], maxPatchMb = 20 }) {
  const problems = [];
  const mb = Buffer.byteLength(patch) / 1024 / 1024;
  if (mb > maxPatchMb) {
    problems.push({
      title: `The change is ${mb.toFixed(1)} MB`,
      detail: `The guard publishes at most ${maxPatchMb} MB (limits.max_patch_mb).`,
    });
  }
  const files = patchFiles(patch);
  const touched = files.flatMap((file) => file.paths).filter((file) => denied(file, rules));
  if (touched.length > 0) {
    problems.push({
      title: "The change touches protected files",
      detail: `${list(touched)}. These run code without a review of it. Change them by hand.`,
    });
  }
  const added = files.flatMap((file) => file.added).join("\n");
  for (const name of secretsIn(`${added}\n${texts.join("\n")}`)) {
    problems.push({
      title: `The change or a work order contains ${name}`,
      detail: "Look at the run log, and change the secret if it is real.",
    });
  }
  const scripts = files
    .filter((file) => file.paths.some((p) => p.endsWith("package.json")))
    .filter((file) => file.added.some((line) => LIFECYCLE.test(line)))
    .flatMap((file) => file.paths);
  if (scripts.length > 0) {
    problems.push({
      title: "The change adds an install script",
      detail: `${list(scripts)}. An install script runs on every machine that installs the project.`,
    });
  }
  const sources = files
    .filter((file) => file.paths.some((p) => p.endsWith("pnpm-lock.yaml")))
    .flatMap((file) => file.added)
    .filter((line) => /tarball:|\b(?:git\+|github:)|https?:\/\//.test(line))
    .filter((line) => !line.includes(REGISTRY));
  if (sources.length > 0) {
    problems.push({
      title: "The lockfile takes a package from outside the npm registry",
      detail: sources
        .slice(0, 5)
        .map((line) => `\`${line.trim()}\``)
        .join("\n"),
    });
  }
  return problems;
}

/** @param {string} dir */
function readOut(dir) {
  const patchFile = path.join(dir, "change.patch");
  const texts = readdirSync(dir)
    .filter((file) => /\.(md|txt|json)$/.test(file))
    .map((file) => readFileSync(path.join(dir, file), "utf8"));
  return { patch: existsSync(patchFile) ? readFileSync(patchFile, "utf8") : "", texts };
}

if (isMain(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) fail("usage: node guard.mjs <dir>");
  const factory = readYaml(path.join(CONFIG, "factory.yaml"));
  const limits = factory[OWN]?.limits;
  const problems = guardProblems({
    ...readOut(path.resolve(dir)),
    rules: readHooks(CONFIG, factory, factory.hooks ?? []).edits,
    maxPatchMb: limits?.max_patch_mb ?? 20,
  });
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `problems=${JSON.stringify(problems)}\n`);
  }
  if (problems.length === 0) {
    console.log("The guard found nothing. The change may be published.");
  } else {
    for (const problem of problems) console.error(`- ${problem.title}: ${problem.detail}`);
    process.exit(1);
  }
}
