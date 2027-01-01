#!/system/bin/sh
echo 0 > /sys/class/power_supply/battery/input_suspend 2>/dev/null
rm -rf /data/adb/modules/charge_guard/runtime 2>/dev/null
exit 0
