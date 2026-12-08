#!/usr/bin/env node
// Measures every screen the proof shows. Rows of one list repeat field names on purpose, so a
// name counts once per area.
//   page-check.mjs shot <name>   take .verify/shots/<name>.png and check the screen it shows
//   page-check.mjs gate          exit 1 unless every screenshot was checked and every check passed
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const ROOT = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).stdout.trim();
const VERIFY = path.join(ROOT, ".verify");
const SHOTS = path.join(VERIFY, "shots");
const LOG = path.join(VERIFY, "page-checks.jsonl");

const MEASURE = String.raw`(() => {
  const width = innerWidth;
  const seen = (el) => {
    const box = el.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && el.checkVisibility({ visibilityProperty: true });
  };
  const say = (el) => {
    const text = (el.getAttribute("aria-label") || el.innerText || el.value || el.name || "").trim();
    return el.tagName.toLowerCase() + (text ? ' "' + text.replace(/\s+/g, " ").slice(0, 40) + '"' : "");
  };
  const cutOff = (el) => {
    const box = el.getBoundingClientRect();
    let left = 0;
    let right = width;
    for (let up = el.parentElement; up; up = up.parentElement) {
      const flow = getComputedStyle(up).overflowX;
      if (flow === "visible") continue;
      const frame = up.getBoundingClientRect();
      if (flow !== "hidden" && flow !== "clip" && frame.width < width - 1) return 0;
      left = Math.max(left, frame.left);
      right = Math.min(right, frame.right);
    }
    return Math.round(Math.max(box.right - right, left - box.left));
  };
  const nameOf = (el) => {
    const by = (el.getAttribute("aria-labelledby") || "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.innerText ?? "")
      .join(" ");
    const label = [...(el.labels?.[0]?.childNodes ?? [])]
      .filter((node) => !node.matches?.("select, input, textarea, button"))
      .map((node) => node.textContent)
      .join(" ");
    return (el.getAttribute("aria-label") || by || label || "").replace(/\s+/g, " ").trim();
  };
  const controls = [
    ...document.querySelectorAll(
      "button, select, input, textarea, a[href], [role=button], [role=tab], [role=combobox], [role=switch]",
    ),
  ].filter(seen);
  const problems = [];
  for (const el of controls) {
    const by = cutOff(el);
    if (by > 1) problems.push("cut off by " + by + " px: " + say(el));
  }
  const widest = [document.documentElement, ...document.querySelectorAll("body, body *")]
    .filter((el) => el.clientWidth >= width - 1)
    .map((el) => el.scrollWidth);
  const sideways = Math.max(...widest) - width;
  if (sideways > 1) problems.push("the page is " + sideways + " px wider than the window");
  const names = new Map();
  for (const el of controls) {
    if (!el.matches("select, textarea, input:not([type=checkbox]):not([type=radio]), [role=combobox]")) continue;
    const name = nameOf(el);
    const area = el.closest("header, nav, aside, main, footer, dialog, [role=dialog], [role=tabpanel]");
    if (name) names.set(name, (names.get(name) ?? new Set()).add(area));
  }
  for (const [name, areas] of names) {
    if (areas.size > 1) {
      problems.push(areas.size + ' form fields in different areas share the name "' + name + '"');
    }
  }
  return JSON.stringify({ window: width + "x" + innerHeight, controls: controls.length, problems });
})()`;

function browser(args) {
  const session = process.env.SESSION || process.env.VERIFY_SESSION || "sketchcast-verify";
  return spawnSync("agent-browser", ["--session", session, ...args], { encoding: "utf8" });
}

function parse(text) {
  let value = text.trim();
  for (let turn = 0; turn < 2 && typeof value === "string"; turn += 1) value = JSON.parse(value);
  return value;
}

function shot(name) {
  if (!/^[\w.-]+$/.test(name ?? "")) {
    console.error("usage: page-check.mjs shot <name>   letters, digits, dot, dash and underscore");
    return 2;
  }
  mkdirSync(SHOTS, { recursive: true });
  const file = `${name.replace(/\.png$/, "")}.png`;
  const took = browser(["screenshot", path.join(SHOTS, file)]);
  if (took.status !== 0) {
    console.error(`FAIL  no screenshot: ${took.stderr || took.stdout}`);
    return 1;
  }
  const measured = browser(["eval", MEASURE]);
  let result;
  try {
    result = parse(measured.stdout);
  } catch {
    console.error(`FAIL  the page could not be measured: ${measured.stderr || measured.stdout}`);
    return 1;
  }
  const thrown = browser(["errors"])
    .stdout.split("\n")
    .filter((line) => line.trim() !== "");
  browser(["errors", "--clear"]);
  const problems = [...result.problems, ...thrown.map((line) => `page error: ${line.trim()}`)];
  appendFileSync(LOG, `${JSON.stringify({ shot: file, window: result.window, problems })}\n`);
  if (problems.length === 0) {
    console.log(`OK    ${file}: ${result.controls} controls at ${result.window}, nothing wrong`);
    return 0;
  }
  console.log(`FAIL  ${file} at ${result.window}`);
  for (const problem of problems) console.log(`      ${problem}`);
  console.log(
    "      This is a defect of the change unless the same screen fails without it. Report it as FAIL.",
  );
  return 1;
}

function gate() {
  const shots = existsSync(SHOTS) ? readdirSync(SHOTS).filter((file) => file.endsWith(".png")) : [];
  const last = new Map();
  if (existsSync(LOG)) {
    for (const line of readFileSync(LOG, "utf8").split("\n").filter(Boolean)) {
      const entry = JSON.parse(line);
      last.set(entry.shot, entry);
    }
  }
  let failed = 0;
  for (const file of shots) {
    const entry = last.get(file);
    if (!entry) {
      console.log(
        `FAIL  ${file} was not taken with page-check.mjs shot, so its screen was not checked`,
      );
      failed += 1;
    } else if (entry.problems.length > 0) {
      console.log(`FAIL  ${file} at ${entry.window}`);
      for (const problem of entry.problems) console.log(`      ${problem}`);
      failed += 1;
    } else {
      console.log(`OK    ${file}`);
    }
  }
  console.log(failed === 0 ? "PAGES OK" : "PAGES FAILED: the change shows a broken screen");
  return failed === 0 ? 0 : 1;
}

const [mode, name] = process.argv.slice(2);
if (mode === "shot") process.exit(shot(name));
if (mode === "gate") process.exit(gate());
console.error("usage: page-check.mjs shot <name> | gate");
process.exit(2);
