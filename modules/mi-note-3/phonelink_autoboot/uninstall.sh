#!/system/bin/sh
# Clean up the real /system hook installed by the PhoneLink autoboot module.
# Executed by Magisk when the module is removed.
mount -o rw,remount / 2>/dev/null || mount -o rw,remount /system 2>/dev/null
rm -f /system/etc/init/phonelink_autoboot.rc
rm -f /system/bin/phonelink-autoboot-check
sync
mount -o ro,remount / 2>/dev/null || mount -o ro,remount /system 2>/dev/null
exit 0
