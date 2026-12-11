// @ts-check
// factory:rework: puts the change of the open pull request back in the working tree, with the
// owner's new review comments and the work orders of the run that made it.
import { writeFileSync } from "node:fs";
import { PULL_REQUESTS, shapeErrors } from "./shapes.mjs";
import { parseJson, run, tail } from "./shared.mjs";
/** @import { Problem } from "./shapes.mjs" */

const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com";
const MEDIA_BRANCH = "factory-media";
const ORDERS = ["spec.md", "repro.md", "plan.md", "playbook.txt", "size.txt", "rework-history.md"];

const QUERY = `
query ($owner: String!, $name: String!, $head: String!) {
  repository(owner: $owner, name: $name) {
    pullRequests(headRefName: $head, states: OPEN, first: 1) {
      nodes {
        url
        baseRefName
        headRefOid
        commits(last: 100) { nodes { commit { committedDate author { email } } } }
        reviews(last: 50) { nodes { author { login } body submittedAt } }
        comments(last: 50) { nodes { author { login } body createdAt } }
        reviewThreads(last: 100) {
          nodes {
            isResolved
            path
            line
            originalLine
            comments(first: 30) { nodes { author { login } body createdAt } }
          }
        }
      }
    }
  }
}`;

/**
 * @typedef {{ author?: { login?: string } | null, body?: string | null }} Said
 * @typedef {{ url: string, baseRefName: string, headRefOid: string,
 *   commits: { nodes: { commit: { committedDate: string, author?: { email?: string } } }[] } } & PullRequestTalk} PullRequest
 */
/**
 * @typedef {{ reviews: { nodes: (Said & { submittedAt?: string | null })[] }, comments: { nodes: (Said & { createdAt?: string | null })[] },
 *   reviewThreads: { nodes: { isResolved: boolean, path: string, line?: number | null, originalLine?: number | null,
 *   comments: { nodes: (Said & { createdAt?: string | null })[] } }[] } }} PullRequestTalk
 */

/** The owner's comments since the last factory commit, one Markdown section each. @param {Omit<PullRequest, "url" | "baseRefName" | "headRefOid">} pr @param {string | undefined} owner */
export function ownerReview(pr, owner) {
  const lastRun = pr.commits.nodes
    .map((node) => node.commit)
    .filter((commit) => commit.author?.email === BOT_EMAIL)
    .map((commit) => Date.parse(commit.committedDate))
    .reduce((latest, time) => Math.max(latest, time), 0);
  /** @param {Said} node @param {string | null | undefined} at */
  const counts = (node, at) =>
    node.author?.login === owner && node.body?.trim() && Date.parse(String(at)) > lastRun;
  const general = [
    ...pr.reviews.nodes.filter((review) => counts(review, review.submittedAt)),
    ...pr.comments.nodes.filter((comment) => counts(comment, comment.createdAt)),
  ].map((node) => `## About the whole change\n\n${String(node.body).trim()}\n`);
  const inline = pr.reviewThreads.nodes
    .filter((thread) => !thread.isResolved)
    .flatMap((thread) =>
      thread.comments.nodes
        .filter((comment) => counts(comment, comment.createdAt))
        .map((comment) => {
          const line = thread.line ?? thread.originalLine;
          return `## \`${thread.path}${line ? `:${line}` : ""}\`\n\n${String(comment.body).trim()}\n`;
        }),
    );
  return [...general, ...inline];
}

