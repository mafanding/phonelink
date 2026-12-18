package app.phonelink.host;

import android.app.*;
import android.content.*;
import android.os.*;
import org.json.*;
import org.webrtc.audio.PhonePcm;
import okhttp3.*;

import java.util.concurrent.*;

/** Foreground owner of outbound WSS (/ws/host), native WebRTC and the local shell Binder. */
public final class HostService extends Service {
    static volatile String bridgeState = "特权进程未运行（插 USB 执行激活命令）", connection = "未连接", media = "未连接";
    static volatile boolean running;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService control = Executors.newSingleThreadExecutor();
    private final OkHttpClient http = new OkHttpClient.Builder().pingInterval(20, TimeUnit.SECONDS).build();
    private volatile IHostBridge bridge;
    private volatile WebSocket socket;
    private volatile HostRtc rtc;
    private boolean stopped, binding;
    private final Runnable checkBridge = new Runnable() {
        public void run() {
            if (stopped) return;
            bindBridge();
            main.postDelayed(this, 5000);
        }
    };
    private final HostCapture capture = new HostCapture(PhonePcm::capture, PhonePcm::clear);
    private final java.util.List<JSONObject> pendingIce = new java.util.ArrayList<>();
    private volatile long generation;
    private PowerManager.WakeLock wake;
    private android.database.sqlite.SQLiteDatabase journal;
    private IBinder boundBinder;
    private final IBinder.DeathRecipient bridgeDead = () -> {
        HostRtc value = rtc;
        if (value != null) value.stopCapture();
        main.post(() -> lostBridge("特权进程未运行（插 USB 执行激活命令）"));
    };
    private final IHostEvents events = new IHostEvents.Stub() {
        public void event(String value) {
            try {
                JSONObject event = new JSONObject(value);
                event.put("v", 2);
                if (event.optString("event").equals("call")) capture.state(event.getString("eventId"));
                send(event);
            } catch (JSONException error) {
                android.util.Log.e("PhoneLinkHost", "Invalid bridge event", error);
            }
        }

        public void pcm(byte[] value) {
            try {
                capture.capture(value);
            } catch (Exception error) {
                main.post(() -> retry(generation, error.getMessage()));
            }
        }

        public synchronized boolean markAttempt(String id) {
            if (id == null || !id.matches("[a-zA-Z0-9-]{1,100}")) throw new IllegalArgumentException("Invalid operation id");
            ContentValues values = new ContentValues();
            values.put("id", id);
            return journal.insertWithOnConflict("attempts", null, values, android.database.sqlite.SQLiteDatabase.CONFLICT_IGNORE) != -1;
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        journal = openOrCreateDatabase("attempts.db", MODE_PRIVATE, null);
        journal.execSQL("PRAGMA synchronous=FULL");
        journal.execSQL("CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY)");
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("host", "PhoneLink 托管", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        startForeground(
            1,
            new Notification.Builder(this, "host")
                .setOngoing(true)
                .setSmallIcon(android.R.drawable.stat_sys_phone_call)
                .setContentTitle("PhoneLink 托管正在运行")
                .setContentText("特权进程与网络状态可在应用中查看")
                .setContentIntent(open)
                .build()
        );
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "phonelink:host");
        wake.acquire();
        main.post(checkBridge);

        PhonePcm.output = value -> {
            IHostBridge target = bridge;
            if (target != null) {
                try {
                    target.pcm(value);
                } catch (RemoteException error) {
                    main.post(() -> lostBridge("音频 Binder 已断开"));
                }
            }
        };
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        bindBridge();
        return START_STICKY;
    }

    private void bindBridge() {
        if (stopped || binding || bridge != null) return;
        IBinder candidate = BridgeProvider.bridge;
        if (candidate == null || !candidate.isBinderAlive()) {
            bridgeState = "特权进程未运行（插 USB 执行激活命令）";
            return;
        }
        binding = true;
        bridgeState = "启动中";
        boundBinder = candidate;
        try {
            candidate.linkToDeath(bridgeDead, 0);
        } catch (RemoteException error) {
            lostBridge("特权进程已退出");
            return;
        }
        IHostBridge target = IHostBridge.Stub.asInterface(candidate);
        bridge = target;
        control.execute(() -> {
            try {
                target.initialize(events);
                main.post(() -> {
                    if (!stopped && boundBinder == candidate) {
                        binding = false;
                        bridgeState = "运行中（shell 权限）";
                        connect();
                    }
                });
            } catch (Exception error) {
                main.post(() -> lostBridge("初始化失败：" + error.getMessage()));
            }
        });
    }

    private void lostBridge(String reason) {
        if (boundBinder == null || !boundBinder.isBinderAlive()) reason = "特权进程未运行（插 USB 执行激活命令）";
        if (boundBinder != null) {
            try {
                boundBinder.unlinkToDeath(bridgeDead, 0);
            } catch (java.util.NoSuchElementException ignored) {}
        }
        boundBinder = null;
        bridge = null;
        binding = false;
        bridgeState = reason;
        disconnect();
    }

    private void connect() {
        if (stopped || bridge == null || socket != null) return;
        var settings = getSharedPreferences("host", MODE_PRIVATE);
        String origin = settings.getString("origin", BuildConfig.HOST_ORIGIN);
        String hostId = settings.getString("hostId", BuildConfig.HOST_ID);
        String token = settings.getString("token", BuildConfig.HOST_TOKEN);
        if (
            !origin.matches("https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?") ||
            !hostId.matches("[a-z0-9][a-z0-9_-]{0,31}") ||
            !token.matches("[a-f0-9]{64}")
        ) {
            connection = "请填写 HTTPS 服务地址、线路 hostId 和 64 位托管令牌";
            return;
        }
        long current = ++generation;
        connection = "连接中";
        socket = http.newWebSocket(
            new Request.Builder().url(origin.replaceFirst("^https:", "wss:") + "/ws/host").build(),
            new WebSocketListener() {
                @Override
                public void onOpen(WebSocket ws, Response response) {
                    if (current != generation) {
                        ws.cancel();
                        return;
                    }
                    ws.send(HostRtc.json("v", 2, "t", "auth", "hostId", hostId, "token", token).toString());
                }

                @Override
                public void onMessage(WebSocket ws, String text) {
                    if (current != generation) return;
                    if (text.length() > 1048576) {
                        ws.close(1009, "Message too large");
                        return;
                    }
                    main.post(() -> {
                        if (current == generation) message(text);
                    });
                }

                @Override
                public void onFailure(WebSocket ws, Throwable error, Response response) {
                    main.post(() -> retry(current, "连接失败：" + error.getMessage()));
                }

                @Override
                public void onClosed(WebSocket ws, int code, String reason) {
                    main.post(() -> retry(current, "连接中断：" + reason));
                }
            }
        );
    }

    private void retry(long current, String reason) {
        if (current != generation) return;
        disconnect();
        connection = reason;
        if (!stopped && bridge != null) main.postDelayed(this::connect, 3000);
    }

    private void disconnect() {
        generation++;
        pendingIce.clear();
        capture.reset();
        WebSocket old = socket;
        socket = null;
        if (old != null) old.cancel();
        HostRtc previous = rtc;
        rtc = null;
        if (previous != null) previous.close();
        PhonePcm.clear();
        connection = "未连接";
        media = "未连接";
        IHostBridge target = bridge;
        if (target != null) {
            control.execute(() -> {
                try {
                    target.request(
                        HostRtc.json("v", 1, "t", "request", "id", java.util.UUID.randomUUID().toString(), "op", "media_stop", "args", new JSONObject()).toString()
                    );
                } catch (Exception ignored) {}
            });
        }
    }

    private void message(String text) {
        try {
            JSONObject value = new JSONObject(text);
            if (value.getInt("v") != 2) throw new IllegalArgumentException("Protocol version");
            String type = value.getString("t");
            if (type.equals("call_ack")) {
                capture.acknowledge(value.getString("eventId"));
                return;
            }
            if (type.equals("welcome")) {
                connection = "已连接 (" + value.optString("hostId", "") + ")";
                long epoch = generation;
                control.execute(() -> {
                    try {
                        IHostBridge target = bridge;
                        if (target == null || epoch != generation) return;
                        JSONObject status = new JSONObject(
                            target.request(
                                HostRtc.json("v", 1, "t", "request", "id", java.util.UUID.randomUUID().toString(), "op", "status", "args", new JSONObject()).toString()
                            )
                        );
                        if (status.optBoolean("ok") && epoch == generation) {
                            events.event(
                                HostRtc.json(
                                    "v", 2, "t", "event", "event", "call",
                                    "eventId", "resync:" + java.util.UUID.randomUUID(),
                                    "data", status.getJSONObject("data").getJSONObject("call")
                                ).toString()
                            );
                        }
                    } catch (Exception error) {
                        main.post(() -> retry(epoch, "通话状态同步失败：" + error.getMessage()));
                    }
                });
                return;
            }
            if (type.equals("offer")) {
                if (rtc == null) {
                    long epoch = generation;
                    rtc = new HostRtc(
                        this,
                        event -> { if (epoch == generation) send(event); },
                        status -> { if (epoch == generation) media = status; }
                    );
                }
                rtc.offer(value.getString("sdp"), value.getJSONArray("iceServers"));
                for (JSONObject item : pendingIce) rtc.candidate(item);
                pendingIce.clear();
                return;
            }
            if (type.equals("candidate")) {
                if (rtc != null) rtc.candidate(value.getJSONObject("candidate"));
                else {
                    if (pendingIce.size() >= 100) throw new IllegalArgumentException("Too many ICE candidates");
                    pendingIce.add(value.getJSONObject("candidate"));
                }
                return;
            }
            if (!type.equals("request")) throw new IllegalArgumentException("Unknown message");
            long epoch = generation;
            control.execute(() -> {
                if (epoch != generation) return;
                JSONObject result;
                try {
                    IHostBridge target = bridge;
                    if (target == null) throw new IllegalStateException("Shell bridge unavailable");
                    if (value.getString("op").equals("media_prepare")) {
                        capture.prepare();
                        long deadline = System.currentTimeMillis() + 20000;
                        while (rtc != null && !rtc.ready() && System.currentTimeMillis() < deadline) Thread.sleep(50);
                        if (rtc == null || !rtc.ready()) throw new IllegalStateException("托管端 WebRTC 未就绪，请检查 TURN/网络");
                    }
                    value.put("v", 1);
                    result = new JSONObject(target.request(value.toString()));
                    result.put("v", 2);
                } catch (Exception error) {
                    result = HostRtc.json("v", 2, "t", "result", "id", value.optString("id"), "ok", false, "error", error.getMessage());
                }
                if (epoch == generation) send(result);
            });
        } catch (Exception error) {
            android.util.Log.e("PhoneLinkHost", "Host protocol error", error);
            retry(generation, "协议错误：" + error.getMessage());
        }
    }

    private void send(JSONObject value) {
        WebSocket target = socket;
        if (target != null && target.queueSize() < 1048576) target.send(value.toString());
    }

    @Override
    public void onDestroy() {
        running = false;
        stopped = true;
        main.removeCallbacks(checkBridge);
        bridgeState = "已停止";
        disconnect();
        PhonePcm.output = null;
        try {
            if (bridge != null) bridge.disconnect();
            if (boundBinder != null) boundBinder.unlinkToDeath(bridgeDead, 0);
        } catch (Exception ignored) {}
        control.shutdownNow();
        synchronized (events) {
            journal.close();
        }
        http.dispatcher().executorService().shutdown();
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
