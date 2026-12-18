package app.phonelink.host;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** System boot/update or shell-only activation; no business parameters accepted. */
public final class HostStartReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        String action=intent.getAction();
        if(Intent.ACTION_BOOT_COMPLETED.equals(action)||Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)||"app.phonelink.host.ACTIVATE".equals(action))
            context.startForegroundService(new Intent(context,HostService.class));
    }
}
