// @ts-check
// Helpers every factory script uses. No npm package may come in here: status.mjs and pr.mjs
// import this file in workflow jobs that never install the factory's node_modules.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
// `pnpm factory --config <dir>` points every script at another factory tree.
export const CONFIG = process.env.FACTORY_CONFIG ? path.resolve(process.env.FACTORY_CONFIG) : HERE;
// The line's working folder in the checkout it changes.
export const WORK = ".factory";
const MAX_BUFFER = 256 * 1024 * 1024;

/** @param {string} url the `import.meta.url` of the module that asks */
export const isMain = (url) => url === pathToFileURL(process.argv[1] ?? "").href;

/** @param {string} message @returns {never} */
export function fail(message) {
  console.error(message);
  process.exit(2);
}

/** @param {unknown} text @param {number} lines */
export const tail = (text, lines) => String(text).trim().split("\n").slice(-lines).join("\n");

/** @param {string} text @returns {unknown} undefined when the text is no JSON */
export function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** @param {string} dir @returns {string[]} the names of its folders, sorted */
export function folders(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/**
 * @typedef {{ ok: boolean, status: number | null, out: string, err: string,
 *   error: NodeJS.ErrnoException | undefined }} Ran
 */

/**
 * Runs a command to its end. A failure is in `ok`, `status` and `error`, never thrown.
 * @param {string} command @param {readonly string[]} args
 * @param {import("node:child_process").SpawnSyncOptions} [options] @returns {Ran}
 */
export function run(command, args, options = {}) {
  const done = spawnSync(command, args, { encoding: "utf8", maxBuffer: MAX_BUFFER, ...options });
  return {
    ok: done.status === 0,
    status: done.status,
    out: String(done.stdout ?? ""),
    err: String(done.stderr ?? ""),
    error: done.error,
  };
}

/**
 * Its trimmed output. A failure throws with the command and its stderr.
 * @param {string} command @param {string[]} args @param {string[]} [shown] the args the error names
 */
export function runOrThrow(command, args, shown = args) {
  const done = run(command, args);
  if (!done.ok) throw new Error(`${command} ${shown.join(" ")}: ${done.err}`);
  return done.out.trim();
}

/** Git in the current folder. A failure throws. @param {string[]} args */
export const gitOrThrow = (args) => runOrThrow("git", args);

/** Git in `dir`. A failure is in the result. @param {string} dir @param {string[]} args */
export const gitAt = (dir, args) => run("git", ["-C", dir, ...args]);
