package app.phonelink.client;

import android.app.ActivityManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import java.util.ArrayList;
import java.util.List;

final class OemKeepAliveHelper {
    private static final String POWERKEEPER_PACKAGE = "com.miui.powerkeeper";
    private static final String POWERKEEPER_POLICY_ACTIVITY = "com.miui.powerkeeper.ui.HiddenAppsConfigActivity";
    private static final String MILLET_NO_RESTRICT_APP = "MILLET_NO_RESTRICT_APP";

    private OemKeepAliveHelper() {
    }

    static OemProfile currentProfile() {
        return OemProfile.forDevice(Build.MANUFACTURER, Build.BRAND);
    }

    static boolean isBatteryUnrestricted(Context ctx) {
        OemProfile profile = currentProfile();
        if (profile.vendor == OemProfile.Vendor.XIAOMI) {
            try {
                String list = Settings.System.getString(ctx.getContentResolver(), MILLET_NO_RESTRICT_APP);
                if (list != null) {
                    String pkg = ctx.getPackageName();
                    for (String item : list.split(",")) {
                        if (pkg.equals(item.trim())) return true;
                    }
                    return false;
                }
            } catch (SecurityException ignored) {
            }
        }
        PowerManager pm = ctx.getSystemService(PowerManager.class);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }

    static boolean isBackgroundRestricted(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return false;
        ActivityManager am = ctx.getSystemService(ActivityManager.class);
        return am != null && am.isBackgroundRestricted();
    }

    static boolean areNotificationsEnabled(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        return nm == null || nm.areNotificationsEnabled();
    }

    static boolean canUseFullScreenIntent(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        return nm == null || nm.canUseFullScreenIntent();
    }

    static boolean canDrawOverlays(Context ctx) {
        return Settings.canDrawOverlays(ctx);
    }

