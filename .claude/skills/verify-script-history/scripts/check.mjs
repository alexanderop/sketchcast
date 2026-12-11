// Model-checks model/ScriptHistory.tla with TLC and tells each counterexample in the code's words.
// `pnpm verify:history [--only <Property>] [--scenario <name>] [--deep] [--same-ms] [--model <file.tla>] [--keep]`
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";

const HERE = join(import.meta.dirname, "..", "model");
const TLA_VERSION = "1.7.4";
const TLA_SHA256 = "936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88";
const JAR = join(homedir(), ".cache", "sketchcast", "tla", `tla2tools-${TLA_VERSION}.jar`);

// Each property, and whether the code at the sync commit in SKILL.md breaks it ("known") or
// keeps it ("holds"). A property that changes from what is written here fails the check.
const PROPERTIES = {
  NoMissingSnapshot: "holds",
  UndoTakesTheLatestSnapshot: "holds",
  ChangesAnnouncedAsTheirAuthors: "holds",
  NoChangeGoesUnannounced: "holds",
  NoSnapshotOverwritten: "holds",
  RevertLeavesReadableScript: "holds",
  RevertRestoresTheTurnsStart: "holds",
};

// Who runs at once, and how often. Every order of their steps is checked; cheapest first.
const SCENARIOS = [
  { name: "save + undo", MaxSaves: 2, MaxRestores: 2, AgentTurns: 0, MaxAgentWrites: 0 },
  { name: "undo + chat", MaxSaves: 0, MaxRestores: 2, AgentTurns: 1, MaxAgentWrites: 2 },
  { name: "save + chat", MaxSaves: 2, MaxRestores: 0, AgentTurns: 1, MaxAgentWrites: 1 },
];
// --deep: all three at once. Minutes, not seconds.
const DEEP = {
  name: "save + undo + chat",
  MaxSaves: 1,
  MaxRestores: 1,
  AgentTurns: 1,
  MaxAgentWrites: 1,
};

// What each label of the model does, in the code's words.
const STEPS = {
  PushList: "push lists the snapshot folder and picks a stamp",
  PushCopy: "push copies script.json into the snapshot folder",
  RestoreList: "takes the lock and picks the snapshot to restore (the newest, or the turn's own)",
  RestoreRebase: "restore reads script.json as the new baseline, then pushes it",
  RestoreTake: "pop renames the snapshot out of its folder",
  RestoreLand: "pop renames the snapshot over script.json",
  RestoreRead: "restore reads script.json",
  RestoreAnnounce: "restore announces what changed",
  SaveLoop: "Editor.saveScript starts history.change: takes the lock, remember clears .redo",
  SaveRebase: "remember reads script.json as the new baseline",
  SaveWrite: "library.save writes script.json (or refuses it)",
  SaveRead: "settle reads its snapshot and script.json",
  SaveAnnounce: "settle announces what changed",
  SaveDrop: "settle drops the snapshot if nothing changed, and change gives the lock back",
  RestoreLoop: "an undo or redo starts",
  TurnForget: "a chat turn starts: remember takes the lock and clears .redo",
  TurnRebase: "the chat turn reads script.json as the new baseline and starts following it",
  TurnWork: "the agent's edit_script takes the lock and writes script.json",
  TurnAnnounce: "edit_script clears .redo, announces what changed as Claude's, gives the lock back",
  EndRead: "the turn ends: settle takes the lock and reads script.json and its snapshot",
  EndAnnounce: "settle announces what changed, as Claude's",
  EndDrop: "settle drops the snapshot if nothing changed and gives the lock back",
  EndCheck: "states.read finds the script unreadable and calls history.revert",
  TurnDone: "the chat turn reads the script it ends with and stops following",
  WatchWake: "the watcher sees a write to script.json, takes the lock and reads it",
  WatchNotice: "notice announces what changed, as Claude's",
  Ticking: "the clock moves on one millisecond",
};
const WHO = {
  saver: "Editor save",
  undo: "Undo/redo",
  agent: "Chat turn",
  watcher: "Watcher",
  clock: "Clock",
};

