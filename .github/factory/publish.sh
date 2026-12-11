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

git config --local user.name "github-actions[bot]"
git config --local user.email "41898282+github-actions[bot]@users.noreply.github.com"
gh auth setup-git
[[ "${EXPECTED_HEAD:?missing starting branch revision}" == absent || "$EXPECTED_HEAD" =~ ^[0-9a-f]{40}$ ]]
expected="${EXPECTED_HEAD%absent}"
ref="refs/heads/$BRANCH"

TITLE="$(head -n 1 "$OUT/pr-title.txt" 2>/dev/null | cut -c1-70)"
[ -n "$TITLE" ] || TITLE="feat: issue #$ISSUE"

git checkout -q -B "$BRANCH"
git apply --index "$OUT/change.patch"
git commit -q -m "$TITLE" -m "Closes #$ISSUE"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
media="$tmp/media"
mkdir -p "$media/$MEDIA_DIR"
cp "$OUT/proof.gif" "$OUT/proof.webm" "$media/$MEDIA_DIR/"
cp "$OUT"/shots/*.png "$media/$MEDIA_DIR/" 2>/dev/null || true
# The work orders, so that factory:rework can send this pull request back to the line.
mkdir -p "$media/$MEDIA_DIR/orders"
cp "$OUT"/*.md "$OUT"/*.txt "$media/$MEDIA_DIR/orders/" 2>/dev/null || true
body="$tmp/body"
MEDIA_URL="$MEDIA_URL" node "$(dirname "$0")/pr.mjs" "$OUT" >"$body"

# Build the proof commit on the latest media tree. Publish both refs together or neither.
media_ref="refs/heads/$MEDIA_BRANCH"
for attempt in 1 2 3 4 5; do
  current=$(git ls-remote --refs origin "$ref" | cut -f1)
  if [[ "$current" != "$expected" ]]; then
    echo "$BRANCH changed during the run. Review the new head before retrying." >&2
    exit 1
  fi
  commit_args=(-m "proof for issue #$ISSUE, run $RUN_ID")
  if [[ -n "$(git ls-remote --refs origin "$media_ref")" ]]; then
    git fetch -q --depth=1 origin "$media_ref"
    commit_args+=(-p "$(git rev-parse FETCH_HEAD)")
    GIT_INDEX_FILE="$tmp/index" git read-tree FETCH_HEAD
  else
    GIT_INDEX_FILE="$tmp/index" git read-tree --empty
  fi
  GIT_INDEX_FILE="$tmp/index" git --work-tree="$media" add -f -A -- "$MEDIA_DIR"
  tree=$(GIT_INDEX_FILE="$tmp/index" git write-tree)
  proof=$(git commit-tree "$tree" "${commit_args[@]}")
  if git push -q --atomic --force-with-lease="$ref:$expected" origin "HEAD:$ref" "$proof:$media_ref"; then
    break
  fi
  if [[ "$attempt" == 5 ]]; then exit 1; fi
  sleep "$attempt"
done

PR_URL="$(gh pr list --head "$BRANCH" --state open --json url --jq '.[0].url // empty')"
if [ -n "$PR_URL" ]; then
  gh pr edit "$PR_URL" --title "$TITLE" --body-file "$body" >/dev/null
else
  PR_URL="$(gh pr create --base "$BASE_BRANCH" --head "$BRANCH" --title "$TITLE" --body-file "$body")"
fi
echo "pr_url=$PR_URL" >>"$GITHUB_OUTPUT"
echo "$PR_URL"
