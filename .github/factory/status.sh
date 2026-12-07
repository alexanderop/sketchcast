#!/usr/bin/env bash
# Writes the one status comment of a factory run and moves the issue between factory labels.
# usage: status.sh <setup|build|check|verify|pr|done> [failed]
# env: GH_TOKEN GH_REPO ISSUE RUN_URL, optional COMMENT_ID, NOTE_FILE, PR_URL
set -euo pipefail

CURRENT="$1"
FAILED="${2:-}"
KEYS=(setup build check verify pr)
NAMES=("Setup" "Build" "Checks" "Verify" "Pull request")
DOING=(
  "installing the project and the browser"
  "the agent is writing the change"
  "running pnpm check"
  "driving the real app and recording the proof"
  "opening the pull request with the video"
)

body="<!-- factory-status -->"$'\n'"### 🏭 Factory run"$'\n\n'
seen=0
for i in "${!KEYS[@]}"; do
  if [ "$CURRENT" = "done" ]; then
    body+="- ✅ ${NAMES[$i]}"$'\n'
  elif [ "${KEYS[$i]}" = "$CURRENT" ]; then
    seen=1
    if [ -n "$FAILED" ]; then
      body+="- ❌ **${NAMES[$i]}**: stopped here"$'\n'
    else
      body+="- 🔄 **${NAMES[$i]}**: ${DOING[$i]}"$'\n'
    fi
  elif [ "$seen" = 0 ]; then
    body+="- ✅ ${NAMES[$i]}"$'\n'
  else
    body+="- ⬜ ${NAMES[$i]}"$'\n'
  fi
done

if [ "$CURRENT" = "done" ] && [ -n "${PR_URL:-}" ]; then
  body+=$'\n'"**Ready for review:** ${PR_URL}"$'\n'
fi
if [ -n "${NOTE_FILE:-}" ] && [ -s "$NOTE_FILE" ]; then
  body+=$'\n'"$(head -c 6000 "$NOTE_FILE")"$'\n'
fi
if [ -n "$FAILED" ]; then
  body+=$'\n'"To try again: fix the issue text if needed, then remove and add the \`factory:go\` label."$'\n'
fi
body+=$'\n'"[Open the run log](${RUN_URL})"$'\n'

if [ -n "${COMMENT_ID:-}" ]; then
  gh api -X PATCH "repos/$GH_REPO/issues/comments/$COMMENT_ID" -f body="$body" >/dev/null
else
  COMMENT_ID="$(gh api -X POST "repos/$GH_REPO/issues/$ISSUE/comments" -f body="$body" --jq .id)"
  [ -n "${GITHUB_OUTPUT:-}" ] && echo "comment_id=$COMMENT_ID" >>"$GITHUB_OUTPUT"
fi

relabel() {
  for label in factory:go factory:running factory:review factory:blocked; do
    [ "$label" = "$1" ] || gh issue edit "$ISSUE" --remove-label "$label" >/dev/null 2>&1 || true
  done
  gh issue edit "$ISSUE" --add-label "$1" >/dev/null
}
if [ -n "$FAILED" ]; then
  relabel factory:blocked
elif [ "$CURRENT" = "done" ]; then
  relabel factory:review
elif [ "$CURRENT" = "setup" ]; then
  relabel factory:running
fi
