#!/usr/bin/env bash
# The network sandbox of the line on a Linux CI machine. line.mjs runs every agent and every
# station command in it when FACTORY_SANDBOX names this file.
#
#   sandbox.sh up                         make the namespace, start the proxy, prove the walls hold
#   sudo -E sandbox.sh exec -- <command>  run a command inside, as the user who called sudo
#   sandbox.sh down                       stop the proxy and say which hosts it refused
#
# Inside, a command has its own network with no route out: only the proxy of network.mjs is
# reachable, and it lets through the hosts of `networkPolicy.allowedHosts` in factory.yaml. There is no DNS.
# It has no sudo and no docker (no_new_privs, no groups), and its own process tree, so it
# cannot read the environment of line.mjs and nothing it starts outlives it.
set -euo pipefail

NS=factory
HOST_IF=fx-host
LINE_IF=fx-line
HOST_IP=10.200.0.1
LINE_IP=10.200.0.2
PORT=3128
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
STATE="${RUNNER_TEMP:-/tmp}/factory-sandbox"
PROXY="http://$HOST_IP:$PORT"

inside() {
  exec ip netns exec "$NS" unshare --pid --fork --kill-child --mount-proc \
    setpriv --reuid="$SUDO_UID" --regid="$SUDO_GID" --clear-groups \
      --no-new-privs --inh-caps=-all --bounding-set=-all -- \
    env -u SUDO_USER -u SUDO_UID -u SUDO_GID -u SUDO_COMMAND \
      HTTPS_PROXY="$PROXY" https_proxy="$PROXY" HTTP_PROXY="$PROXY" http_proxy="$PROXY" \
      NO_PROXY=localhost,127.0.0.1,::1 no_proxy=localhost,127.0.0.1,::1 \
      NODE_USE_ENV_PROXY=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
      "$@"
}

# Each wall, tried from inside. A wall that does not hold stops the run before an agent starts.
prove() {
  local run=(sudo -n -E env "PATH=$PATH" "$0" exec --)
  local failed=0
  expect() {
    local want="$1" what="$2"
    shift 2
    if "${run[@]}" bash -c "$*" >/dev/null 2>&1; then got=yes; else got=no; fi
    if [ "$got" = "$want" ]; then echo "ok: $what"; else echo "WALL DOWN: $what" >&2; failed=1; fi
  }
  expect yes "an allowed host answers through the proxy" \
    "curl -sS -o /dev/null --max-time 20 https://api.anthropic.com"
  expect no "any other host is refused" "curl -sS -o /dev/null --max-time 10 https://example.com"
  expect no "a direct connection without the proxy fails" \
    "curl -sS -o /dev/null --noproxy '*' --max-time 5 https://1.1.1.1"
  expect no "DNS does not resolve" "getent hosts example.com"
  expect no "sudo does not work" "sudo -n true"
  expect no "docker is not reachable" "test -w /var/run/docker.sock"
  expect no "the processes of the caller are not visible" "test -r /proc/$$/environ"
  expect yes "localhost works" \
    "node -e 'const s=require(\"net\").createServer().listen(0,\"127.0.0.1\",()=>{require(\"net\").connect(s.address().port,\"127.0.0.1\",()=>process.exit(0))})'"
  return "$failed"
}

case "${1:-}" in
  up)
    sudo ip netns add "$NS"
    sudo ip link add "$HOST_IF" type veth peer name "$LINE_IF"
    sudo ip link set "$LINE_IF" netns "$NS"
    sudo sysctl -qw "net.ipv6.conf.$HOST_IF.disable_ipv6=1"
    sudo ip addr add "$HOST_IP/30" dev "$HOST_IF"
    sudo ip link set "$HOST_IF" up
    sudo ip netns exec "$NS" sysctl -qw "net.ipv6.conf.$LINE_IF.disable_ipv6=1"
    sudo ip netns exec "$NS" ip addr add "$LINE_IP/30" dev "$LINE_IF"
    sudo ip netns exec "$NS" ip link set "$LINE_IF" up
    sudo ip netns exec "$NS" ip link set lo up
    # The host answers the namespace only on the proxy port, and forwards nothing for it.
    sudo iptables -I INPUT -i "$HOST_IF" -j DROP
    sudo iptables -I INPUT -i "$HOST_IF" -p tcp --dport "$PORT" -j ACCEPT
    sudo iptables -I FORWARD -i "$HOST_IF" -j DROP
    # ip netns exec mounts these over /etc: no name server, and no systemd-resolved socket.
    sudo mkdir -p "/etc/netns/$NS"
    echo "nameserver 127.0.0.1" | sudo tee "/etc/netns/$NS/resolv.conf" >/dev/null
    sed 's/^hosts:.*/hosts: files dns/' /etc/nsswitch.conf | sudo tee "/etc/netns/$NS/nsswitch.conf" >/dev/null
    mkdir -p "$STATE"
    : >"$STATE/network.log"
    nohup node "$HERE/network.mjs" serve "$HOST_IP:$PORT" "$STATE/network.log" >"$STATE/proxy.out" 2>&1 &
    echo $! >"$STATE/proxy.pid"
    for _ in $(seq 50); do
      (exec 3<>"/dev/tcp/$HOST_IP/$PORT") 2>/dev/null && break
      sleep 0.1
    done
    cat "$STATE/proxy.out"
    prove
    : >"$STATE/network.log"
    ;;
  exec)
    shift
    [ "${1:-}" = -- ] && shift
    if [ "$(id -u)" != 0 ] || [ -z "${SUDO_UID:-}" ] || [ "$#" = 0 ]; then
      echo "usage: sudo -E sandbox.sh exec -- <command>" >&2
      exit 2
    fi
    inside "$@"
    ;;
  down)
    [ -f "$STATE/proxy.pid" ] && kill "$(cat "$STATE/proxy.pid")" 2>/dev/null || true
    report="$(node "$HERE/network.mjs" report "$STATE/network.log")"
    echo "$report"
    [ -n "${GITHUB_STEP_SUMMARY:-}" ] && printf '## Network\n\n%s\n' "$report" >>"$GITHUB_STEP_SUMMARY"
    sudo iptables -D FORWARD -i "$HOST_IF" -j DROP 2>/dev/null || true
    sudo iptables -D INPUT -i "$HOST_IF" -p tcp --dport "$PORT" -j ACCEPT 2>/dev/null || true
    sudo iptables -D INPUT -i "$HOST_IF" -j DROP 2>/dev/null || true
    sudo ip netns del "$NS" 2>/dev/null || true
    sudo ip link del "$HOST_IF" 2>/dev/null || true
    ;;
  *)
    echo "usage: sandbox.sh up | exec -- <command> | down" >&2
    exit 2
    ;;
esac
