#!/system/bin/sh
# Device-side helper: install the charger-mode autoboot rc into real /system.
# Magisk 30.7+ does not load modules in charger mode, so this file must be
# written to the physical /system partition instead of a Magisk overlay.
# Usage: sh phonelink-install-autoboot.sh <rc-file>
set -e
SRC="$1"
[ -f "$SRC" ] || { echo "missing rc file: $SRC" >&2; exit 2; }
TARGET=/system/etc/init/phonelink_autoboot.rc
mount -o rw,remount / 2>/dev/null || mount -o rw,remount /system 2>/dev/null || {
  echo "cannot remount / read-write" >&2
  exit 1
}
cp "$SRC" "$TARGET"
chown root:root "$TARGET"
chmod 0644 "$TARGET"
chcon u:object_r:system_file:s0 "$TARGET" 2>/dev/null || restorecon "$TARGET" 2>/dev/null || true
rm -f /system/bin/phonelink-autoboot-check
sync
mount -o ro,remount / 2>/dev/null || mount -o ro,remount /system 2>/dev/null || true
echo "[phonelink] installed autoboot hook:"
ls -laZ "$TARGET"
echo "[phonelink] rc content:"
cat "$TARGET"
