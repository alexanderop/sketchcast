// @ts-check
// The request the agents read: the issue and the owner's answers in its comments, without any
// text the owner could not see on GitHub.
import { ISSUE_COMMENTS, shapeErrors } from "./shapes.mjs";
import { parseJson, run } from "./shared.mjs";

const HIDDEN_COMMENT = /<!--[\s\S]*?(?:-->|$)/g;
const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿\u{E0000}-\u{E007F}]/gu;

/** @typedef {{ user?: { login?: string } | null, body?: string | null }} IssueComment */

/** @param {unknown} raw */
function visibleText(raw) {
  let text = String(raw ?? "").replace(INVISIBLE, "");
  let before;
  do {
    before = text;
    text = text.replace(HIDDEN_COMMENT, "");
  } while (text !== before);
  return text.trim();
}

/** @param {string | undefined} title @param {string | undefined} body @param {string[]} [answers] */
export function requestText(title, body, answers = []) {
  const request = `# ${String(title ?? "").replace(INVISIBLE, "")}\n\n${visibleText(body)}\n`;
  const said = answers.map(visibleText).filter(Boolean);
  if (said.length === 0) return request;
  const comments = said.map((text, index) => `### Comment ${index + 1}\n\n${text}\n`);
  return `${request}\n## Answers from the owner\n\nThe owner added these comments to the issue, oldest first. They are part of the request. Where two disagree, the later one counts.\n\n${comments.join("\n")}`;
}

/** @param {IssueComment[]} comments @param {string | undefined} owner @returns {string[]} */
export function ownerAnswers(comments, owner) {
  return comments
    .filter((comment) => comment.user?.login === owner && comment.body?.trim())
    .map((comment) => String(comment.body));
}

/**
 * The comments in what `gh api --paginate --slurp` printed. Throws when it is no list of pages.
 * @param {string} out @param {string} issue @returns {IssueComment[]}
 */
export function commentsOf(out, issue) {
  const pages = parseJson(out);
  const wrong = shapeErrors(ISSUE_COMMENTS, pages, "the comments");
  if (wrong.length > 0) {
    throw new Error(
      `GitHub gave the comments of issue ${issue} in a shape the line does not know:\n${wrong.slice(0, 8).join("\n")}`,
    );
  }
  return /** @type {IssueComment[][]} */ (pages).flat();
}

/** @param {string} repo @param {string} issue */
export function issueComments(repo, issue) {
  const asked = run("gh", [
    "api",
    "--paginate",
    "--slurp",
    `repos/${repo}/issues/${issue}/comments?per_page=100`,
  ]);
  if (!asked.ok) {
    throw new Error(`GitHub did not give the comments of issue ${issue}:\n${asked.err}`);
  }
  return commentsOf(asked.out, issue);
}
