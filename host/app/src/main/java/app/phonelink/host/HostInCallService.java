package app.phonelink.host;

import android.os.Handler;
import android.os.Looper;
import android.telecom.Call;
import android.telecom.InCallService;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Non-UI InCallService bound by Telecom to send network DTMF tones during a cellular call. */
public final class HostInCallService extends InCallService {
    private static volatile HostInCallService instance;
    private final List<Call> calls = new CopyOnWriteArrayList<>();
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override public void onCreate() {
        super.onCreate();
        instance = this;
    }

    @Override public void onDestroy() {
        if (instance == this) instance = null;
        calls.clear();
        super.onDestroy();
    }

    @Override public void onCallAdded(Call call) {
        if (call != null && !calls.contains(call)) calls.add(call);
    }

    @Override public void onCallRemoved(Call call) {
        calls.remove(call);
    }

    static String incomingNumber() {
        HostInCallService service = instance;
        if (service == null) return "";
        for (Call call : service.calls) {
            int state = call.getState();
            if (state == Call.STATE_DISCONNECTED || state == Call.STATE_DISCONNECTING) continue;
            try {
                Call.Details details = call.getDetails();
                if (details == null || details.getCallDirection() != Call.Details.DIRECTION_INCOMING) continue;
                android.net.Uri handle = details.getHandle();
                if (handle == null) continue;
                String number = "tel".equals(handle.getScheme()) ? handle.getSchemeSpecificPart() : handle.toString();
                if (number != null && !number.trim().isEmpty()) return number.trim();
            } catch (Exception ignored) {
            }
        }
        return "";
    }

    static boolean playDtmf(String digit) {
        HostInCallService service = instance;
        if (service == null || digit == null || !digit.matches("[0-9A-Da-d*#]")) return false;
        Call target = null;
        for (Call call : service.calls) {
            if (call.getState() == Call.STATE_ACTIVE) { target = call; break; }
        }
        if (target == null) {
            for (Call call : service.calls) {
                int state = call.getState();
                if (state != Call.STATE_DISCONNECTED && state != Call.STATE_DISCONNECTING) { target = call; break; }
            }
        }
        if (target == null) return false;
        final Call call = target;
        final char tone = Character.toUpperCase(digit.charAt(0));
        service.main.post(() -> {
            try {
                call.playDtmfTone(tone);
                service.main.postDelayed(() -> {
                    try { call.stopDtmfTone(); } catch (Exception ignored) {}
                }, 200);
            } catch (Exception ignored) {}
        });
        return true;
    }
}
