// @ts-check
// What an agent station is told: its prompt, the schema of its result and the `claude` arguments.
import { WORK } from "./shared.mjs";
/** @import { Config, Stage, Worker } from "./shapes.mjs" */

/** @param {Stage} stage the schema `claude --json-schema` holds the agent's last message to */
function resultSchema(stage) {
  const text = { type: "string" };
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "outcome",
      "document",
      "problems",
      "notes",
      ...(stage.picks_playbook ? ["playbook"] : []),
      ...(stage.picks_size ? ["size", "size_reason"] : []),
    ],
    properties: {
      outcome: { type: "string", enum: stage.to.map((route) => route.when) },
      ...(stage.picks_playbook ? { playbook: { type: "string", enum: stage.picks_playbook } } : {}),
      ...(stage.picks_size
        ? { size: { type: "string", enum: stage.picks_size }, size_reason: text }
        : {}),
      document: text,
      title: text,
      problems: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "detail"],
          properties: { title: text, detail: text, where: text },
        },
      },
      notes: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "detail"],
          properties: { title: text, detail: text },
        },
      },
    },
  };
}

/** @param {Config} config @param {Stage} stage @returns {Worker} */
const workerOf = (config, stage) => /** @type {Worker} */ (config.workers[String(stage.worker)]);

/** @param {Config} config @param {Stage} stage @param {number} round */
export function promptFor(config, stage, round) {
  const worker = workerOf(config, stage);
  const outcomes = stage.to.map((route) => `\`${route.when}\``).join(", ");
  const parts = [worker.instructions];
  const principles = (worker.principles ?? []).map((name) => config.principles[name]);
  if (principles.length > 0) {
    parts.push(`## Principles you work by\n\n${principles.join("\n\n")}`);
  }
  parts.push(pstackSection(config, stage));
  parts.push(
    `## Rules for every station\n\n${config.rules.trim()}`,
    `## Always true\n\nEvery change must meet these standing criteria, whatever its spec says. One that the change breaks counts like a failed acceptance criterion.\n\n${config.always.trim()}`,
    `## Your stage: ${stage.title}\n\n${String(stage.prompt).trim()}`,
  );
  if (stage.picks_playbook) {
    const list = stage.picks_playbook
      .map((name) => `- \`${name}\`: ${String(config.playbooks[name]?.description).trim()}`)
      .join("\n");
    parts.push(
      `## Choose a blueprint route\n\nChoose the route that best fits this request. Return its exact name in the structured result.\n\n${list}`,
    );
  }
  if (stage.picks_size) {
    const list = stage.picks_size
      .map((name) => `- \`${name}\`: ${String(config.sizes?.[name]).trim()}`)
      .join("\n");
    parts.push(
      `## Pick the size\n\n\`size\` says how much of the line this request gets. A smaller size skips stations or makes them lighter. Go through the list from the top and pick the first size whose description is fully true:\n\n${list}\n\nWhen you are not sure, pick the later one: a station too many costs minutes, a station too few costs a wrong change. \`size_reason\` is one short sentence for the owner: what in the request and the code made it this size.`,
    );
  }
  if (config.ownerReview) {
    parts.push(
      `## The owner sent this pull request back\n\nAn earlier run of the line made this change and opened a pull request. The owner read it and wants it changed. The change from that run is in the working tree. \`${WORK}/owner-review.md\` has the owner's comments. Each comment counts like an acceptance criterion: the change is not done until every one is dealt with.`,
    );
  }
  if (round > 1) {
    parts.push(
      `## This is round ${round}\n\nA station sent the work back after the last round. \`${WORK}/rework.md\` lists the problems it found. The change from the earlier round is still in the working tree.`,
    );
  }
  parts.push(
    `## How to finish\n\nYour last message is the result. \`outcome\` is one of ${outcomes}. The line saves \`document\` as \`${stage.output}\` for the next stations and the pull request. \`problems\` is an empty list unless your stage says to fill it.`,
    `## Notes for the owner\n\n\`notes\` is what the owner must see and decide before the merge: a defect you saw that your stage may not send back, a risk you could not close, a place where you left the spec or the plan. One entry per thing, with what you saw in \`detail\`. The line shows every note at the top of the pull request and gives it to the later stations as \`${WORK}/notes.md\`. Do not hide such a thing in \`document\`, and do not leave it for a later station to look at: a note is the only way it reaches the owner.\n\nThe line keeps every note of every station and round. Read \`${WORK}/notes.md\` first and do not repeat a note that is there. To correct or settle one, send a note with the same title: yours replaces it, so say what is true now. A choice the owner can see in the diff, such as a field name, is not a note. A test that failed once and passed again is not a note. An empty list means you add nothing to the notes that exist.`,
  );
  return parts.join("\n\n");
}

/** @param {Config} config @param {Stage} stage */
function pstackSection(config, stage) {
  const dir = config.pstackDir;
  const skills = (stage.skills ?? []).map(
    (name) => `- \`${name}\`: \`${dir}/skills/${name}/SKILL.md\``,
  );
  const lines = [
    `## pstack\n\nThis line works the pstack way. The plugin is at \`${dir}\`. Before you follow a pstack skill, read \`${dir}/docs/harness/claude-code.md\` once.`,
  ];
  if (skills.length > 0) {
    lines.push(
      `Your stage follows these pstack skills. Read each one in full and follow it, with the changes your stage names:\n\n${skills.join("\n")}`,
    );
  }
  lines.push(
    `Use subagents where a skill asks for them. Spawn every subagent in the foreground (\`run_in_background: false\`). Several Agent calls in one message run at the same time. Give a \`pstack:poteto-agent\` the path \`${dir}/skills/poteto-mode/SKILL.md\`.`,
    "Nobody can answer you. Where a skill says to ask the user or to wait for approval, decide yourself and write the decision in `document`. Where a skill says to commit, to open a pull request or to babysit one, do not: the line does that.",
    `The rule file \`pstack-models.md\` is not loaded here. These are its role lines:\n\n${String(config.pstack?.models).trim()}`,
  );
  return lines.join("\n\n");
}

/** @param {Config} config @param {Stage} stage @param {number} round @param {string} [sessionId] */
export function agentArgs(config, stage, round, sessionId) {
  const worker = workerOf(config, stage);
  const args = [
    "-p",
    (sessionId
      ? "Continue your work on this issue. The stage instructions below replace your previous stage. Re-read the current work orders and inspect the latest changes before acting.\n\n"
      : "") + promptFor(config, stage, round),
    "--model",
    String(worker.model ?? config.defaults.model),
    "--effort",
    String(worker.effort ?? config.defaults.effort),
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(resultSchema(stage)),
    "--dangerously-skip-permissions",
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--plugin-dir",
    config.pstackDir,
    "--max-budget-usd",
    String(stage.max_usd ?? config.defaults.max_usd),
  ];
  if (sessionId) args.push("--resume", sessionId);
  if (worker.tools) args.push("--tools", worker.tools.join(","));
  if (worker.deny_tools) args.push("--disallowedTools", worker.deny_tools.join(","));
  return args;
}
