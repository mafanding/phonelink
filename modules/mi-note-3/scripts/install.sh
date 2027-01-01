#!/usr/bin/env bash
# Install PhoneLink Magisk modules on a connected Mi Note 3 (jason).
#
# Usage:
#   ./install.sh <serial|-> [all|charge_guard|phonelink_audio_route|phonelink_autoboot ...]
#
# Passing "-" picks the first authorised adb device. Module sources live next
# to this script under modules/mi-note-3/<module-id>/.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODEL_DIR="$(cd "$HERE/.." && pwd)"
SCRIPTS_DIR="$HERE"

SERIAL="${1:-}"
[ $# -gt 0 ] && shift || true
if [ -z "$SERIAL" ] || [ "$SERIAL" = "-" ]; then
  SERIAL="$(adb devices | awk 'NR>1 && $2 == "device" { print $1; exit }')"
fi
[ -n "$SERIAL" ] || { echo "no authorised adb device found" >&2; exit 1; }
ADB=(adb -s "$SERIAL")

if [ "$("${ADB[@]}" shell 'su -c id -u' 2>/dev/null | tr -d '\r\n')" != "0" ]; then
  echo "root was denied on $SERIAL (grant Magisk superuser to Shell)" >&2
  exit 1
fi

MODULES=("$@")
if [ ${#MODULES[@]} -eq 0 ] || [ "${MODULES[0]}" = "all" ]; then
  MODULES=(charge_guard phonelink_audio_route phonelink_autoboot)
fi

TMP=/data/local/tmp/phonelink-tools
"${ADB[@]}" shell "rm -rf $TMP && mkdir -p $TMP" >/dev/null
"${ADB[@]}" push "$SCRIPTS_DIR/device-install-module.sh" "$TMP/device-install-module.sh" >/dev/null
"${ADB[@]}" push "$SCRIPTS_DIR/device-install-autoboot.sh" "$TMP/device-install-autoboot.sh" >/dev/null
"${ADB[@]}" shell "chmod 755 $TMP/*.sh" >/dev/null

for id in "${MODULES[@]}"; do
  src="$MODEL_DIR/$id"
  [ -d "$src" ] || { echo "unknown module: $id" >&2; exit 2; }
  echo "== $id =="
  stage="$TMP/stage-$id"
  "${ADB[@]}" shell "rm -rf $stage" >/dev/null
  "${ADB[@]}" push "$src/." "$stage/" >/dev/null
  "${ADB[@]}" shell "su -c 'sh $TMP/device-install-module.sh $id $stage'"
  if [ "$id" = "phonelink_autoboot" ]; then
    "${ADB[@]}" push "$src/files/phonelink_autoboot.rc" "$TMP/phonelink_autoboot.rc" >/dev/null
    "${ADB[@]}" shell "su -c 'sh $TMP/device-install-autoboot.sh $TMP/phonelink_autoboot.rc'"
  fi
done

"${ADB[@]}" shell "rm -rf $TMP" >/dev/null
echo "Done. Reboot to activate module changes: adb -s $SERIAL reboot"
