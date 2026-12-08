#!/usr/bin/env bash
# Stops only what launch.sh started (process groups from the pidfile and the named browser session)
# and deletes the throwaway library. Never touches .verify/ evidence. Safe to run twice.
set -uo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
PIDFILE="$ROOT/.verify/run/instance.env"
SESSION="${VERIFY_SESSION:-sketchcast-verify}"
LIBRARY=""
[ -f "$PIDFILE" ] && . "$PIDFILE"

if agent-browser session list 2>/dev/null | grep -q "$SESSION"; then
  agent-browser --session "$SESSION" record stop >/dev/null 2>&1 || true
  agent-browser --session "$SESSION" close >/dev/null 2>&1 || true
  echo "closed browser session $SESSION"
fi

stop_group() {
  local pid="$1" name="$2"
  [ -n "$pid" ] || return 0
  if [ "$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')" != "$pid" ]; then
    echo "$name pid $pid is gone (or no longer ours); nothing to stop"
    return 0
  fi
  kill -TERM -- "-$pid" 2>/dev/null
  for _ in $(seq 1 20); do kill -0 "$pid" 2>/dev/null || break; sleep 0.5; done
  kill -0 "$pid" 2>/dev/null && kill -KILL -- "-$pid" 2>/dev/null
  echo "stopped $name (process group $pid)"
}
stop_group "${WEB_PID:-}" web
stop_group "${SERVER_PID:-}" server

case "$LIBRARY" in
  */sketchcast-verify-*)
    case "$LIBRARY" in "$ROOT"/*) echo "refusing to delete $LIBRARY: it is inside the repo" ;; *)
      rm -rf -- "$LIBRARY" && echo "deleted throwaway library $LIBRARY" ;;
    esac ;;
esac

rm -f "$PIDFILE"
echo "evidence kept in $ROOT/.verify:"
ls -la "$ROOT/.verify" "$ROOT/.verify/shots" 2>/dev/null || echo "(nothing was recorded yet)"
