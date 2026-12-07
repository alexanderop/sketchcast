#!/usr/bin/env bash
# Read-only: is the instance that launch.sh started worth driving? Exits 1 if any check fails.
set -uo pipefail

ROOT="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
PIDFILE="$ROOT/.verify/run/instance.env"
FAILED=0
ok() { echo "OK    $*"; }
bad() { echo "FAIL  $*"; FAILED=1; }
skip() { echo "SKIP  $*"; }

if [ ! -f "$PIDFILE" ]; then
  bad "no pidfile at $PIDFILE. Run launch.sh."
  exit 1
fi
# shellcheck disable=SC1090
. "$PIDFILE"

ok "revision $(git -C "$ROOT" rev-parse --short HEAD), $(git -C "$ROOT" status --porcelain | wc -l | tr -d ' ') changed files"

for name in SERVER WEB; do
  pid_var="${name}_PID"; pid="${!pid_var}"
  if kill -0 "$pid" 2>/dev/null; then ok "$name process $pid is running"; else bad "$name process $pid is not running"; fi
done

owner_of() {
  if command -v lsof >/dev/null; then
    lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null
  elif command -v ss >/dev/null; then
    ss -ltnpH "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2
  fi
}
in_group() { [ "$(ps -o pgid= -p "$1" 2>/dev/null | tr -d ' ')" = "$2" ]; }
for name in SERVER WEB; do
  port_var="${name}_PORT"; pid_var="${name}_PID"
  port="${!port_var}"; pid="${!pid_var}"
  owners="$(owner_of "$port")"
  if [ -z "$(command -v lsof || command -v ss)" ]; then
    skip "port $port owner (neither lsof nor ss is installed)"
  elif [ -z "$owners" ]; then
    bad "nothing listens on port $port"
  else
    mine=0
    for o in $owners; do in_group "$o" "$pid" && mine=1; done
    if [ "$mine" = 1 ]; then ok "port $port belongs to this run ($name)"; else bad "port $port belongs to pid $owners, not to this run"; fi
  fi
done

case "$SERVER_PORT:$WEB_PORT" in
  4184:*|*:4173) bad "running on the owner's default ports";;
  *) ok "ports $SERVER_PORT/$WEB_PORT are not the owner's 4184/4173";;
esac

if curl -s --max-time 5 "http://127.0.0.1:$SERVER_PORT/api/videos/$VIDEO/finish" | grep -q "Render the current script"; then
  ok "server reads $VIDEO from the throwaway library"
else
  bad "server on $SERVER_PORT does not answer for $VIDEO"
fi
if curl -s --max-time 5 "$URL/api/videos/$VIDEO/finish" | grep -q "Render the current script"; then
  ok "web dev server proxies to this server ($URL)"
else
  bad "web dev server at $URL does not reach the server"
fi

case "$LIBRARY" in
  "$ROOT"/*) bad "library $LIBRARY is inside the repo";;
  *) if [ -f "$LIBRARY/$VIDEO/script.json" ]; then ok "library $LIBRARY holds $VIDEO/script.json"; else bad "library $LIBRARY has no $VIDEO/script.json"; fi;;
esac

if agent-browser session list 2>/dev/null | grep -q "$SESSION"; then ok "browser session $SESSION is open"; else bad "browser session $SESSION is not open"; fi
encoders=$(ffmpeg -hide_banner -encoders 2>/dev/null || true)  # read all output first: grep -q in a pipe can SIGPIPE ffmpeg under pipefail
if grep -q libvpx <<<"$encoders"; then ok "ffmpeg can encode webm (libvpx)"; else bad "ffmpeg is missing or has no libvpx encoder: agent-browser record will fail"; fi

[ "$FAILED" = 0 ] && echo "DOCTOR OK" || echo "DOCTOR FAILED"
exit "$FAILED"
