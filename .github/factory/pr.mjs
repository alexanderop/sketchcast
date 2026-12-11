// @ts-check
// The pull request text. publish.sh runs this in the ship job, which installs nothing.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fail, isMain } from "./shared.mjs";

const ORDERS = [
  ["Spec: what done means", "spec.md"],
  ["Reproduction: the bug in the real app", "repro.md"],
  ["Plan", "plan.md"],
  ["Your review: what you sent back", "owner-review.md"],
  ["Review: what the adversaries could and could not break", "review.md"],
  ["Rework: what was sent back to the builder", "rework-history.md"],
  ["Verify report", "report.md"],
];

/**
 * @param {{ out: string, issue?: string, mediaUrl?: string, runUrl?: string }} run
 * `out` holds the work orders, `mediaUrl` the proof video
 */
export function prBody({ out, issue, mediaUrl, runUrl }) {
  /** @param {string} file @param {number} max */
  const read = (file, max) => {
    const full = path.join(out, file);
    return existsSync(full) ? readFileSync(full, "utf8").slice(0, max).trim() : "";
  };
  const lines = [];
  if (/^\d+$/.test(String(issue))) lines.push(`Closes #${issue}`, "");
  const notes = read("notes.md", 6000);
  if (notes) {
    lines.push(
      "## Needs your decision",
      "",
      "The stations saw these and could not settle them. Read them before you merge.",
      "",
      notes,
      "",
    );
  }
  lines.push(read("build.md", 4000) || "## Why\n\nThe builder wrote no description.", "");

  lines.push("## Verification", "");
  if (mediaUrl) {
    lines.push(
      `![The change driven in the real editor](${mediaUrl}/proof.gif?raw=true)`,
      "",
      `[Full recording](${mediaUrl}/proof.webm?raw=true)${runUrl ? ` · [Run log](${runUrl})` : ""}`,
      "",
    );
  }
  lines.push(
    "- The verify station drove the change in the real editor and recorded it. Its report is below.",
    "- `pnpm check` passed on the line.",
    "- The review station tried to break the change. Every finding that a run proved was fixed.",
    "",
    "## How it was made",
    "",
  );
  const route = read("route.md", 2000);
  if (route) lines.push(route, "");
  for (const [title, file] of ORDERS) {
    const text = read(file, 12000);
    if (text) lines.push(`<details><summary>${title}</summary>`, "", text, "", "</details>", "");
  }
  lines.push(
    "Built, reviewed and verified by the factory line in `.github/factory/factory.yaml`. A person has not read this code yet.",
  );
  return `${lines.join("\n")}\n`;
}

if (isMain(import.meta.url)) {
  const out = process.argv[2];
  if (!out) fail("usage: node pr.mjs <dir with the work orders>   env: ISSUE MEDIA_URL RUN_URL");
  process.stdout.write(
    prBody({
      out,
      issue: process.env.ISSUE,
      mediaUrl: process.env.MEDIA_URL,
      runUrl: process.env.RUN_URL,
    }),
  );
}
