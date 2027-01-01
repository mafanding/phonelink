#!/system/bin/sh
MODDIR=${0%/*}
CONF="$MODDIR/charge_guard.conf"
LOG="$MODDIR/charge_guard.log"
BAT=/sys/class/power_supply/battery
NODE="$BAT/input_suspend"
CAP="$BAT/capacity"
USB=/sys/class/power_supply/usb

STOP_LEVEL=95
RESUME_LEVEL=80
POLL_INTERVAL=10
[ -f "$CONF" ] && . "$CONF"

mkdir -p "$MODDIR/runtime" 2>/dev/null
exec 9>"$MODDIR/runtime/service.lock" || exit 0
flock -n 0 <&9 || exit 0

log() {
  ts=$(date '+%Y-%m-%d %H:%M:%S' 2>/dev/null)
  echo "$ts $*" >> "$LOG" 2>/dev/null
  size=$(wc -c < "$LOG" 2>/dev/null || echo 0)
  if [ "$size" -gt 65536 ]; then
    tail -n 200 "$LOG" > "$LOG.tmp" 2>/dev/null && mv -f "$LOG.tmp" "$LOG" 2>/dev/null
  fi
}

read_int() {
  v=$(cat "$1" 2>/dev/null | tr -d '[:space:]')
  case "$v" in ''|*[!0-9-]*) echo -1 ;; *) echo "$v" ;; esac
}

is_plugged() {
  for f in "$USB/present" "$USB/online" /sys/class/power_supply/ac/online /sys/class/power_supply/dc/online; do
    if [ -r "$f" ]; then
      [ "$(read_int "$f")" = "1" ] && return 0
    fi
  done
  st=$(cat "$BAT/status" 2>/dev/null)
  [ "$st" = "Charging" ] || [ "$st" = "Full" ] || [ "$st" = "Not charging" ]
}

restore() {
  [ -w "$NODE" ] && echo 0 > "$NODE" 2>/dev/null
  log "service stop: input_suspend=0"
}
trap 'restore; exit 0' TERM INT HUP
trap 'echo 0 > "$NODE" 2>/dev/null' EXIT

if [ ! -w "$NODE" ]; then
  log "error: $NODE not writable; exit"
  exit 0
fi

log "started: stop>=$STOP_LEVEL% resume<=$RESUME_LEVEL% poll=${POLL_INTERVAL}s"

while :; do
  if [ -e "$MODDIR/disable" ] || [ -e "$MODDIR/remove" ]; then
    restore
    exit 0
  fi
  if is_plugged; then
    cap=$(read_int "$CAP")
    suspend=$(read_int "$NODE")
    if [ "$cap" -ge "$STOP_LEVEL" ] && [ "$suspend" != "1" ]; then
      echo 1 > "$NODE" 2>/dev/null
      log "cap=${cap}% >= ${STOP_LEVEL}% : stop charging (input_suspend=1)"
    elif [ "$cap" -le "$RESUME_LEVEL" ] && [ "$suspend" = "1" ]; then
      echo 0 > "$NODE" 2>/dev/null
      log "cap=${cap}% <= ${RESUME_LEVEL}% : resume charging (input_suspend=0)"
    fi
  else
    if [ "$(read_int "$NODE")" = "1" ]; then
      echo 0 > "$NODE" 2>/dev/null
      log "unplugged: reset input_suspend=0"
    fi
  fi
  sleep "$POLL_INTERVAL"
done
