#!/system/bin/sh
# Device-side helper: install one Magisk module directory from a staging path.
# Usage: sh phonelink-install-module.sh <module-id> <stage-dir>
set -e
ID="$1"
STAGE="$2"
[ -n "$ID" ] && [ -d "$STAGE" ] || { echo "usage: $0 <module-id> <stage-dir>" >&2; exit 2; }
DST="/data/adb/modules/$ID"
mkdir -p /data/adb/modules
rm -rf "$DST"
mkdir -p "$DST"
cp -a "$STAGE/." "$DST/"
rm -rf "$STAGE"
find "$DST" -type d -exec chmod 755 {} +
find "$DST" -type f -exec chmod 644 {} +
[ -f "$DST/service.sh" ] && chmod 755 "$DST/service.sh"
[ -f "$DST/uninstall.sh" ] && chmod 755 "$DST/uninstall.sh"
[ -d "$DST/runtime" ] || mkdir -p "$DST/runtime"
chown -R root:root "$DST"
restorecon -RF "$DST" 2>/dev/null || true
echo "[phonelink] installed module $ID -> $DST"
