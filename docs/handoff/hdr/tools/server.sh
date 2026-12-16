#!/usr/bin/env bash
# Starts / stops this agent's own NearEdit server (port 6701, private data dir), run from
# the snapshot of the repository in scratch. Only ever touches a process whose environment
# carries PORT=6701 and this scratch data dir.
S="$(cd "$(dirname "$0")/.." && pwd)"
PORT=6701
mine() { # pids of node processes started by this script
  for p in /proc/[0-9]*; do
    if tr '\0' '\n' < "$p/environ" 2>/dev/null | grep -qx "PORT=$PORT" &&
       tr '\0' '\n' < "$p/environ" 2>/dev/null | grep -qx "NEAREDIT_DATA_DIR=$S/data"; then
      echo "${p#/proc/}"
    fi
  done 2>/dev/null
}
case "${1:-}" in
  start)
    cd "$S/snapshot" || exit 1
    shift
    env PORT=$PORT NEAREDIT_DATA_DIR="$S/data" BROWSE_ROOTS="$S" HOST=127.0.0.1 \
        LLM_PROVIDER=none VISION_PROVIDER=none "$@" \
        nohup nice -n 10 node src/server.js >> "$S/logs/server.log" 2>&1 &
    sleep 1.5; curl -s -o /dev/null -w "server http %{http_code}\n" "http://127.0.0.1:$PORT/api/projects" ;;
  stop) for pid in $(mine); do kill "$pid" 2>/dev/null && echo "stopped $pid"; done ;;
  pids) mine ;;
  *) echo "usage: server.sh start [VAR=value ...] | stop | pids" ;;
esac
