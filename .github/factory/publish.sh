#!/usr/bin/env bash
# Turns the build job's output into a branch, a proof video on the factory-media branch and a pull request.
# usage: publish.sh <dir with change.patch, proof.gif, proof.webm, shots/, pr-title.txt and the work orders of the line>
# The pull request text comes from pr.mjs, the same code a local run previews it with.
# env: GH_TOKEN GH_REPO ISSUE RUN_ID RUN_URL
set -euo pipefail

OUT="$(cd "$1" && pwd)"
BRANCH="factory/issue-$ISSUE"
MEDIA_BRANCH="factory-media"
MEDIA_DIR="issue-$ISSUE/run-$RUN_ID"
MEDIA_URL="https://github.com/$GH_REPO/blob/$MEDIA_BRANCH/$MEDIA_DIR"

if git apply --numstat "$OUT/change.patch" | cut -f3 | grep -q '^\.github/'; then
  echo "The change touches .github/. The factory never publishes that." >&2
  exit 1
fi

git config --global user.name "github-actions[bot]"
git config --global user.email "41898282+github-actions[bot]@users.noreply.github.com"
gh auth setup-git

TITLE="$(head -n 1 "$OUT/pr-title.txt" 2>/dev/null | cut -c1-70)"
[ -n "$TITLE" ] || TITLE="feat: issue #$ISSUE"

git checkout -q -B "$BRANCH"
git apply --index "$OUT/change.patch"
git commit -q -m "$TITLE" -m "Closes #$ISSUE"
git push -q --force origin "$BRANCH"

media="$(mktemp -d)"
git -C "$media" init -q
git -C "$media" remote add origin "https://github.com/$GH_REPO.git"
if git -C "$media" fetch -q --depth 1 origin "$MEDIA_BRANCH" 2>/dev/null; then
  git -C "$media" checkout -q -b "$MEDIA_BRANCH" FETCH_HEAD
else
  git -C "$media" checkout -q --orphan "$MEDIA_BRANCH"
fi
mkdir -p "$media/$MEDIA_DIR"
cp "$OUT/proof.gif" "$OUT/proof.webm" "$media/$MEDIA_DIR/"
cp "$OUT"/shots/*.png "$media/$MEDIA_DIR/" 2>/dev/null || true
# The work orders, so that factory:rework can send this pull request back to the line.
mkdir -p "$media/$MEDIA_DIR/orders"
cp "$OUT"/*.md "$OUT"/*.txt "$media/$MEDIA_DIR/orders/" 2>/dev/null || true
git -C "$media" add -A
git -C "$media" commit -q -m "proof for issue #$ISSUE, run $RUN_ID"
git -C "$media" push -q origin "$MEDIA_BRANCH"

body="$(mktemp)"
MEDIA_URL="$MEDIA_URL" node "$(dirname "$0")/pr.mjs" "$OUT" >"$body"

PR_URL="$(gh pr list --head "$BRANCH" --state open --json url --jq '.[0].url // empty')"
if [ -n "$PR_URL" ]; then
  gh pr edit "$PR_URL" --title "$TITLE" --body-file "$body" >/dev/null
else
  PR_URL="$(gh pr create --base "$BASE_BRANCH" --head "$BRANCH" --title "$TITLE" --body-file "$body")"
fi
echo "pr_url=$PR_URL" >>"$GITHUB_OUTPUT"
echo "$PR_URL"
