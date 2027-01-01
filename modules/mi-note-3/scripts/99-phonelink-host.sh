#!/system/bin/sh
# PhoneLink host APK: re-arm privileged instrumentation after each boot.
# Host instrumentation requires shell-level DUMP permission, so it is launched
# from Magisk's service.d stage as uid 2000 (shell).
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 2; done
sleep 20
mkdir -p /data/local/tmp
cp /data/adb/phonelink/activate-host.sh /data/local/tmp/activate-host.sh 2>/dev/null || true
chmod 755 /data/local/tmp/activate-host.sh
{
  echo "=== $(date) PhoneLink host activate ==="
  /debug_ramdisk/su 2000 -c "sh /data/local/tmp/activate-host.sh"
} >> /data/local/tmp/phonelink-activate.log 2>&1
