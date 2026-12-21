import app.phonelink.client.OemProfile;

public class OemProfileTest {
    public static void main(String[] args) {
        assertVendor("Xiaomi", "Redmi", OemProfile.Vendor.XIAOMI);
        assertVendor("Xiaomi", "POCO", OemProfile.Vendor.XIAOMI);
        assertVendor("blackshark", "blackshark", OemProfile.Vendor.XIAOMI);
        assertVendor("HUAWEI", "HUAWEI", OemProfile.Vendor.HUAWEI);
        // Older Honor devices report manufacturer=HUAWEI, brand=HONOR
        assertVendor("HUAWEI", "HONOR", OemProfile.Vendor.HONOR);
        assertVendor("HONOR", "HONOR", OemProfile.Vendor.HONOR);
        assertVendor("OPPO", "OPPO", OemProfile.Vendor.OPPO);
        assertVendor("realme", "realme", OemProfile.Vendor.OPPO);
        assertVendor("OnePlus", "OnePlus", OemProfile.Vendor.OPPO);
        assertVendor("vivo", "vivo", OemProfile.Vendor.VIVO);
        assertVendor("vivo", "iQOO", OemProfile.Vendor.VIVO);
        assertVendor("samsung", "samsung", OemProfile.Vendor.SAMSUNG);
        assertVendor("Meizu", "Meizu", OemProfile.Vendor.MEIZU);
        assertVendor("Google", "google", OemProfile.Vendor.GENERIC);
        assertVendor("motorola", "motorola", OemProfile.Vendor.GENERIC);
        assertVendor(null, null, OemProfile.Vendor.GENERIC);

        for (OemProfile.Vendor v : OemProfile.Vendor.values()) {
            OemProfile p = OemProfile.forVendor(v);
            if (p.displayName == null || p.displayName.isEmpty()
                || p.guideTitle == null || p.guideTitle.isEmpty()
                || p.batteryButtonText == null || p.batteryButtonText.isEmpty()
                || p.autoStartButtonText == null || p.autoStartButtonText.isEmpty()
                || p.popupButtonText == null || p.popupButtonText.isEmpty()
                || p.fullScreenButtonText == null || p.fullScreenButtonText.isEmpty()) {
                throw new AssertionError("Incomplete OemProfile for vendor " + v);
            }
        }

        System.out.println("OemProfileTest PASSED (" + OemProfile.Vendor.values().length + " vendors)");
    }

    private static void assertVendor(String manufacturer, String brand, OemProfile.Vendor expected) {
        OemProfile.Vendor actual = OemProfile.detectVendor(manufacturer, brand);
        if (actual != expected) {
            throw new AssertionError(
                "detectVendor(" + manufacturer + ", " + brand + ") expected " + expected + " but got " + actual
            );
        }
    }
}
