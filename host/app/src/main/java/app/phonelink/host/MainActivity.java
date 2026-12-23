package app.phonelink.host;

import android.app.*;
import android.os.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.text.InputType;
import android.widget.*;
import java.io.*;
import java.lang.reflect.Method;
import java.util.concurrent.TimeUnit;
import rikka.shizuku.Shizuku;

/** Thin local setup/status screen; no SMS contents or phone controls are exposed here. */
public final class MainActivity extends Activity {
    private static final int SHIZUKU_PERMISSION_CODE = 2001;
    private static final String SHIZUKU_PACKAGE = "moe.shizuku.privileged.api";
    private final Handler main = new Handler(Looper.getMainLooper());
    private TextView statuses, shizukuStatus;
    private Button shizukuButton;
    private EditText origin, hostId, token;
    private boolean shizukuBusy, showShizuku;
    private final Shizuku.OnRequestPermissionResultListener permissionListener = (requestCode, grantResult) -> {
        if (requestCode != SHIZUKU_PERMISSION_CODE) return;
        if (grantResult == PackageManager.PERMISSION_GRANTED) runShizukuActivation();
        else Toast.makeText(this, "Shizuku 权限被拒绝", Toast.LENGTH_SHORT).show();
        updateShizukuStatus();
    };
    private final Runnable refresh = new Runnable() {
        public void run() {
            statuses.setText(
                "特权进程：" + HostService.bridgeState
                    + "\n\n服务端：" + HostService.connection
                    + "\n\n媒体：" + HostService.media
                    + "\n\n最近退出原因：\n" + ExitReasonHelper.formatRecentExits(MainActivity.this, 3, true)
            );
            updateShizukuStatus();
            main.postDelayed(this, 1000);
        }
    };

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        ScrollView scroll = new ScrollView(this);
        LinearLayout body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        int padding = (int) (24 * getResources().getDisplayMetrics().density);
        body.setPadding(padding, padding, padding, padding);
        scroll.addView(body);
        setContentView(scroll);

        TextView title = new TextView(this);
        title.setText("PhoneLink 托管");
        title.setTextSize(26);
        title.setTypeface(null, Typeface.BOLD);
        body.addView(title);

        statuses = new TextView(this);
        statuses.setTextSize(17);
        statuses.setPadding(0, padding, 0, padding);
        body.addView(statuses);

        showShizuku = !isRooted();
        if (showShizuku) {
            label(body, "Shizuku 一键激活（无需电脑）");
            shizukuStatus = new TextView(this);
            shizukuStatus.setTextSize(15);
            body.addView(shizukuStatus);
            shizukuButton = button(body, "激活特权进程（Shizuku）", this::onShizukuActivateClick);
            button(body, "打开 Shizuku", this::openShizuku);
        }

        var preferences = getSharedPreferences("host", MODE_PRIVATE);
        label(body, "服务地址");
        origin = new EditText(this);
        origin.setHint("HTTPS 服务地址");
        origin.setSingleLine(true);
        origin.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        origin.setText(preferences.getString("origin", BuildConfig.HOST_ORIGIN));
        body.addView(origin);

        label(body, "线路标识 (hostId)");
        hostId = new EditText(this);
        hostId.setHint("如 line-1");
        hostId.setSingleLine(true);
        hostId.setInputType(InputType.TYPE_CLASS_TEXT);
        hostId.setText(preferences.getString("hostId", BuildConfig.HOST_ID));
        body.addView(hostId);

        label(body, "托管令牌");
        token = new EditText(this);
        token.setHint("64 位托管令牌");
        token.setContentDescription("托管令牌");
        token.setSingleLine(true);
        token.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        token.setText(preferences.getString("token", BuildConfig.HOST_TOKEN));
        body.addView(token);

        button(body, "保存并启动托管", () -> {
            String address = origin.getText().toString().trim();
            String id = hostId.getText().toString().trim();
            String secret = token.getText().toString().trim();
            if (
                !address.matches("https://[A-Za-z0-9.-]+(?::[0-9]{1,5})?") ||
                !id.matches("[a-z0-9][a-z0-9_-]{0,31}") ||
                !secret.matches("[a-f0-9]{64}")
            ) {
                Toast.makeText(this, "请填写有效 HTTPS 地址、小写 hostId 及 64 位十六进制令牌", Toast.LENGTH_LONG).show();
                return;
            }
            preferences.edit().putString("origin", address).putString("hostId", id).putString("token", secret).apply();
            stopService(new Intent(this, HostService.class));
            startForegroundService(new Intent(this, HostService.class));
        });

