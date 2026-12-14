// @ts-check
// The local line and the publication guard both read the trusted factory tree.
// A hook can select an existing check, never supply shell text.
import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";

const scripts = ".claude/skills/verify-sketchcast/scripts/";
const checks = new Map([
  ["cleanup", scripts + "cleanup.sh"],
  ["evidence", scripts + "check-evidence.sh"],
  ["page", scripts + "page-check.mjs gate"],
  [
    "report",
    "test -s .verify/report.md && { grep -q '| *FAIL *|' .verify/report.md; test $? -eq 1; }",
  ],
]);

/** @typedef {{name:string, protect?:string[], allowOnly?:string[]}} EditRule */
/** @typedef {{stages:string[], checks:string[]}} CheckRule */
/** @typedef {{edits:EditRule[], passes:CheckRule[]}} Hooks */
/** @typedef {{owner:string, name:string, codeForge?:string}} Repo */
/** @typedef {{format:string, path:string, repository?:Repo, strict?:boolean}} Source */

/** @param {unknown} value @returns {value is string[]} */
const strings = (value) =>
  Array.isArray(value) && value.every((v) => typeof v === "string" && v.trim());

/** @param {string} dir @param {Source} source @param {string[]} stages @returns {Hooks} */
function load(dir, source, stages) {
  let file = dir;
  for (const part of [...source.path.split("/").slice(2), "hooks.yaml"]) {
    file = path.join(file, part);
    if (lstatSync(file).isSymbolicLink()) throw Error("Hook symlink rejected");
  }
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 262144) throw Error("Expected hook file under 256 KiB");
  const document = parse(readFileSync(file, "utf8"), { maxAliasCount: 20 });
  if (source.format === "sketchcast") {
    /** @type {CheckRule[]} */
    const passes = document?.afterPass;
    if (!Array.isArray(passes) || !passes.length || Object.keys(document).length !== 1)
      throw Error("Expected afterPass checks");
    for (const rule of passes) {
      if (
        !strings(rule?.stages) ||
        !rule.stages.length ||
        !rule.stages.every((s) => stages.includes(s)) ||
        !strings(rule.checks) ||
        !rule.checks.length ||
        !rule.checks.every((c) => checks.has(c)) ||
        Object.keys(rule).length !== 2
      )
        throw Error("Invalid afterPass stage or check");
    }
    return { edits: [], passes };
  }
  /** @type {EditRule[]} */
  const edits = document?.afterWorker;
  if (!Array.isArray(edits) || !edits.length || Object.keys(document).length !== 1)
    throw Error("Expected afterWorker rules");
  for (const rule of edits) {
    if (
      typeof rule?.name !== "string" ||
      !rule.name.trim() ||
      Object.keys(rule).length !== 2 ||
      !(strings(rule.protect) || strings(rule.allowOnly)) ||
      [...(rule.protect ?? []), ...(rule.allowOnly ?? [])].some(
        (prefix) =>
          prefix.startsWith("/") ||
          prefix.includes("\\") ||
          prefix.split("/").some((part) => part === ".." || part === "."),
      )
    )
      throw Error("Invalid afterWorker path rule");
  }
  return { edits, passes: [] };
}

/** @param {string} dir @param {{repositories?:Repo[], codeForges?:string[], blueprint?:{stages?:Record<string,unknown>}}} factory @param {Source[]} sources @returns {Hooks} */
export function readHooks(dir, factory, sources) {
  /** @type {Hooks} */
  const result = { edits: [], passes: [] };
  for (const source of sources) {
    if (
      !["factory-code", "sketchcast"].includes(source.format) ||
      (source.format === "sketchcast" && !source.strict)
    )
      throw Error("Unsupported hook profile or enforcement mode: " + source.format);
    const ref = source.repository;
    const matches = factory.repositories?.filter(
      (repo) =>
        ref &&
        ref.owner === repo.owner &&
        ref.name === repo.name &&
        (!ref.codeForge || ref.codeForge === (repo.codeForge ?? factory.codeForges?.[0])),
    );
    if (
      !ref ||
      factory.repositories?.length !== 1 ||
      matches?.length !== 1 ||
      !source.path.startsWith(".github/factory/hooks/") ||
      source.path.includes("\\") ||
      source.path.split("/").some((part) => !part || part === ".." || part === ".")
    )
      throw Error("Expected a hook in the attached Sketchcast repository: " + source.path);
    try {
      const loaded = load(dir, source, Object.keys(factory.blueprint?.stages ?? {}));
      result.edits.push(...loaded.edits);
      result.passes.push(...loaded.passes);
    } catch (error) {
      const message = "Hook " + source.path + ": " + String(error);
      if (source.strict) throw Error(message, { cause: error });
      console.warn(message);
    }
  }
  return result;
}

/** @param {Hooks} hooks @param {string} stage */
export function afterPass(hooks, stage) {
  return hooks.passes
    .filter((rule) => rule.stages.includes(stage))
    .flatMap((rule) => rule.checks.map((key) => String(checks.get(key))));
}

/** @param {string} file @param {EditRule[]} rules */
export function denied(file, rules) {
  return rules.some(
    (rule) =>
      rule.protect?.some((prefix) => file.startsWith(prefix)) ||
      (rule.allowOnly && !rule.allowOnly.some((prefix) => file.startsWith(prefix))),
  );
}