    static boolean openBatteryOptimization(Context ctx) {
        OemProfile profile = currentProfile();
        List<Intent> candidates = new ArrayList<>();

        if (profile.vendor == OemProfile.Vendor.XIAOMI) {
            Intent miui = new Intent();
            miui.setComponent(new ComponentName(POWERKEEPER_PACKAGE, POWERKEEPER_POLICY_ACTIVITY));
            miui.putExtra("package_name", ctx.getPackageName());
            miui.putExtra("package_label", ctx.getApplicationInfo().loadLabel(ctx.getPackageManager()).toString());
            candidates.add(miui);
        }

        // Standard Android direct whitelist dialog works across nearly all OEMs (Huawei/Honor/OPPO/vivo/Samsung/Pixel)
        Intent direct = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
        direct.setData(Uri.parse("package:" + ctx.getPackageName()));
        candidates.add(direct);

        if (profile.vendor == OemProfile.Vendor.OPPO) {
            candidates.add(componentIntent("com.oplus.battery", "com.oplus.powermanager.fuelgaue.PowerUsageModelActivity"));
            candidates.add(componentIntent("com.coloros.oppoguardelf", "com.coloros.powermanager.fuelgaue.PowerUsageModelActivity"));
        } else if (profile.vendor == OemProfile.Vendor.VIVO) {
            candidates.add(componentIntent("com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"));
        } else if (profile.vendor == OemProfile.Vendor.SAMSUNG) {
            candidates.add(componentIntent("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"));
            candidates.add(componentIntent("com.samsung.android.sm", "com.samsung.android.sm.battery.ui.BatteryActivity"));
        }

        candidates.add(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
        return launchFirst(ctx, candidates);
    }

    static boolean openAutoStartOrBackgroundSettings(Context ctx) {
        OemProfile profile = currentProfile();
        List<Intent> candidates = new ArrayList<>();

        switch (profile.vendor) {
            case XIAOMI:
                candidates.add(componentIntent("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"));
                break;
            case HUAWEI:
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"));
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"));
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"));
                break;
            case HONOR:
                candidates.add(componentIntent("com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity"));
                candidates.add(componentIntent("com.hihonor.systemmanager", "com.hihonor.systemmanager.appcontrol.activity.StartupAppControlActivity"));
                candidates.add(componentIntent("com.hihonor.systemmanager", "com.hihonor.systemmanager.optimize.process.ProtectActivity"));
                candidates.add(componentIntent("com.hihonor.systemmanager", "com.hihonor.systemmanager.optimize.bootstart.BootStartActivity"));
                // Older Honor ROMs still ship Huawei systemmanager
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"));
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"));
                break;
            case OPPO:
                candidates.add(componentIntent("com.oplus.safecenter", "com.oplus.safecenter.startupapp.StartupAppListActivity"));
                candidates.add(componentIntent("com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"));
                candidates.add(componentIntent("com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"));
                candidates.add(componentIntent("com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"));
                candidates.add(componentIntent("com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"));
                break;
            case VIVO:
                candidates.add(componentIntent("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"));
                candidates.add(componentIntent("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"));
                candidates.add(componentIntent("com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"));
                break;
            case SAMSUNG:
                candidates.add(componentIntent("com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"));
                candidates.add(componentIntent("com.samsung.android.lool", "com.samsung.android.sm.battery.ui.BatteryActivity"));
                candidates.add(componentIntent("com.samsung.android.sm", "com.samsung.android.sm.battery.ui.BatteryActivity"));
                break;
            case MEIZU: {
                Intent meizu = new Intent("com.meizu.safe.security.SHOW_APPSEC");
                meizu.addCategory(Intent.CATEGORY_DEFAULT);
                meizu.putExtra("packageName", ctx.getPackageName());
                candidates.add(meizu);
                candidates.add(componentIntent("com.meizu.safe", "com.meizu.safe.permission.SmartBGActivity"));
                break;
            }
            case GENERIC:
            default:
                break;
        }

        if (launchFirst(ctx, candidates)) {
            return true;
        }
        openAppDetails(ctx);
        return false;
    }

    static boolean openLockscreenOrPopupPermissions(Context ctx) {
        OemProfile profile = currentProfile();
        List<Intent> candidates = new ArrayList<>();

        switch (profile.vendor) {
            case XIAOMI: {
                Intent miui = new Intent("miui.intent.action.APP_PERM_EDITOR");
                miui.setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity");
                miui.putExtra("extra_pkgname", ctx.getPackageName());
                candidates.add(miui);
                break;
            }
            case HUAWEI:
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.addviewmonitor.AddViewMonitorActivity"));
                break;
            case HONOR:
                candidates.add(componentIntent("com.hihonor.systemmanager", "com.hihonor.systemmanager.addviewmonitor.AddViewMonitorActivity"));
                candidates.add(componentIntent("com.huawei.systemmanager", "com.huawei.systemmanager.addviewmonitor.AddViewMonitorActivity"));
                break;
            case OPPO:
                candidates.add(componentIntent("com.oplus.safecenter", "com.oplus.safecenter.permission.floatwindow.FloatWindowListActivity"));
                candidates.add(componentIntent("com.coloros.safecenter", "com.coloros.safecenter.permission.floatwindow.FloatWindowListActivity"));
                break;
            case VIVO: {
                Intent vivoPerm = componentIntent("com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.SoftPermissionDetailActivity");
                vivoPerm.putExtra("packagename", ctx.getPackageName());
                candidates.add(vivoPerm);
                Intent iqooPerm = componentIntent("com.iqoo.secure", "com.iqoo.secure.safeguard.SoftPermissionDetailActivity");
                iqooPerm.putExtra("packagename", ctx.getPackageName());
                candidates.add(iqooPerm);
                break;
            }
            case MEIZU: {
                Intent meizu = new Intent("com.meizu.safe.security.SHOW_APPSEC");
                meizu.addCategory(Intent.CATEGORY_DEFAULT);
                meizu.putExtra("packageName", ctx.getPackageName());
                candidates.add(meizu);
                break;
            }
            case SAMSUNG:
            case GENERIC:
            default:
                break;
        }

        Intent overlay = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
        overlay.setData(Uri.parse("package:" + ctx.getPackageName()));
        candidates.add(overlay);

        if (launchFirst(ctx, candidates)) {
            return true;
        }
        openAppDetails(ctx);
        return false;
    }

    static void openFullScreenIntentSettings(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            Intent i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
            i.setData(Uri.parse("package:" + ctx.getPackageName()));
            if (tryStart(ctx, i)) return;
        }
        Intent ch = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
        ch.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        ch.putExtra(Settings.EXTRA_CHANNEL_ID, NotificationHelper.CHANNEL_INCOMING_CALL);
        if (tryStart(ctx, ch)) return;
        openAppNotificationSettings(ctx);
    }

    static void openAppNotificationSettings(Context ctx) {
        Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
        i.putExtra(Settings.EXTRA_APP_PACKAGE, ctx.getPackageName());
        if (tryStart(ctx, i)) return;
        openAppDetails(ctx);
    }

    static void openAppDetails(Context ctx) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
        i.setData(Uri.parse("package:" + ctx.getPackageName()));
        tryStart(ctx, i);
    }

    private static Intent componentIntent(String pkg, String cls) {
        Intent i = new Intent();
        i.setComponent(new ComponentName(pkg, cls));
        return i;
    }

    private static boolean launchFirst(Context ctx, List<Intent> candidates) {
        PackageManager pm = ctx.getPackageManager();
        for (Intent intent : candidates) {
            if (intent == null) continue;
            if (!isResolvable(pm, intent)) continue;
            if (tryStart(ctx, intent)) return true;
        }
        return false;
    }

    private static boolean isResolvable(PackageManager pm, Intent intent) {
        try {
            List<ResolveInfo> list = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
            return list != null && !list.isEmpty();
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean tryStart(Context ctx, Intent intent) {
        try {
            ctx.startActivity(intent);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }
}