        TextView activation = new TextView(this);
        activation.setText("未激活时：插 USB，在电脑执行\n" + Activation.COMMAND);
        activation.setTextIsSelectable(true);
        body.addView(activation);

        button(body, "停止托管", () -> stopService(new Intent(this, HostService.class)));

        TextView help = new TextView(this);
        help.setText(
            showShizuku
                ? "重启手机后：打开 Shizuku，通过无线调试启动 Shizuku，再回到本页点击「激活特权进程（Shizuku）」，无需电脑。\n\n已有配置会保留，激活后托管自动连接。请在系统设置中允许 PhoneLink 托管自启动与无限制后台运行。"
                : "重启手机后会自动激活特权进程（Magisk service.d），无需手动操作。若特权进程未运行，请确认 Magisk 已安装并已授予 shell 超级用户权限。\n\n已有配置会保留，激活后托管自动连接。请在系统设置中允许 PhoneLink 托管自启动与无限制后台运行。"
        );
        help.setPadding(0, padding, 0, 0);
        body.addView(help);
        if (showShizuku) Shizuku.addRequestPermissionResultListener(permissionListener, main);
    }

    @Override
    protected void onDestroy() {
        if (showShizuku) Shizuku.removeRequestPermissionResultListener(permissionListener);
        main.removeCallbacks(refresh);
        super.onDestroy();
    }

    private boolean isRooted() {
        for (String path : new String[]{"/debug_ramdisk/su", "/system/bin/su", "/system/xbin/su", "/sbin/su"}) {
            try {
                if (new File(path).exists()) return true;
            } catch (Exception ignored) {
            }
        }
        for (String pkg : new String[]{"com.topjohnwu.magisk", "io.github.vvb2060.magisk", "me.weishu.kernelsu", "me.bmax.apatch"}) {
            try {
                getPackageManager().getPackageInfo(pkg, 0);
                return true;
            } catch (Exception ignored) {
            }
        }
        return false;
    }

    private boolean isShizukuInstalled() {
        try {
            getPackageManager().getPackageInfo(SHIZUKU_PACKAGE, 0);
            return true;
        } catch (Exception error) {
            return false;
        }
    }

    private void updateShizukuStatus() {
        if (shizukuStatus == null) return;
        String text;
        if (!isShizukuInstalled()) {
            text = "未安装（请先安装 Shizuku）";
        } else if (!Shizuku.pingBinder()) {
            text = "未运行（打开 Shizuku 并用无线调试启动）";
        } else {
            try {
                int permission = Shizuku.checkSelfPermission();
                text = "已运行 v" + Shizuku.getVersion()
                    + (permission == PackageManager.PERMISSION_GRANTED ? "，已授权" : "，未授权");
            } catch (Throwable error) {
                text = "状态读取失败：" + error.getMessage();
            }
        }
        if (shizukuBusy) text += "（正在激活…）";
        shizukuStatus.setText("Shizuku：" + text);
        if (shizukuButton != null) shizukuButton.setEnabled(!shizukuBusy);
    }

    private void openShizuku() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(SHIZUKU_PACKAGE);
        if (launch == null) {
            Toast.makeText(this, "请先安装 Shizuku", Toast.LENGTH_SHORT).show();
            return;
        }
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(launch);
        } catch (Exception error) {
            Toast.makeText(this, "无法打开 Shizuku：" + error.getMessage(), Toast.LENGTH_SHORT).show();
        }
    }

    private void onShizukuActivateClick() {
        if (shizukuBusy) return;
        if (!isShizukuInstalled()) {
            Toast.makeText(this, "请先安装 Shizuku", Toast.LENGTH_SHORT).show();
            return;
        }
        if (!Shizuku.pingBinder()) {
            Toast.makeText(this, "Shizuku 尚未运行，请先启动 Shizuku", Toast.LENGTH_LONG).show();
            openShizuku();
            return;
        }
        try {
            if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
                Shizuku.requestPermission(SHIZUKU_PERMISSION_CODE);
                Toast.makeText(this, "请在 Shizuku 弹窗中允许权限", Toast.LENGTH_LONG).show();
                return;
            }
        } catch (Throwable error) {
            Toast.makeText(this, "Shizuku 权限检查失败：" + error.getMessage(), Toast.LENGTH_LONG).show();
            return;
        }
        runShizukuActivation();
    }

    private void runShizukuActivation() {
        if (shizukuBusy) return;
        if (!Shizuku.pingBinder()) {
            Toast.makeText(this, "Shizuku 尚未运行", Toast.LENGTH_SHORT).show();
            return;
        }
        try {
            if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) return;
        } catch (Throwable error) {
            Toast.makeText(this, "Shizuku 权限检查失败：" + error.getMessage(), Toast.LENGTH_LONG).show();
            return;
        }
        shizukuBusy = true;
        updateShizukuStatus();
        try {
            startForegroundService(new Intent(this, HostService.class));
        } catch (Exception ignored) {
        }
        new Thread(() -> {
            String message;
            try {
                String pkg = getPackageName();
                String script = String.join("\n",
                    "set +e",
                    "pm grant " + pkg + " android.permission.POST_NOTIFICATIONS >/dev/null 2>&1",
                    "pm grant " + pkg + " android.permission.READ_PHONE_STATE >/dev/null 2>&1",
                    "pm grant " + pkg + " android.permission.READ_CALL_LOG >/dev/null 2>&1",
                    "pm grant " + pkg + " android.permission.SEND_SMS >/dev/null 2>&1",
                    "dumpsys deviceidle whitelist +" + pkg + " >/dev/null 2>&1",
                    "appops set " + pkg + " RUN_ANY_IN_BACKGROUND allow >/dev/null 2>&1",
                    "appops set " + pkg + " MANAGE_ONGOING_CALLS allow >/dev/null 2>&1",
                    "if content call --uri content://" + pkg + ".bridge --method status 2>/dev/null | grep -q activated=true; then echo ALREADY_ACTIVATED; exit 0; fi",
                    "am startservice -n " + pkg + "/.PrivilegeAnchor >/dev/null 2>&1",
                    "nohup am instrument --no-restart -w " + pkg + "/.HostInstrumentation </dev/null >>/data/local/tmp/phonelink-host.log 2>&1 &",
                    "echo ACTIVATE_STARTED"
                );
                String output = runShizukuShell(script);
                boolean already = output.contains("ALREADY_ACTIVATED");
                boolean started = output.contains("ACTIVATE_STARTED");
                message = already ? "特权进程已在运行" : started ? "已发送激活命令，稍候几秒查看状态" : "激活失败：" + output.trim();
            } catch (Throwable error) {
                message = "激活失败：" + error.getMessage();
            }
            final String result = message;
            runOnUiThread(() -> {
                shizukuBusy = false;
                updateShizukuStatus();
                Toast.makeText(MainActivity.this, result, Toast.LENGTH_LONG).show();
            });
        }, "shizuku-activate").start();
    }

    private String runShizukuShell(String script) throws Exception {
        Method newProcess = Shizuku.class.getDeclaredMethod("newProcess", String[].class, String[].class, String.class);
        newProcess.setAccessible(true);
        java.lang.Process process = (java.lang.Process) newProcess.invoke(null, new String[]{"/system/bin/sh", "-c", script}, null, null);
        if (process == null) throw new IllegalStateException("Shizuku 未返回进程");
        StringBuffer output = new StringBuffer();
        Thread outReader = new Thread(() -> readStream(process.getInputStream(), output), "shizuku-stdout");
        Thread errReader = new Thread(() -> readStream(process.getErrorStream(), output), "shizuku-stderr");
        outReader.start();
        errReader.start();
        boolean finished = process.waitFor(20, TimeUnit.SECONDS);
        if (!finished) process.destroy();
        outReader.join(1000);
        errReader.join(1000);
        if (!finished) throw new IllegalStateException("激活命令超时");
        return output.toString();
    }

    private static void readStream(InputStream stream, StringBuffer output) {
        try (InputStreamReader reader = new InputStreamReader(stream)) {
            char[] buffer = new char[1024];
            int count;
            while ((count = reader.read(buffer)) >= 0) {
                if (count > 0) output.append(buffer, 0, count);
            }
        } catch (Exception ignored) {
        }
    }

    private void label(LinearLayout body, String text) {
        TextView value = new TextView(this);
        value.setText(text);
        value.setTextSize(14);
        value.setPadding(0, 12, 0, 0);
        body.addView(value);
    }

    private Button button(LinearLayout body, String text, Runnable action) {
        Button value = new Button(this);
        value.setText(text);
        value.setMinHeight((int) (48 * getResources().getDisplayMetrics().density));
        value.setOnClickListener(view -> action.run());
        body.addView(value);
        return value;
    }

    @Override
    protected void onResume() {
        super.onResume();
        main.post(refresh);
    }

    @Override
    protected void onPause() {
        main.removeCallbacks(refresh);
        super.onPause();
    }
}
