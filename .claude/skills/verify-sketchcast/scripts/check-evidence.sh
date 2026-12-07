#!/usr/bin/env bash
# Read-only: does .verify/ hold a complete proof? Exits 1 if anything is missing or unplayable.
set -uo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
VERIFY="$ROOT/.verify"
FAILED=0
ok() { echo "OK    $*"; }
bad() { echo "FAIL  $*"; FAILED=1; }

PROOF="$VERIFY/proof.webm"
if [ -s "$PROOF" ]; then
  info="$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,width,height:format=duration -of default=nw=1 "$PROOF" 2>&1)"
  duration="$(printf '%s\n' "$info" | sed -n 's/^duration=//p')"
  if printf '%s' "$info" | grep -q "codec_name=vp[89]" \
    && ffmpeg -v error -i "$PROOF" -map 0:v:0 -f null - >/dev/null 2>&1 \
    && awk "BEGIN { exit !(${duration:-0} >= 2) }"; then
    ok "proof.webm plays: $(printf '%s' "$info" | tr '\n' ' ')"
  else
    bad "proof.webm is not a playable webm of 2 s or more: $info"
  fi
else
  bad "proof.webm is missing or empty"
fi

shots="$(find "$VERIFY/shots" -name '*.png' -size +0 2>/dev/null | wc -l | tr -d ' ')"
if [ "$shots" -ge 1 ]; then ok "$shots screenshots in .verify/shots"; else bad "no screenshots in .verify/shots"; fi

if [ -s "$VERIFY/report.md" ] && grep -Eq '\b(PASS|FAIL)\b' "$VERIFY/report.md"; then
  ok "report.md has a verdict"
else
  bad "report.md is missing or has no PASS/FAIL line"
fi

[ "$FAILED" = 0 ] && echo "EVIDENCE OK" || echo "EVIDENCE INCOMPLETE"
exit "$FAILED"
