package app.phonelink.client;

import java.util.Locale;

public final class OemProfile {
    public enum Vendor {
        XIAOMI,
        HUAWEI,
        HONOR,
        OPPO,
        VIVO,
        SAMSUNG,
        MEIZU,
        GENERIC
    }

    public final Vendor vendor;
    public final String displayName;
    public final String guideTitle;
    public final String guideSummary;
    public final String batteryLabel;
    public final String batteryButtonText;
    public final String autoStartButtonText;
    public final String popupButtonText;
    public final String fullScreenButtonText;
    public final String recentTaskHint;

    private OemProfile(
        Vendor vendor,
        String displayName,
        String guideTitle,
        String guideSummary,
        String batteryLabel,
        String batteryButtonText,
        String autoStartButtonText,
        String popupButtonText,
        String fullScreenButtonText,
        String recentTaskHint
    ) {
        this.vendor = vendor;
        this.displayName = displayName;
        this.guideTitle = guideTitle;
        this.guideSummary = guideSummary;
        this.batteryLabel = batteryLabel;
        this.batteryButtonText = batteryButtonText;
        this.autoStartButtonText = autoStartButtonText;
        this.popupButtonText = popupButtonText;
        this.fullScreenButtonText = fullScreenButtonText;
        this.recentTaskHint = recentTaskHint;
    }

    public static Vendor detectVendor(String manufacturer, String brand) {
        String m = normalize(manufacturer);
        String b = normalize(brand);
        String combined = m + " " + b;

        if (containsAny(combined, "xiaomi", "redmi", "poco", "blackshark")) {
            return Vendor.XIAOMI;
        }
        // Check Honor before Huawei because older Honor devices may report manufacturer=huawei, brand=honor
        if (containsAny(combined, "honor", "hihonor")) {
            return Vendor.HONOR;
        }
        if (containsAny(combined, "huawei")) {
            return Vendor.HUAWEI;
        }
        if (containsAny(combined, "oppo", "realme", "oneplus")) {
            return Vendor.OPPO;
        }
        if (containsAny(combined, "vivo", "iqoo")) {
            return Vendor.VIVO;
        }
        if (containsAny(combined, "samsung")) {
            return Vendor.SAMSUNG;
        }
        if (containsAny(combined, "meizu")) {
            return Vendor.MEIZU;
        }
        return Vendor.GENERIC;
    }

    public static OemProfile forDevice(String manufacturer, String brand) {
        return forVendor(detectVendor(manufacturer, brand));
    }

