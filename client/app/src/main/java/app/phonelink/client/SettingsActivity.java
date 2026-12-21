package app.phonelink.client;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

public class SettingsActivity extends Activity {
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");

    private EditText originInput;
    private EditText usernameInput;
    private EditText passwordInput;
    private CheckBox smsCheck;
    private CheckBox offlineCheck;
    private Button loginBtn;
    private TextView diagText;

    private final OkHttpClient http = new OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        buildUi();
        refreshDiagnostics();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshDiagnostics();
    }

    private void buildUi() {
        ClientConfig cfg = ClientConfig.load(this);
        boolean loggedIn = cfg.isReady();

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#0B1120"));
        scroll.setFitsSystemWindows(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText(loggedIn ? "后台保活与锁屏来电引导" : "登录 PhoneLink");
        title.setTextColor(Color.WHITE);
        title.setTextSize(20);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);

        diagText = new TextView(this);
        diagText.setTextColor(Color.parseColor("#94A3B8"));
        diagText.setTextSize(13);
        LinearLayout.LayoutParams diagLp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        diagLp.topMargin = dp(8);
        diagLp.bottomMargin = dp(14);
        root.addView(diagText, diagLp);

        if (!loggedIn) {
            root.addView(makeLabel("服务端地址（例如 https://phonelink.example.com）"));
            originInput = makeEdit(cfg.origin, "https://phonelink.example.com", InputType.TYPE_TEXT_VARIATION_URI);
            root.addView(originInput);

            root.addView(makeLabel("管理员用户名"));
            usernameInput = makeEdit(cfg.username, "请输入用户名", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
            root.addView(usernameInput);

            root.addView(makeLabel("管理员密码（仅用于换取长期设备 Token，本地不保存密码）"));
            passwordInput = makeEdit("", "请输入密码", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
            root.addView(passwordInput);

            loginBtn = makeButton("登录并进入控制台", "#22C55E");
            loginBtn.setOnClickListener(v -> performLogin());
            root.addView(loginBtn, marginTop(dp(16)));
        } else {
            smsCheck = new CheckBox(this);
            smsCheck.setText("新短信系统通知提醒");
            smsCheck.setTextColor(Color.WHITE);
            smsCheck.setChecked(cfg.notifySms);
            smsCheck.setOnCheckedChangeListener((b, c) -> ClientConfig.saveNotificationPrefs(this, smsCheck.isChecked(), offlineCheck.isChecked()));
            root.addView(smsCheck);

            offlineCheck = new CheckBox(this);
            offlineCheck.setText("托管线路掉线/恢复提醒");
            offlineCheck.setTextColor(Color.WHITE);
            offlineCheck.setChecked(cfg.notifyOffline);
            offlineCheck.setOnCheckedChangeListener((b, c) -> ClientConfig.saveNotificationPrefs(this, smsCheck.isChecked(), offlineCheck.isChecked()));
            root.addView(offlineCheck);

            OemProfile profile = OemKeepAliveHelper.currentProfile();

            TextView guideTitle = new TextView(this);
            guideTitle.setText(profile.guideTitle);
            guideTitle.setTextColor(Color.parseColor("#38BDF8"));
            guideTitle.setTextSize(15);
            guideTitle.setTypeface(Typeface.DEFAULT_BOLD);
            root.addView(guideTitle, marginTop(dp(20)));

            TextView guideDesc = new TextView(this);
            guideDesc.setText(profile.guideSummary);
            guideDesc.setTextColor(Color.parseColor("#94A3B8"));
            guideDesc.setTextSize(13);
            root.addView(guideDesc, marginTop(dp(6)));

            Button batteryBtn = makeButton(profile.batteryButtonText, "#1E293B");
            batteryBtn.setOnClickListener(v -> {
                if (!OemKeepAliveHelper.openBatteryOptimization(this)) {
                    Toast.makeText(this, "未能直达电池设置页，已跳转应用详情", Toast.LENGTH_SHORT).show();
                    OemKeepAliveHelper.openAppDetails(this);
                }
            });
            root.addView(batteryBtn, marginTop(dp(10)));

            Button autoStartBtn = makeButton(profile.autoStartButtonText, "#1E293B");
            autoStartBtn.setOnClickListener(v -> {
                boolean direct = OemKeepAliveHelper.openAutoStartOrBackgroundSettings(this);
                if (!direct && profile.vendor != OemProfile.Vendor.GENERIC) {
                    Toast.makeText(this, "未能直达厂商自启动页，已跳转应用详情", Toast.LENGTH_SHORT).show();
                }
            });
            root.addView(autoStartBtn, marginTop(dp(8)));

            Button popupBtn = makeButton(profile.popupButtonText, "#1E293B");
            popupBtn.setOnClickListener(v -> OemKeepAliveHelper.openLockscreenOrPopupPermissions(this));
            root.addView(popupBtn, marginTop(dp(8)));

            Button fsiBtn = makeButton(profile.fullScreenButtonText, "#1E293B");
            fsiBtn.setOnClickListener(v -> OemKeepAliveHelper.openFullScreenIntentSettings(this));
            root.addView(fsiBtn, marginTop(dp(8)));

            Button notifBtn = makeButton("系统通知与响铃通道设置", "#1E293B");
            notifBtn.setOnClickListener(v -> OemKeepAliveHelper.openAppNotificationSettings(this));
            root.addView(notifBtn, marginTop(dp(8)));

            TextView hintText = new TextView(this);
            hintText.setText(profile.recentTaskHint);
            hintText.setTextColor(Color.parseColor("#94A3B8"));
            hintText.setTextSize(12);
            root.addView(hintText, marginTop(dp(10)));

            Button testCallBtn = makeButton("5 秒后触发锁屏来电测试（点击后请立即锁屏）", "#0284C7");
            testCallBtn.setOnClickListener(v -> {
                Intent test = new Intent(this, KeepAliveService.class);
                test.setAction(KeepAliveService.ACTION_TEST_CALL);
                test.putExtra(KeepAliveService.EXTRA_DELAY_MS, 5000L);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(test);
                } else {
                    startService(test);
                }
                Toast.makeText(this, "已预约：5 秒后将触发全屏来电，请现在按电源键锁屏测试", Toast.LENGTH_LONG).show();
            });
            root.addView(testCallBtn, marginTop(dp(18)));
        }

        scroll.addView(root);
        setContentView(scroll);
    }

    private void performLogin() {
        String origin = ClientConfig.normalizeOrigin(originInput.getText().toString());
        String username = usernameInput.getText().toString().trim();
        String password = passwordInput.getText().toString();
        if (origin.isEmpty() || username.isEmpty() || password.isEmpty()) {
            Toast.makeText(this, "请填写服务端地址、用户名和密码", Toast.LENGTH_SHORT).show();
            return;
        }
        loginBtn.setEnabled(false);
        loginBtn.setText("正在登录…");

        new Thread(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("username", username);
                body.put("password", password);
                body.put("persistent", true);

                Request req = new Request.Builder()
                    .url(origin + "/api/auth/login")
                    .post(RequestBody.create(body.toString(), JSON))
                    .build();

                try (Response resp = http.newCall(req).execute()) {
                    String raw = resp.body() != null ? resp.body().string() : "";
                    JSONObject data = raw.isEmpty() ? new JSONObject() : new JSONObject(raw);
                    if (!resp.isSuccessful() || !data.optBoolean("ok", false)) {
                        String err = data.optString("error", "登录失败 (" + resp.code() + ")");
                        runOnUiThread(() -> onLoginFailed(err));
                        return;
                    }
                    String token = data.optString("token", "");
                    String resolvedUser = data.optString("username", username);
                    if (token.isEmpty()) {
                        runOnUiThread(() -> onLoginFailed("服务端未返回长期 Token，请确认服务端已更新"));
                        return;
                    }
                    ClientConfig.save(this, origin, token, resolvedUser, true, true);
                    ClientConfig saved = ClientConfig.load(this);
                    saved.syncWebViewCookie();
                    KeepAliveService.reconnect(this);
                    runOnUiThread(() -> {
                        passwordInput.setText("");
                        Toast.makeText(this, "登录成功", Toast.LENGTH_SHORT).show();
                        setResult(RESULT_OK);
                        finish();
                    });
                }
            } catch (Exception e) {
                String msg = e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                runOnUiThread(() -> onLoginFailed("请求失败：" + msg));
            }
        }).start();
    }

    private void onLoginFailed(String message) {
        loginBtn.setEnabled(true);
        loginBtn.setText("登录并进入控制台");
        Toast.makeText(this, message, Toast.LENGTH_LONG).show();
    }

    private void refreshDiagnostics() {
        ClientConfig cfg = ClientConfig.load(this);
        if (!cfg.isReady()) {
            diagText.setText("登录一次即签发 365 天设备 Token，自动打通后台保活与控制台。");
            return;
        }
        OemProfile profile = OemKeepAliveHelper.currentProfile();
        boolean batteryOk = OemKeepAliveHelper.isBatteryUnrestricted(this);
        boolean bgRestricted = OemKeepAliveHelper.isBackgroundRestricted(this);
        boolean notifOk = OemKeepAliveHelper.areNotificationsEnabled(this);
        boolean fsiOk = OemKeepAliveHelper.canUseFullScreenIntent(this);
        String exits = ExitReasonHelper.formatRecentExits(this, 3);
        StringBuilder sb = new StringBuilder();
        sb.append("适配系统：").append(profile.displayName)
            .append(" (Android ").append(Build.VERSION.RELEASE).append(")")
            .append("\n保活状态：").append(KeepAliveService.getStatusText())
            .append("\n").append(profile.batteryLabel).append(batteryOk ? "已开启" : "未开启")
            .append(" · 系统通知：").append(notifOk ? "已开启" : "已关闭")
            .append(" · 全屏来电：").append(fsiOk ? "已允许" : "未允许");
        if (bgRestricted) {
            sb.append("\n警告：系统已将本应用设为「受限后台」，请在电池设置中改为无限制");
        }
        sb.append("\n最近退出原因：\n").append(exits);
        diagText.setText(sb.toString());
    }

    private TextView makeLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#CBD5E1"));
        tv.setTextSize(13);
        tv.setPadding(0, dp(10), 0, dp(4));
        return tv;
    }

    private EditText makeEdit(String value, String hint, int inputType) {
        EditText et = new EditText(this);
        et.setText(value);
        et.setHint(hint);
        et.setHintTextColor(Color.parseColor("#64748B"));
        et.setTextColor(Color.WHITE);
        et.setInputType(inputType);
        et.setSingleLine(true);
        et.setBackgroundColor(Color.parseColor("#1E293B"));
        et.setPadding(dp(12), dp(10), dp(12), dp(10));
        return et;
    }

    private Button makeButton(String text, String colorHex) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor(colorHex));
        b.setAllCaps(false);
        return b;
    }

    private LinearLayout.LayoutParams marginTop(int top) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = top;
        return lp;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
