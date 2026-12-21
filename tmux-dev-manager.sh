#!/usr/bin/env bash
set -euo pipefail

SESSION="phonelink-dev"
ROOT="$(cd "$(dirname "$0")" && pwd)"

cmd="${1:-status}"

case "$cmd" in
  start)
    if tmux has-session -t "$SESSION" 2>/dev/null; then
      echo "Session $SESSION already running"
      exit 0
    fi
    tmux new-session -d -s "$SESSION" -n server -c "$ROOT" "npm run dev:server"
    tmux new-window -t "$SESSION" -n web -c "$ROOT" "npm run dev"
    echo "Started tmux session $SESSION (windows: server, web)"
    ;;
  stop)
    tmux kill-session -t "$SESSION" 2>/dev/null || true
    echo "Stopped tmux session $SESSION"
    ;;
  restart)
    "$0" stop
    "$0" start
    ;;
  status)
    if tmux has-session -t "$SESSION" 2>/dev/null; then
      tmux list-windows -t "$SESSION"
    else
      echo "Session $SESSION is not running"
      exit 1
    fi
    ;;
  health)
    curl -fsS "http://127.0.0.1:${PHONELINK_PORT:-8080}/health" && echo
    ;;
  attach)
    exec tmux attach -t "$SESSION"
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status|health|attach}" >&2
    exit 2
    ;;
esac
