// @ts-check
// The factory line on the command line. The workflow and local.mjs run each command in turn:
// pstack, check, request, run, collect, ready.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import process from "node:process";
import { configErrors, fetchPstack, lineOf, loadConfig, sizesOf } from "./config.mjs";
import { prBody } from "./pr.mjs";
import { issueComments, ownerAnswers, requestText } from "./request.mjs";
import { runFactory } from "./run.mjs";
import { CONFIG, fail, HERE, isMain, run, WORK } from "./shared.mjs";
import { specErrors } from "./spec.mjs";
import { SECRET_FOUND, writeChange } from "./station.mjs";
import { OWN, readYaml } from "./tree.mjs";
/** @import { Config } from "./shapes.mjs" */

/** @param {string} out @param {string[]} files */
function copyInto(out, files) {
  for (const file of files) {
    if (existsSync(file)) copyFileSync(file, path.join(out, path.basename(file)));
  }
}

/** @param {string} out */
function collect(out) {
  mkdirSync(path.join(out, "shots"), { recursive: true });
  if (existsSync(SECRET_FOUND)) fail("A secret was found. Collection stopped.");
  copyInto(out, [`${WORK}/state.json`, `${WORK}/status.md`]);
  const orders = existsSync(WORK)
    ? readdirSync(WORK).filter((file) => file.endsWith(".md") || file.endsWith(".txt"))
    : [];
  copyInto(out, [
    ...orders.map((file) => `${WORK}/${file}`),
    ".verify/proof.webm",
    ".verify/report.md",
  ]);
  writeFileSync(path.join(out, "change.patch"), writeChange());
  if (existsSync(".verify/shots")) {
    copyInto(
      path.join(out, "shots"),
      readdirSync(".verify/shots")
        .filter((file) => file.endsWith(".png"))
        .map((file) => `.verify/shots/${file}`),
    );
  }
  writeFileSync(path.join(out, "pr-body.md"), prBody({ out, issue: process.env.ISSUE }));
}

/** @param {string} out */
function ready(out) {
  /** @param {string} file */
  const has = (file) =>
    existsSync(path.join(out, file)) && readFileSync(path.join(out, file)).length > 0;
  if (!has("change.patch")) throw new Error("The line shipped, but no file changed.");
  if (!has("pr-body.md") || !has("pr-title.txt"))
    throw new Error("Missing pull request description or title.");
  if (!has("proof.webm") || !has("report.md")) {
    throw new Error("The line shipped without a proof video or a report.");
  }
  const gif = run("ffmpeg", [
    "-loglevel",
    "error",
    "-y",
    "-t",
    "90",
    "-i",
    path.join(out, "proof.webm"),
    "-vf",
    "fps=8,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse",
    path.join(out, "proof.gif"),
  ]);
  if (!gif.ok) throw new Error(`ffmpeg could not make the preview: ${gif.err}`);
}

/** Every blueprint route at every size, as the stations it runs. @param {Config} config */
function printRoutes(config) {
  console.log(
    "The factory config is fine. Every request goes through intake. Intake chooses a blueprint route and a size.",
  );
  /** @param {string} text @param {number} width */
  const wide = (text, width) => text.padEnd(width);
  const names = Object.keys(config.playbooks);
  const nameWidth = Math.max(...names.map((name) => name.length));
  const sizeWidth = Math.max(...sizesOf(config).map((size) => size.length));
  for (const name of names) {
    for (const size of sizesOf(config)) {
      const stages = lineOf(config, name, size).stages;
      const lighter = config.playbooks[name]?.stages ?? {};
      const stations = Object.keys(stages).map((key) => {
        const variant = lighter[key]?.sizes?.[size];
        return typeof variant === "object" && variant.note ? `${key} (${variant.note})` : key;
      });
      console.log(
        `- ${wide(name, nameWidth)}  ${wide(size, sizeWidth)}  ${stations.join(" → ")} → ship`,
      );
    }
  }
}

if (isMain(import.meta.url)) {
  if (process.argv[2] === "pstack") {
    const own = readYaml(path.join(CONFIG, "factory.yaml"))[OWN] ?? {};
    console.log(`pstack is at ${fetchPstack(own)}`);
    process.exit(0);
  }
  const config = loadConfig();
  const errors = [
    ...configErrors(config),
    ...(process.argv[2] === "check"
      ? specErrors(CONFIG, path.join(HERE, "open-factory-spec"))
      : []),
  ];
  if (errors.length > 0) {
    fail(`The factory config has ${errors.length} problem(s):\n- ${errors.join("\n- ")}`);
  }
  const command = process.argv[2];
  if (command === "collect" || command === "ready") {
    const out = path.resolve(process.argv[3] ?? "");
    if (!process.argv[3]) throw new Error(`usage: node line.mjs ${command} <dir>`);
    if (command === "collect") collect(out);
    else ready(out);
  } else if (command === "request") {
    mkdirSync(WORK, { recursive: true });
    const { GH_REPO: repo = "", GH_TOKEN: token, ISSUE: issue = "" } = process.env;
    const answers =
      token && /^\d+$/.test(issue)
        ? ownerAnswers(issueComments(repo, issue), repo.split("/")[0])
        : [];
    writeFileSync(
      `${WORK}/issue.md`,
      requestText(process.env.ISSUE_TITLE, process.env.ISSUE_BODY, answers),
    );
  } else if (command === "check") {
    printRoutes(config);
  } else if (command === "run") {
    process.exit(runFactory(config) === "ship" ? 0 : 1);
  } else {
    fail("usage: node line.mjs <pstack|check|request|run|collect|ready>");
  }
}
