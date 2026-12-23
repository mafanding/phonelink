#!/system/bin/sh
# Lifecycle only; no business parameters. Instrumentation runs in a zygote child.
pm grant app.phonelink.host android.permission.POST_NOTIFICATIONS 2>/dev/null || true
pm grant app.phonelink.host android.permission.READ_PHONE_STATE 2>/dev/null || true
pm grant app.phonelink.host android.permission.READ_CALL_LOG 2>/dev/null || true
pm grant app.phonelink.host android.permission.SEND_SMS 2>/dev/null || true
dumpsys deviceidle whitelist +app.phonelink.host >/dev/null 2>&1 || true
appops set app.phonelink.host RUN_ANY_IN_BACKGROUND allow 2>/dev/null || true
appops set app.phonelink.host MANAGE_ONGOING_CALLS allow 2>/dev/null || true
if content call --uri content://app.phonelink.host.bridge --method status 2>/dev/null | grep -q activated=true; then
  exit 0
fi
am startservice -n app.phonelink.host/.PrivilegeAnchor
nohup am instrument --no-restart -w app.phonelink.host/.HostInstrumentation </dev/null >>/data/local/tmp/phonelink-host.log 2>&1 &