const { values } = parseArgs({
  options: {
    model: { type: "string", default: join(HERE, "ScriptHistory.tla") },
    only: { type: "string" },
    scenario: { type: "string" },
    deep: { type: "boolean", default: false },
    // Two requests may read the same millisecond. Rare; its results are not tracked in PROPERTIES.
    "same-ms": { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
  },
});
const sameMs = values["same-ms"];

const findJava = () => {
  const java = [
    process.env.JAVA_HOME && join(process.env.JAVA_HOME, "bin", "java"),
    "/opt/homebrew/opt/openjdk/bin/java",
    "/usr/local/opt/openjdk/bin/java",
    "java",
  ]
    .filter(Boolean)
    .find((bin) => spawnSync(bin, ["-version"]).status === 0);
  if (!java) throw new Error("No Java runtime. Install one: brew install openjdk");
  return java;
};

const ensureJar = () => {
  if (!existsSync(JAR)) {
    mkdirSync(dirname(JAR), { recursive: true });
    const url = `https://github.com/tlaplus/tlaplus/releases/download/v${TLA_VERSION}/tla2tools.jar`;
    execFileSync("curl", ["-sSLf", "-o", JAR, url], { stdio: "inherit" });
  }
  const sum = createHash("sha256").update(readFileSync(JAR)).digest("hex");
  if (sum !== TLA_SHA256) throw new Error(`${JAR} has sha256 ${sum}, expected ${TLA_SHA256}`);
};

// TLC prints each state of a trace as `State n: <Label line … of module …>` and the variables.
const tell = (output) => {
  let previous = {};
  return output
    .split(/\nState \d+: /)
    .slice(1)
    .map((state) => {
      const label = /^<Initial/.test(state) ? "Init" : (/^<(\w+)/.exec(state)?.[1] ?? "?");
      const pcs = /\/\\ pc = \[(.*?)\]/s.exec(state)?.[1] ?? "";
      const pc = Object.fromEntries(
        [...pcs.matchAll(/(\w+) \|-> "(\w+)"/g)].map((m) => [m[1], m[2]]),
      );
      const mover =
        Object.keys(pc).find((who) => previous[who] !== undefined && previous[who] !== pc[who]) ??
        Object.keys(pc).find((who) => pc[who] === label);
      previous = pc;
      if (label === "Init") return "start: empty .history and .redo";
      // A loop that ends or a process that is switched off by the scenario does nothing.
      if (
        pc[mover] === "Done" &&
        ["SaveLoop", "RestoreLoop", "TurnWork", "Ticking"].includes(label)
      )
        return;
      return `${WHO[mover] ?? "?"}: ${STEPS[label] ?? label}`;
    })
    .filter(Boolean);
};

const java = findJava();
ensureJar();
const work = mkdtempSync(join(tmpdir(), "script-history-"));
const spec = join(work, "ScriptHistory.tla");
copyFileSync(values.model, spec);
execFileSync(java, ["-cp", JAR, "pcal.trans", "-nocfg", spec], { cwd: work, stdio: "pipe" });
const base = readFileSync(join(HERE, "ScriptHistory.cfg"), "utf8");

const check = (property, scenario) => {
  const id = `${property}-${scenario.name.replaceAll(/\W+/g, "-")}`;
  const cfg = join(work, `${id}.cfg`);
  const bounds = ["MaxSaves", "MaxRestores", "AgentTurns", "MaxAgentWrites"]
    .map((key) => `  ${key} = ${scenario[key]}`)
    .join("\n");
  writeFileSync(
    cfg,
    `${base}CONSTANTS\n${bounds}\n  FreshMillis = ${sameMs ? "FALSE" : "TRUE"}\nINVARIANT ${property}\n`,
  );
  const run = spawnSync(
    java,
    [
      "-XX:+UseParallelGC",
      "-cp",
      JAR,
      "tlc2.TLC",
      "-deadlock",
      "-workers",
      "auto",
      "-config",
      cfg,
      "-metadir",
      join(work, `${id}.states`),
      spec,
    ],
    { cwd: work, encoding: "utf8", maxBuffer: 1 << 28 },
  );
  writeFileSync(join(work, `${id}.out`), run.stdout + run.stderr);
  const violated = run.stdout.includes(`Invariant ${property} is violated`);
  const done = run.stdout.includes("Model checking completed. No error has been found.");
  if (!violated && !done)
    throw new Error(`TLC did not finish ${id}: see ${join(work, `${id}.out`)}`);
  const states = /(\d+) distinct states found/.exec(run.stdout)?.[1] ?? "?";
  return { violated, states, trace: violated ? tell(run.stdout) : [] };
};

let surprises = 0;
const scenarios = (values.deep ? [...SCENARIOS, DEEP] : SCENARIOS).filter(
  (scenario) => !values.scenario || scenario.name === values.scenario,
);
const partial = scenarios.length < SCENARIOS.length;
for (const [property, expected] of Object.entries(PROPERTIES)) {
  if (values.only && values.only !== property) continue;
  const started = Date.now();
  let found;
  let states = 0;
  for (const scenario of scenarios) {
    const result = check(property, scenario);
    states += Number(result.states) || 0;
    if (result.violated) {
      found = { scenario, ...result };
      break;
    }
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const verdict = found ? "FAIL" : "PASS";
  // A run on fewer scenarios or the same-millisecond clock cannot tell whether a finding is gone.
  const surprise = !sameMs && (found ? expected === "holds" : expected === "known" && !partial);
  if (surprise) surprises++;
  const note = sameMs
    ? "same ms"
    : surprise
      ? found
        ? "NEW"
        : "now holds: update PROPERTIES"
      : found
        ? "known finding"
        : "";
  const where = found ? `in "${found.scenario.name}"` : `in all ${scenarios.length} scenarios`;
  console.log(
    `${verdict} ${property} ${where}${note ? ` (${note})` : ""}  [${states} states, ${seconds}s]`,
  );
  found?.trace.forEach((step, i) => console.log(`    ${i + 1}. ${step}`));
}
if (values.keep) console.log(`\nTLC configs, output and traces: ${work}`);
console.log(
  surprises === 0 ? "\ncheck: as expected" : `\ncheck: ${surprises} unexpected result(s)`,
);
process.exit(surprises === 0 ? 0 : 1);
