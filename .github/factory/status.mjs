// @ts-check
// The status comment on the issue and the factory labels. Runs in jobs that install nothing, so
// it and every file it imports use no npm package.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import process from "node:process";
import { runSecrets } from "./secrets.mjs";
import { PROBLEMS, RUN_STATE, shapeErrors } from "./shapes.mjs";
import { fail, isMain, parseJson, run, runOrThrow } from "./shared.mjs";
/** @import { Problem, RunState, SizeState, Station } from "./shapes.mjs" */

/** @type {Record<Station["status"], string>} */
const MARK = { todo: "⬜", doing: "🔄", done: "✅", failed: "❌" };
const LABELS = [
  "factory:go",
  "factory:rework",
  "factory:running",
  "factory:review",
  "factory:blocked",
];
const SHOWN_PROBLEMS = 5;

/** @param {unknown} text @param {number} max */
const clip = (text, max) => {
  const flat = String(text ?? "")
    .replaceAll(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
};

/** @param {number} ms */
const minutes = (ms) => {
  const m = ms / 60000;
  return m < 1 ? "under 1 min" : `${Math.round(m)} min`;
};

/** @param {Problem[]} problems */
function problemLines(problems) {
  const lines = problems.slice(0, SHOWN_PROBLEMS).map((p, i) => {
    const where = p.where ? ` (\`${clip(p.where, 80)}\`)` : "";
    const detail = p.detail ? `: ${clip(p.detail, 400)}` : "";
    return `${i + 1}. **${clip(p.title, 120)}**${where}${detail}`;
  });
  if (problems.length > SHOWN_PROBLEMS) {
    lines.push(`…and ${problems.length - SHOWN_PROBLEMS} more in the run log.`);
  }
  return lines;
}

/** @param {unknown} text */
const cell = (text) => String(text ?? "").replaceAll("|", "\\|");

/** @param {Station} station @param {Map<string, string>} lighter */
function stationRow(station, lighter) {
  const mark = MARK[station.status];
  if (station.status === "doing") {
    const round = Number(station.round) > 1 ? `round ${station.round} of ${station.rounds} · ` : "";
    return `| ${mark} | **${cell(station.title)}** | ${cell(round + station.doing)} | |`;
  }
  if (station.status === "failed")
    return `| ${mark} | **${cell(station.title)}** | stopped here | |`;
  const light = lighter.get(station.title);
  const detail = light ? `_${cell(light)}_` : "";
  const note = station.status === "done" && station.note ? cell(station.note) : "";
  return `| ${mark} | ${cell(station.title)} | ${detail} | ${note} |`;
}

/** @param {RunState} state */
function headline(state) {
  const tags = [state.playbook?.name, state.size?.name].filter(Boolean).map((t) => `\`${t}\``);
  const doing = state.stations.find((station) => station.status === "doing");
  let now = "";
  if (state.blocked) now = "❌ Stopped";
  else if (state.prUrl) now = "✅ Ready for review";
  else if (doing) now = `${MARK.doing} ${doing.title}`;
  return ["### 🏭 Factory run", ...tags, now].filter(Boolean).join(" · ");
}

/** @param {string} kind @param {string[]} lines */
const callout = (kind, lines) => [
  `> [!${kind}]`,
  ...lines.map((line) => (line ? `> ${line}` : ">")),
];

/** @param {SizeState} size */
export function sizeLines(size) {
  const lines = [`Size: **${size.name}**${size.why ? ` · ${clip(size.why, 240)}` : ""}`];
  if (size.grew) {
    lines.push(
      `↗︎ **${size.grew.by}** found the change bigger than ${size.grew.from}: ${clip(size.grew.why, 240)}`,
    );
  }
  if (size.skipped.length > 0) lines.push(`Not run at this size: ${size.skipped.join(", ")}`);
  if (size.changed.length > 0) {
    const changed = size.changed.map((stage) => `${stage.title} (${stage.note})`);
    lines.push(`Lighter at this size: ${changed.join(" · ")}`);
  }
  return lines;
}

/** The status comment's Markdown. @param {RunState} state */
export function render(state) {
  const out = ["<!-- factory-status -->", headline(state), ""];
  const about = [];
  if (state.playbook) {
    about.push(
      `Blueprint route: **${state.playbook.name}** · ${clip(state.playbook.description, 160)}`,
      "",
    );
  }
  if (state.size) {
    for (const line of sizeLines(state.size)) about.push(line, "");
    if (state.size.name !== state.size.full) {
      about.push(
        `For the full line, add the \`factory:${state.size.full}\` label before you start the line again.`,
        "",
      );
    }
  }
  if (about.length > 0) {
    const summary = state.size ? "Why this blueprint route and size" : "Why this blueprint route";
    out.push(`<details><summary>${summary}</summary>`, "", ...about, "</details>", "");
  }
  if (state.stations.length > 0) {
    const lighter = new Map((state.size?.changed ?? []).map((stage) => [stage.title, stage.note]));
    out.push(
      "| | Station | | Time · cost |",
      "|---|---|---|--:|",
      ...state.stations.map((station) => stationRow(station, lighter)),
      "",
    );
  }

  for (const rework of state.reworks) {
    out.push(
      `↩︎ Round ${rework.round}: **${rework.from}** sent ${rework.problems.length} problem(s) back to **${rework.to}**`,
      "",
      "<details><summary>What was sent back</summary>",
      "",
      ...problemLines(rework.problems),
      "",
      "</details>",
      "",
    );
  }

  if (state.blocked) {
    out.push(
      ...callout("CAUTION", [
        `**Stopped. ${state.blocked.reason}**`,
        "",
        ...problemLines(state.blocked.problems),
        "",
        `What the line made so far is in the \`factory-out\` artifact of [the run](${state.runUrl}): the change as a patch and the work orders.`,
        "",
        state.trigger === "factory:rework"
          ? "To try again: change your review comments if needed, then remove and add the `factory:rework` label."
          : "To try again: answer in a comment on this issue, or change the issue text. Then remove and add the `factory:go` label. The line reads your comments, not those of other people.",
      ]),
      "",
    );
  }
  if (state.prUrl) out.push(...callout("TIP", [`**Ready for review:** ${state.prUrl}`]), "");

  const notes = state.notes ?? [];
  if (notes.length > 0) {
    out.push(
      ...callout("IMPORTANT", [
        `**${notes.length} note(s) need your decision:**`,
        ...notes.map((note) => `- ${note.title} (${note.from})`),
      ]),
      "",
    );
  }

  const footer = [];
  if (state.totals.agents > 0) {
    footer.push(
      `${state.totals.agents} agent run(s) · ${minutes(state.totals.ms)} of agent time · about $${state.totals.usd.toFixed(2)} at API prices, paid by the subscription`,
    );
    const models = Object.entries(state.totals.models ?? {}).filter(([, usd]) => usd >= 0.005);
    if (models.length > 1) {
      footer.push(
        `By model: ${models.map(([model, usd]) => `${model} $${usd.toFixed(2)}`).join(" · ")}`,
      );
    }
  }
  footer.push(`[Open the run log](${state.runUrl})`);
  out.push(`<sub>${footer.join(" · ")}</sub>`, "");
  return out.join("\n");
}

// The error names only the first arguments: a later one is the comment's whole body.
/** @param {string[]} args */
const gh = (args) => runOrThrow("gh", args, args.slice(0, 3));

/** @param {RunState} state @param {string} label */
function relabel(state, label) {
  if (state.label === label) return;
  for (const other of LABELS) {
    if (other !== label) {
      run("gh", ["issue", "edit", String(state.issue), "--remove-label", other]);
    }
  }
  gh(["issue", "edit", String(state.issue), "--add-label", label]);
  state.label = label;
}

/** @param {RunState} state */
const wantedLabel = (state) => {
  if (state.blocked) return "factory:blocked";
  return state.prUrl ? "factory:review" : "factory:running";
};

/** Writes the comment and sets the label. Sets `commentId` and `label` on the state. @param {RunState} state */
export function publish(state) {
  const body = render(state);
  if (runSecrets(body).length) throw new Error("Unsafe status withheld");
  if (process.env.FACTORY_DRY) {
    mkdirSync(".factory", { recursive: true });
    writeFileSync(".factory/status.md", `Label: ${wantedLabel(state)}\n\n${body}`);
    return;
  }
  if (state.commentId) {
    gh([
      "api",
      "-X",
      "PATCH",
      `repos/${state.repo}/issues/comments/${state.commentId}`,
      "-f",
      `body=${body}`,
    ]);
  } else {
    state.commentId = gh([
      "api",
      "-X",
      "POST",
      `repos/${state.repo}/issues/${state.issue}/comments`,
      "-f",
      `body=${body}`,
      "--jq",
      ".id",
    ]);
  }
  relabel(state, wantedLabel(state));
}

/** @returns {RunState} */
function firstState() {
  return {
    repo: process.env.GH_REPO,
    issue: process.env.ISSUE,
    runUrl: process.env.RUN_URL,
    trigger: process.env.TRIGGER || undefined,
    stations: [
      {
        key: "setup",
        title: "Setup",
        doing: "installing the project and the browser",
        status: "doing",
      },
    ],
    reworks: [],
    totals: { agents: 0, usd: 0, ms: 0 },
  };
}

/** @type {Record<string, (state: RunState) => RunState>} */
const STEPS = {
  setup(state) {
    return state;
  },
  crashed(state) {
    const broken = /** @type {Station} */ (
      state.stations.find((s) => s.status !== "done") ?? state.stations.at(-1)
    );
    broken.status = "failed";
    state.blocked ??= {
      reason: "The run broke before the line finished.",
      problems: [
        { title: `${broken.title} did not finish`, detail: "The run log has the reason." },
      ],
    };
    return state;
  },
  refused(state) {
    lastStation(state).status = "failed";
    state.blocked = {
      reason: "The guard stopped the change before it was published.",
      problems: guardProblems(process.env.PROBLEMS),
    };
    return state;
  },
  shipping(state) {
    lastStation(state).status = "doing";
    return state;
  },
  shipped(state) {
    lastStation(state).status = "done";
    state.prUrl = process.env.PR_URL;
    return state;
  },
};

/** The pull request station: state.json always has at least one. @param {RunState} state */
const lastStation = (state) => /** @type {Station} */ (state.stations.at(-1));

/**
 * The problems the guard job passed on in PROBLEMS. A list that arrives broken still stops the
 * change, with a problem that says where the real ones are.
 * @param {string | undefined} raw @returns {Problem[]}
 */
export function guardProblems(raw) {
  const problems = parseJson(raw || "[]");
  if (shapeErrors(PROBLEMS, problems, "PROBLEMS").length === 0) {
    return /** @type {Problem[]} */ (problems);
  }
  return [
    {
      title: "The guard's problems did not arrive in a shape this step can read",
      detail: "The log of the guard job lists them.",
    },
  ];
}

/** The state an earlier job wrote. Throws, naming the file, when it is no state of the line. @param {string} file */
export function readState(file) {
  const state = parseJson(readFileSync(file, "utf8"));
  const wrong = shapeErrors(RUN_STATE, state, file);
  if (wrong.length > 0) {
    throw new Error(`${file} is no state of the line:\n${wrong.slice(0, 8).join("\n")}`);
  }
  return /** @type {RunState} */ (state);
}

/** @param {string} name @param {string} file */
function step(name, file) {
  const next = /** @type {(state: RunState) => RunState} */ (STEPS[name]);
  const state = next(existsSync(file) ? readState(file) : firstState());
  state.commentId ??= process.env.COMMENT_ID || undefined;
  publish(state);
  writeFileSync(file, JSON.stringify(state, null, 2));
  if (name === "setup" && process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `comment_id=${state.commentId}\n`);
  }
}

if (isMain(import.meta.url)) {
  const [name = "", file] = process.argv.slice(2);
  if (!Object.hasOwn(STEPS, name) || !file) {
    fail(`usage: node status.mjs <${Object.keys(STEPS).join("|")}> <state.json>`);
  }
  step(name, file);
}
