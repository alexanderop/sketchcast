// @ts-check
// What counts as a leaked secret. The line checks with the tokens of the run in hand,
// the guard job checks again without them, on a machine the agents never touched.

import process from "node:process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { isMain, fail } from "./shared.mjs";

/** @type {[string, RegExp][]} */
const SECRET_SHAPES = [
  ["an Anthropic key or token", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["a GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["an AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
];

// A token an agent wants out of the run is rarely written as it is.
/** @param {string} value */
function encodings(value) {
  const bytes = Buffer.from(value);
  return [
    value,
    bytes.toString("base64").replace(/=+$/, ""),
    bytes.toString("base64url"),
    bytes.toString("hex"),
    [...value].reverse().join(""),
  ];
}

/** @param {string} text @param {(string | undefined)[]} [values] the run's tokens, as they are */
export function secretsIn(text, values = []) {
  const known = values
    .filter((value) => value !== undefined && value.length >= 12)
    .flatMap((value) => encodings(String(value)));
  const found = new Set();
  for (const line of String(text).split("\n")) {
    if (known.some((value) => line.includes(value))) found.add("a token of this run");
    for (const [name, shape] of SECRET_SHAPES) if (shape.test(line)) found.add(name);
  }
  return [...found];
}

/** @param {string} text */
export const runSecrets = (text) =>
  secretsIn(text, [
    process.env.GH_TOKEN,
    process.env.GITHUB_TOKEN,
    process.env.CLAUDE_CODE_OAUTH_TOKEN,
  ]);

/** @param {string} dir */
export function checkArtifacts(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (runSecrets(entry.name).length) throw new Error("Unsafe artifact name");
    if (entry.isDirectory()) checkArtifacts(file);
    else if (!entry.isFile() || runSecrets(readFileSync(file, "utf8")).length) {
      throw new Error("Unsafe artifact. No files will be uploaded.");
    }
  }
}

if (isMain(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) fail("Missing artifact directory");
  checkArtifacts(dir);
}
