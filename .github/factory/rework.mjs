import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";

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

export function ownerReview(pr, owner) {
  const lastRun = pr.commits.nodes
    .map((node) => node.commit)
    .filter((commit) => commit.author?.email === BOT_EMAIL)
    .map((commit) => Date.parse(commit.committedDate))
    .reduce((latest, time) => Math.max(latest, time), 0);
  const counts = (node, at) =>
    node.author?.login === owner && node.body?.trim() && Date.parse(at) > lastRun;
  const general = [
    ...pr.reviews.nodes.filter((review) => counts(review, review.submittedAt)),
    ...pr.comments.nodes.filter((comment) => counts(comment, comment.createdAt)),
  ].map((node) => `## About the whole change\n\n${node.body.trim()}\n`);
  const inline = pr.reviewThreads.nodes
    .filter((thread) => !thread.isResolved)
    .flatMap((thread) =>
      thread.comments.nodes
        .filter((comment) => counts(comment, comment.createdAt))
        .map((comment) => {
          const line = thread.line ?? thread.originalLine;
          return `## \`${thread.path}${line ? `:${line}` : ""}\`\n\n${comment.body.trim()}\n`;
        }),
    );
  return [...general, ...inline];
}

const tail = (text, lines) => String(text).trim().split("\n").slice(-lines).join("\n");

function run(command, args, input) {
  const done = spawnSync(command, args, {
    encoding: "utf8",
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
  return { ok: done.status === 0, out: done.stdout ?? "", err: done.stderr ?? "" };
}

function fetching(token) {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  const auth = token
    ? ["-c", `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`]
    : [];
  return (refs) => run("git", [...auth, "fetch", "-q", "--depth", "1", "origin", ...refs]);
}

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
  const pr = JSON.parse(asked.out).data.repository.pullRequests.nodes[0];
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
  const applied = run("git", ["apply", "--3way"], change.out);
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
