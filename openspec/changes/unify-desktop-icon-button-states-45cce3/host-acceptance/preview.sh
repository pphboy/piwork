#!/usr/bin/env bash
# Read-only synthetic Works gateway over a real embedded Core Desktop.
set -euo pipefail
: "${PORT:?PORT required}" "${HOST:?HOST required}"
repo=$(git rev-parse --show-toplevel)
dir=$(mktemp -d /dev/shm/piwork-preview-socket.XXXXXXXX)
socket="$dir/review.sock"
child= relay=
cleanup() {
  trap - EXIT INT TERM
  [[ -z "$relay" ]] || kill "$relay" 2>/dev/null || true
  [[ -z "$child" ]] || kill "$child" 2>/dev/null || true
  [[ -z "$relay" ]] || wait "$relay" 2>/dev/null || true
  [[ -z "$child" ]] || wait "$child" 2>/dev/null || true
  rm -rf -- "$dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cd "$repo"
PIWORK_PREVIEW_SOCKET="$socket" unshare -Urnm bash -ec 'mount -t tmpfs -o mode=1777,size=256m tmpfs /tmp; ip link set lo up; exec node apps/desktop-webui/test/work-chrome-hosts.mjs --preview-recent-works' &
child=$!
for ((i=0; i<200; i++)); do
  [[ -S "$socket" ]] && break
  kill -0 "$child" 2>/dev/null || { wait "$child"; exit 1; }
  sleep .1
done
[[ -S "$socket" ]] || { echo 'Preview socket timeout' >&2; exit 1; }
socat "TCP-LISTEN:${PORT},bind=${HOST},reuseaddr,fork" "UNIX-CONNECT:${socket}" &
relay=$!
echo "Synthetic read-only preview listening on ${HOST}:${PORT}"
wait -n "$child" "$relay"
