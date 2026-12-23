#!/usr/bin/env bash
# Hosted review only. The browser matrix covers CLI as well.
set -euo pipefail
cd "$(dirname "$0")/../../.."
export HOST="${HOST:-127.0.0.1}" PORT="${PORT:-17891}"
[[ "$HOST" =~ ^[0-9.]+$ && "$PORT" =~ ^[1-9][0-9]{0,4}$ && "$PORT" -le 65535 ]] || {
  echo 'HOST must be an IPv4 bind address and PORT must be in 1..65535.' >&2
  exit 2
}
for tool in node socat unshare setsid ip; do command -v "$tool" >/dev/null; done
bridge_dir=$(mktemp -d /dev/shm/piwork-panels-review.XXXXXX)
export PIWORK_PREVIEW_SOCKET="$bridge_dir/review.sock"
isolated_pid= bridge_pid=
cleanup() {
  trap - EXIT TERM INT
  if [[ -n "$bridge_pid" ]]; then kill -TERM -- "-$bridge_pid" 2>/dev/null || true; fi
  if [[ -n "$isolated_pid" ]]; then kill -TERM -- "-$isolated_pid" 2>/dev/null || true; fi
  if [[ -n "$bridge_pid" ]]; then wait "$bridge_pid" 2>/dev/null || true; fi
  if [[ -n "$isolated_pid" ]]; then wait "$isolated_pid" 2>/dev/null || true; fi
  rm -rf -- "$bridge_dir"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
setsid unshare -Urnm bash -ec '
  mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp
  ip link set lo up
  export TMPDIR=/tmp
  exec node apps/desktop-webui/test/work-chrome-hosts.mjs --preview-panels-feedback
' &
isolated_pid=$!
for ((i = 0; i < 150; i++)); do
  if [[ -S "$PIWORK_PREVIEW_SOCKET" ]]; then break; fi
  if ! kill -0 "$isolated_pid" 2>/dev/null; then wait "$isolated_pid"; exit 1; fi
  sleep 0.1
done
[[ -S "$PIWORK_PREVIEW_SOCKET" ]] || { echo 'Synthetic review did not open its socket.' >&2; exit 1; }
setsid socat "TCP4-LISTEN:$PORT,bind=$HOST,reuseaddr,fork" "UNIX-CONNECT:$PIWORK_PREVIEW_SOCKET" &
bridge_pid=$!
wait -n "$isolated_pid" "$bridge_pid"
