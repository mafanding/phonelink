package app.phonelink.client;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        ClientConfig cfg = ClientConfig.load(context);
        if (cfg.isReady() && cfg.keepAliveEnabled) {
            KeepAliveWatchdogJob.schedule(context);
            try {
                KeepAliveService.start(context);
            } catch (Exception ignored) {
            }
        }
    }
}
