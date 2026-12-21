package app.phonelink.client;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

import java.util.concurrent.TimeUnit;

/**
 * Periodic system JobScheduler watchdog (15-minute minimum interval on Android).
 * Acts as a zero-dependency safety net to revive KeepAliveService if an aggressive OEM ROM
 * terminates the process and drops START_STICKY / AlarmManager timers.
 */
public class KeepAliveWatchdogJob extends JobService {
    private static final int JOB_ID = 1003;
    private static final long PERIOD_MS = TimeUnit.MINUTES.toMillis(15);

    static void schedule(Context ctx) {
        JobScheduler scheduler = ctx.getSystemService(JobScheduler.class);
        if (scheduler == null) return;
        JobInfo existing = scheduler.getPendingJob(JOB_ID);
        if (existing != null) return;
        try {
            JobInfo info = new JobInfo.Builder(JOB_ID, new ComponentName(ctx, KeepAliveWatchdogJob.class))
                .setPeriodic(PERIOD_MS)
                .setPersisted(true)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_NONE)
                .build();
            scheduler.schedule(info);
        } catch (Exception ignored) {
        }
    }

    static void cancel(Context ctx) {
        JobScheduler scheduler = ctx.getSystemService(JobScheduler.class);
        if (scheduler == null) return;
        try {
            scheduler.cancel(JOB_ID);
        } catch (Exception ignored) {
        }
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        ClientConfig cfg = ClientConfig.load(this);
        if (!cfg.keepAliveEnabled || !cfg.isReady()) {
            cancel(this);
            return false;
        }
        if (!KeepAliveService.isRunning()) {
            try {
                KeepAliveService.start(this);
            } catch (Exception ignored) {
                // On Android 12+, background FGS launch requires battery optimization exemption.
            }
        }
        return false;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }
}