    public static OemProfile forVendor(Vendor vendor) {
        switch (vendor) {
            case XIAOMI:
                return new OemProfile(
                    Vendor.XIAOMI,
                    "小米 HyperOS / MIUI",
                    "小米 HyperOS / MIUI 必做 4 项",
                    "完成以下设置并在最近任务中锁定 PhoneLink，即可后台常驻并支持锁屏全屏来电：",
                    "小米省电无限制：",
                    "1. 省电策略设为「无限制」",
                    "2. 开启「自启动」",
                    "3. 开启「锁屏显示」与「后台弹出界面」",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在最近任务界面长按或下拉锁定 PhoneLink，避免一键清理关闭后台。"
                );
            case HUAWEI:
                return new OemProfile(
                    Vendor.HUAWEI,
                    "华为 HarmonyOS / EMUI",
                    "华为 HarmonyOS / EMUI 必做 4 项",
                    "完成以下设置并在最近任务下拉锁定 PhoneLink，即可后台常驻并支持锁屏全屏来电：",
                    "电池优化豁免：",
                    "1. 电池优化设为「不允许 / 无限制」",
                    "2. 应用启动管理改为「手动管理」并全开",
                    "3. 开启「悬浮窗 / 锁屏显示」权限",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在应用启动管理中关闭「自动管理」，打开允许自启动、关联启动与后台活动；最近任务下拉锁定。"
                );
            case HONOR:
                return new OemProfile(
                    Vendor.HONOR,
                    "荣耀 MagicOS",
                    "荣耀 MagicOS 必做 4 项",
                    "完成以下设置并在最近任务下拉锁定 PhoneLink，即可后台常驻并支持锁屏全屏来电：",
                    "电池优化豁免：",
                    "1. 电池优化设为「不允许 / 无限制」",
                    "2. 应用启动管理改为「手动管理」并全开",
                    "3. 开启「悬浮窗 / 锁屏显示」权限",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在应用启动管理中关闭「自动管理」，打开允许自启动、关联启动与后台活动；最近任务下拉锁定。"
                );
            case OPPO:
                return new OemProfile(
                    Vendor.OPPO,
                    "OPPO / 一加 / realme (ColorOS)",
                    "ColorOS / OxygenOS 必做 4 项",
                    "完成以下设置并在最近任务锁定 PhoneLink，即可后台常驻并支持锁屏全屏来电：",
                    "电池优化豁免：",
                    "1. 耗电管理设为「允许完全后台行为」",
                    "2. 开启「允许自启动」与后台运行",
                    "3. 开启「悬浮窗 / 后台弹出」权限",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在最近任务点击应用右上角菜单选择「锁定」，并在电池设置中关闭智能耗电保护。"
                );
            case VIVO:
                return new OemProfile(
                    Vendor.VIVO,
                    "vivo / iQOO (OriginOS / Funtouch)",
                    "OriginOS / Funtouch OS 必做 4 项",
                    "完成以下设置并在最近任务下拉锁定 PhoneLink，即可后台常驻并支持锁屏全屏来电：",
                    "电池优化豁免：",
                    "1. 耗电管理设为「允许后台高耗电」",
                    "2. 开启「自启动」权限",
                    "3. 开启「后台弹出界面」与「锁屏显示」",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在最近任务界面下拉锁定 PhoneLink，防止系统一键加速清理后台。"
                );
            case SAMSUNG:
                return new OemProfile(
                    Vendor.SAMSUNG,
                    "三星 One UI",
                    "三星 One UI 必做 4 项",
                    "完成以下设置以防止 One UI 自动休眠后台连接并确保锁屏全屏来电：",
                    "电池不受限制：",
                    "1. 电池用量设为「不受限制」",
                    "2. 加入「从不自动休眠的应用」",
                    "3. 允许「出现在顶部 / 悬浮窗」（建议）",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在「设置 → 电池 → 后台使用限制」中将 PhoneLink 加入「从不自动休眠的应用」。"
                );
            case MEIZU:
                return new OemProfile(
                    Vendor.MEIZU,
                    "魅族 Flyme",
                    "魅族 Flyme 必做 4 项",
                    "完成以下设置并在最近任务锁定 PhoneLink，即可后台常驻并支持锁屏全屏来电：",
                    "电池优化豁免：",
                    "1. 忽略电池优化（允许后台运行）",
                    "2. 后台管理设为「允许后台运行 / 自启动」",
                    "3. 开启「悬浮窗 / 锁屏显示」权限",
                    "4. 确认「全屏来电通知」权限",
                    "提示：在手机管家中允许后台运行，并在最近任务界面锁定 PhoneLink。"
                );
            case GENERIC:
            default:
                return new OemProfile(
                    Vendor.GENERIC,
                    "Android 通用",
                    "Android 后台保活与锁屏来电必做 4 项",
                    "完成以下系统设置，即可保持 WSS 后台常驻并支持锁屏全屏来电：",
                    "电池无限制：",
                    "1. 电池优化设为「不受限制 / 不优化」",
                    "2. 检查应用「后台使用与后台流量」",
                    "3. 允许「显示在其他应用上层」（建议）",
                    "4. 确认「全屏来电通知」权限",
                    "提示：若使用厂商定制系统，请在电池或自启动管理中放行 PhoneLink 并在最近任务中锁定。"
                );
        }
    }

    private static String normalize(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.US);
    }

    private static boolean containsAny(String haystack, String... needles) {
        for (String n : needles) {
            if (haystack.contains(n)) return true;
        }
        return false;
    }
}