/** @param {string | undefined} token @returns {(refs: string[]) => import("./shared.mjs").Ran} */
function fetching(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  const auth = token
    ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`]
    : [];
  return (refs) => run("git", [...auth, "fetch", "-q", "--depth", "1", "origin", ...refs]);
}

/** @param {(refs: string[]) => import("./shared.mjs").Ran} fetch @param {string} issue @param {string} work */
function restoreOrders(fetch, issue, work) {
  if (!fetch([MEDIA_BRANCH]).ok) return;
  const media = run("git", ["rev-parse", "FETCH_HEAD"]).out.trim();
  const runs = run("git", ["ls-tree", "--name-only", media, `issue-${issue}/`])
    .out.split("\n")
    .filter(Boolean)
    .sort((a, b) => Number(b.split("run-")[1]) - Number(a.split("run-")[1]));
  const latest = runs.find((dir) => run("git", ["cat-file", "-e", `${media}:${dir}/orders`]).ok);
  if (!latest) return;
  for (const file of ORDERS) {
    const order = run("git", ["show", `${media}:${latest}/orders/${file}`]);
    if (order.ok) writeFileSync(`${work}/${file}`, order.out);
  }
}

/**
 * The open pull request in the answer to QUERY, or the problem with the answer.
 * @param {string} out what `gh api graphql` printed @returns {{ pr?: PullRequest, problems: Problem[] }}
 */
export function pullRequestOf(out) {
  const answer = parseJson(out);
  const wrong = shapeErrors(PULL_REQUESTS, answer, "the answer");
  if (wrong.length > 0) {
    const title =
      "GitHub answered the question for the pull request in a shape the line does not know";
    return { problems: [{ title, detail: wrong.slice(0, 8).join("\n") }] };
  }
  const found =
    /** @type {{ data: { repository: { pullRequests: { nodes: PullRequest[] } } } }} */ (answer);
  return { pr: found.data.repository.pullRequests.nodes[0], problems: [] };
}

/**
 * @param {{ repo: string, issue: string, token?: string, work: string }} where
 * @returns {Problem[]} empty when the change and the review are in place
 */
export function restore({ repo, issue, token, work }) {
  const [owner, name] = repo.split("/");
  const head = `factory/issue-${issue}`;
  const asked = run("gh", [
    "api",
    "graphql",
    "-f",
    `query=${QUERY}`,
    "-f",
    `owner=${owner}`,
    "-f",
    `name=${name}`,
    "-f",
    `head=${head}`,
  ]);
  if (!asked.ok) {
    return [
      {
        title: "GitHub did not answer the question for the pull request",
        detail: tail(asked.err, 8),
      },
    ];
  }
  const { pr, problems } = pullRequestOf(asked.out);
  if (problems.length > 0) return problems;
  if (!pr) {
    return [
      {
        title: `No open pull request from \`${head}\``,
        detail:
          "The factory:rework label sends an open factory pull request back. Use factory:go to start a new one.",
      },
    ];
  }
  const comments = ownerReview(pr, owner);
  if (comments.length === 0) {
    return [
      {
        title: "No new review comments from you",
        detail: `Write a review or a comment on ${pr.url}, then remove and add the factory:rework label. Comments from before the last factory commit, comments in resolved threads and comments by other people do not count.`,
      },
    ];
  }

  const compared = run("gh", [
    "api",
    `repos/${repo}/compare/${pr.baseRefName}...${pr.headRefOid}`,
    "--jq",
    ".merge_base_commit.sha",
  ]);
  const from = compared.out.trim();
  const fetch = fetching(token);
  const fetched = compared.ok ? fetch([from, pr.headRefOid]) : compared;
  if (!fetched.ok) {
    return [{ title: `Could not fetch \`${head}\``, detail: tail(fetched.err, 8) }];
  }
  const change = run("git", ["diff", "--binary", from, pr.headRefOid]);
  if (!change.ok || change.out === "") {
    return [{ title: `\`${head}\` has no change to send back`, detail: tail(change.err, 8) }];
  }
  const applied = run("git", ["apply", "--3way"], { input: change.out });
  if (!applied.ok) {
    return [
      {
        title: `The change of \`${head}\` no longer fits on \`${pr.baseRefName}\``,
        detail: `${pr.baseRefName} moved since the pull request was made. Merge it into the branch and solve the conflicts, then add the label again.\n${tail(applied.err, 12)}`,
      },
    ];
  }

  restoreOrders(fetch, issue, work);
  writeFileSync(
    `${work}/owner-review.md`,
    `# Review by the owner\n\nThe owner read ${pr.url} and sent it back with these comments.\n\n${comments.join("\n")}`,
  );
  return [];
}
