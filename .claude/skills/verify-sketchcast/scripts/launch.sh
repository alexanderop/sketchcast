#!/usr/bin/env bash
# Starts a private sketchcast editor (server + web) on its own ports and a throwaway video library,
# then waits until a real browser shows the seeded video. Prints the instance on success.
set -euo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
SERVER_PORT="${VERIFY_SERVER_PORT:-4391}"
WEB_PORT="${VERIFY_WEB_PORT:-4392}"
SESSION="${VERIFY_SESSION:-sketchcast-verify}"
VIDEO="verify-demo"
VERIFY="$ROOT/.verify"
RUN="$VERIFY/run"
PIDFILE="$RUN/instance.env"
URL="http://localhost:$WEB_PORT"

fail() { echo "LAUNCH FAILED: $*" >&2; exit 1; }

[ -f "$PIDFILE" ] && fail "an instance from this checkout is already recorded in $PIDFILE. Run cleanup.sh first."
for port in "$SERVER_PORT" "$WEB_PORT"; do
  case "$port" in 4173|4184) fail "port $port is the owner's default editor port. Pick another.";; esac
  code=0
  curl -s -o /dev/null --max-time 2 "http://localhost:$port/" || code=$?
  [ "$code" -eq 7 ] || fail "port $port is already in use by a process this run did not start. Set VERIFY_SERVER_PORT / VERIFY_WEB_PORT."
done
command -v agent-browser >/dev/null || fail "agent-browser is not on PATH."
[ -d "$ROOT/node_modules" ] || fail "node_modules is missing. Run: pnpm install --frozen-lockfile"

mkdir -p "$RUN" "$VERIFY/shots"
rm -f "$VERIFY/proof.webm" "$VERIFY/report.md" "$VERIFY"/shots/*.png "$VERIFY"/*.json "$VERIFY"/*.jsonl "$RUN"/*.log

TMP="${TMPDIR:-/tmp}"
LIBRARY="$(mktemp -d "${TMP%/}/sketchcast-verify-XXXXXX")"
mkdir -p "$LIBRARY/$VIDEO"
cat > "$LIBRARY/$VIDEO/script.json" <<'JSON'
{
  "title": "Verify demo",
  "parts": [
    {
      "name": "The problem",
      "scenes": [
        { "type": "statement", "text": "One claim.", "say": "This is the first sentence." },
        { "type": "keyword", "text": "Undo", "say": "Every change can be taken back." }
      ]
    }
  ]
}
JSON

set -m
(cd "$ROOT" && exec env SKETCHCAST_PORT="$SERVER_PORT" SKETCHCAST_VIDEOS="$LIBRARY" \
  node apps/server/src/bin.ts) >"$RUN/server.log" 2>&1 &
SERVER_PID=$!
(cd "$ROOT/apps/web" && exec env SKETCHCAST_PORT="$SERVER_PORT" SKETCHCAST_WEB_PORT="$WEB_PORT" \
  SKETCHCAST_VIDEOS="$LIBRARY" VITEST=1 \
  "$ROOT/node_modules/.bin/vp" dev --port "$WEB_PORT" --strictPort) >"$RUN/web.log" 2>&1 &
WEB_PID=$!
set +m

cat > "$PIDFILE" <<EOF
SERVER_PID=$SERVER_PID
WEB_PID=$WEB_PID
SERVER_PORT=$SERVER_PORT
WEB_PORT=$WEB_PORT
URL=$URL
VIDEO=$VIDEO
LIBRARY=$LIBRARY
SESSION=$SESSION
EOF

alive() { kill -0 "$SERVER_PID" 2>/dev/null && kill -0 "$WEB_PID" 2>/dev/null; }
probe() { curl -s --max-time 5 "$URL/api/videos/$VIDEO/finish" | grep -q "Render the current script"; }

for _ in $(seq 1 120); do
  alive || { tail -n 30 "$RUN/server.log" "$RUN/web.log" >&2; fail "a process exited during start. Logs are in $RUN."; }
  probe && break
  sleep 1
done
probe || fail "the editor did not answer through $URL within 120 s. Logs are in $RUN."

ab() { agent-browser --session "$SESSION" "$@"; }
ab set viewport 1600 1000 >/dev/null
ab open "$URL/v/$VIDEO" >/dev/null
ab wait 'nav[aria-label="Script"]' >/dev/null || fail "the browser did not show the Script outline. Logs are in $RUN."
ab wait --fn 'document.querySelector("input[aria-label=\"Name of part 1\"]")?.value === "The problem"' >/dev/null \
  || fail "the outline did not load the seeded script."

echo "READY $URL/v/$VIDEO"
cat "$PIDFILE"
