#!/usr/bin/env bash
# Provision a fresh Mi Note 3 (jason) as a PhoneLink host device.
#
# Usage:
#   SERIAL=<device-serial> \
#   HOST_ID=line-1 \
#   HOST_ORIGIN=https://<your-domain> \
#   HOST_TOKEN=<host token from server config.yaml> \
#   ./provision.sh
#
# Optional env:
#   HOST_APK=/path/to/app-debug.apk   (defaults to host/app/build/outputs/apk/debug/app-debug.apk)
#   REBOOT=1                          (reboot after provisioning)
#
# Secrets (host token / origin) are only written to a local mktemp file with
# mode 600 and pushed to the app's private shared_prefs; they are never stored
# in this repo.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODEL_DIR="$(cd "$HERE/.." && pwd)"
REPO_ROOT="$(cd "$HERE/../../.." && pwd)"

SERIAL="${SERIAL:-}"
HOST_ID="${HOST_ID:-}"
HOST_ORIGIN="${HOST_ORIGIN:-}"
HOST_TOKEN="${HOST_TOKEN:-}"
HOST_APK="${HOST_APK:-$REPO_ROOT/host/app/build/outputs/apk/debug/app-debug.apk}"

[ -n "$SERIAL" ] || { echo "SERIAL is required" >&2; exit 2; }
[ -n "$HOST_ID" ] || { echo "HOST_ID is required" >&2; exit 2; }
[ -n "$HOST_ORIGIN" ] || { echo "HOST_ORIGIN is required" >&2; exit 2; }
[ -n "$HOST_TOKEN" ] || { echo "HOST_TOKEN is required" >&2; exit 2; }

ADB=(adb -s "$SERIAL")
if [ "$("${ADB[@]}" shell 'su -c id -u' 2>/dev/null | tr -d '\r\n')" != "0" ]; then
  echo "root was denied on $SERIAL (grant Magisk superuser to Shell)" >&2
  exit 1
fi

echo "== 1/6 install Magisk modules =="
"$HERE/install.sh" "$SERIAL" all

echo "== 2/6 install host APK =="
if [ -f "$HOST_APK" ]; then
  "${ADB[@]}" install -r "$HOST_APK" >/dev/null
else
  echo "skip: host APK not found at $HOST_APK" >&2
fi

echo "== 3/6 install host activation boot hook =="
ACTIVATE="$REPO_ROOT/scripts/activate-host.sh"
[ -f "$ACTIVATE" ] || { echo "missing $ACTIVATE" >&2; exit 1; }
"${ADB[@]}" push "$ACTIVATE" /data/local/tmp/phonelink-activate-host.sh >/dev/null
"${ADB[@]}" push "$HERE/99-phonelink-host.sh" /data/local/tmp/99-phonelink-host.sh >/dev/null
"${ADB[@]}" shell "su -c '
set -e
mkdir -p /data/adb/phonelink /data/adb/service.d
cp /data/local/tmp/phonelink-activate-host.sh /data/adb/phonelink/activate-host.sh
cp /data/local/tmp/99-phonelink-host.sh /data/adb/service.d/99-phonelink-host.sh
chmod 755 /data/adb/phonelink/activate-host.sh /data/adb/service.d/99-phonelink-host.sh
chown root:root /data/adb/phonelink/activate-host.sh /data/adb/service.d/99-phonelink-host.sh
restorecon -R /data/adb/phonelink /data/adb/service.d 2>/dev/null || true
rm -f /data/local/tmp/phonelink-activate-host.sh /data/local/tmp/99-phonelink-host.sh
'"

echo "== 4/6 write host connection prefs =="
TMP_XML="$(mktemp)"
trap 'rm -f "$TMP_XML"' EXIT
umask 077
python3 - "$TMP_XML" "$HOST_ORIGIN" "$HOST_ID" "$HOST_TOKEN" <<'PY'
import sys, xml.sax.saxutils as sx
out, origin, host_id, token = sys.argv[1:5]
q = lambda v: sx.escape(v, {'"': '&quot;'})
with open(out, 'w', encoding='utf-8') as f:
    f.write("<?xml version='1.0' encoding='utf-8' standalone='yes' ?>\n<map>\n")
    f.write(f'    <string name="origin">{q(origin)}</string>\n')
    f.write(f'    <string name="hostId">{q(host_id)}</string>\n')
    f.write(f'    <string name="token">{q(token)}</string>\n')
    f.write("</map>\n")
PY
chmod 644 "$TMP_XML"
"${ADB[@]}" shell 'am force-stop app.phonelink.host 2>/dev/null || true'
"${ADB[@]}" push "$TMP_XML" /data/local/tmp/phonelink-host.xml >/dev/null
"${ADB[@]}" shell 'run-as app.phonelink.host sh -c "mkdir -p shared_prefs && cp /data/local/tmp/phonelink-host.xml shared_prefs/host.xml && chmod 600 shared_prefs/host.xml"'
"${ADB[@]}" shell 'rm -f /data/local/tmp/phonelink-host.xml'

echo "== 5/6 grant runtime permissions & device prep =="
"${ADB[@]}" shell 'pm grant app.phonelink.host android.permission.POST_NOTIFICATIONS'
"${ADB[@]}" shell 'pm grant app.phonelink.host android.permission.READ_PHONE_STATE'
"${ADB[@]}" shell 'pm grant app.phonelink.host android.permission.READ_CALL_LOG'
"${ADB[@]}" shell 'pm grant app.phonelink.host android.permission.SEND_SMS'
"${ADB[@]}" shell "su -c 'locksettings set-disabled true; svc power stayon false'"

echo "== 6/6 done =="
echo "Device $SERIAL provisioned as hostId=$HOST_ID ($HOST_ORIGIN)."
if [ "${REBOOT:-0}" = "1" ]; then
  echo "Rebooting..."
  "${ADB[@]}" reboot
else
  echo "Reboot to activate modules: adb -s $SERIAL reboot"
fi
