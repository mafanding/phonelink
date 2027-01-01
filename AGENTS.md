# PhoneLink 维护规则

## 核心边界

- 本仓库统一维护服务端（`server/`）、PWA 前端（`src/`）、Android 托管 APK（`host/`、`bridge/telephony/`）与 Android 主力机保活壳 APK（`client/`）。
- 仅支持双向短信与人与电话的双向语音；禁止引入 GPT 代为通话、通话字幕存储、邮件通知或跨项目通知耦合。
- 所有数据表、API、WebSocket 事件和配置必须保持多线路（`hostId`）隔离，禁止写死单设备逻辑。

## 安全与配置

- 本机部署实例（真实配置、数据库与运维说明）位于源码之外的部署目录，不写入本仓库；`config.yaml`、`README.local.md`、`host/host.local.properties`、`client/client.local.properties` 与 `.data/` 均不入库；仓库仅跟踪示例文件。
- `server/config.js` 采用严格 YAML 1.2 单文档校验，禁止未知字段、alias、anchor 与 merge key。
- 业务数据（号码、短信正文）只能走类型化 JSON / Binder / Android API，禁止拼入 shell 命令、argv 或环境变量。
- 公网音频链路只允许 WebRTC/Opus，禁止通过 WebSocket 传输二进制 PCM，禁止将音频样本落盘。

## Android 托管 APK 约束

- 特权进程由 zygote 通过 `am instrument --no-restart -w` 启动并采用 shell 权限，禁止回退到依附 adbd cgroup 的 `app_process`。
- 精确通话信令必须通过 `ShellPlatform` 动态解析当前 ROM 的 `TelephonyRegistry` 事务号；未确认精确前台 `active` 前禁止解除上行 TX 静音门控。
- `AudioPolicyRoute` 必须同时兼容 Android 12（`- Output N dump:` / `0x10000`）与 Android 13+（`Port ID: ...; I/O handle: N;` / `0x80000000 AUDIO_OUTPUT_FLAG_INCALL_MUSIC`）；服务端音频诊断校验 `outputFlags` 时必须同时接受无符号 32 位与 Java 有符号 32 位补码（如 `-2147483648` 对应 `0x80000000`）。
- 升级 `io.github.webrtc-sdk:android` 后必须运行 `scripts/check-host-audio-abi.py` 并在真机复测双向人声。
- **BeeSIM/eUICC 受保护 STK 切卡规律与约束**：
  - 托管机需关闭锁屏密码（或处于已解锁状态），`StkProfileSwitcher` 在切卡前自动唤醒亮屏、切完息屏；打开 `MultiSimInfoEditorActivity` 时必须携带 `FLAG_ACTIVITY_CLEAR_TASK` 避免残留旧 STK 菜单栈。
  - BeeSIM SIM Applet 连续快速切卡易卡死在 `Option 2` 菜单；服务端 `host-manager.js` 必须维持至少 **15 秒**单主机切卡冷却（`SWITCH_COOLDOWN_MS = 15000`），且 `StkProfileSwitcher` 必须具备 `targetSelected` 防误点保护、`failed` 弹窗关闭处理与 `enabledTriggered` 已启用态退出逻辑。
  - 未曾完整注网的新 eSIM 刚启用时 `SubscriptionInfo.number` 常为空字符串，需等待 30–45 秒完成运营商漫游注网后，部分运营商（如 Vodafone UK / VOXI）才会将 MSISDN 自动写入 `SubscriptionInfo`（`phoneNumberSource: "sub_info"`）。
  - Android 仅允许一个进程独占 `UiAutomation` 服务：托管 APK 特权进程运行时，**禁止**通过 `adb shell uiautomator dump` 抢占 `UiAutomation`，否则后续远程切卡会报 `UiAutomationService not registered`（需重启托管进程恢复）。
- **设备遥测**：托管端随 `host_state` 上报每张 SIM 的信号格数（`signalLevel` 0–4）、dBm（`signalDbm`）、蜂窝/IMS/VoWiFi 状态及主机电池信息（`battery.level`、`charging`、`plugged`、`temperatureC`）。

## Android 主力机保活壳（`client/`）约束

- 外壳负责后台常驻 WSS 保活（`KeepAliveService`）、锁屏全屏来电响铃（`IncomingCallActivity` + `FullScreenIntent`）、系统通知深链跳转（短信直达 `/sms?smsId=<id>`、来电直达 `/?host=<id>&autoAnswer=1`）与原生下载安装（`DownloadListener` + `DownloadManager`）。
- 外壳 **禁止渲染原生顶栏**，必须全屏承载 WebView，并通过 `window.PhoneLinkNative` JS Bridge 向网页暴露保活总开关、小米保活引导页、当前账号/域名、退出登录与系统状态栏深浅色同步，避免双顶栏与风格割裂。
- 登录必须采用账号密码一次登录（`POST /api/auth/login` 携带 `{ persistent: true }`）换取 365 天设备会话 Token 并同步写入 WebView `CookieManager`，**禁止在本地保存明文密码**，也禁止要求用户手动填写 `apiToken`。
- `SettingsActivity` 已登录态仅作为「小米保活与通知引导页」（不重复展示登录输入框和退出按钮）；按返回键回到 `MainActivity` 时仅在 `RESULT_OK`（真实完成新登录）时重载首页，禁止无条件 `loadUrl("/")` 破坏返回栈。
- 全屏来电响铃测试必须为延迟触发（如 5 秒后经 `KeepAliveService` 触发），供用户按电源键锁屏后实测。
- 音频路由由 `AudioRouteHelper` 统一管控：来电响铃强制切 `MODE_RINGTONE` + 外放扬声器，短信通知前若无活动通话强制恢复 `MODE_NORMAL`，通话中通过 `PhoneLinkNative.setSpeakerphoneOn` 提供原生免提/听筒切换，通话结束立即 `clearCommunicationDevice()` 并恢复 `MODE_NORMAL`，严禁让听筒模式残留压低后续来电与短信音量。
- 每次发版必须递增 `client/app/build.gradle` 中的 `versionCode` 与 `versionName`，服务端 `/api/client/apk` 动态返回 `phonelink-client-v<versionName>.apk`，禁止使用固定无版本号文件名导致系统自动加 `(1)` 后缀；外壳内「设置」页必须提供「检查更新」交互（对比本地 `getVersionName()` 与服务端版本，仅在存在新版本且用户点击确认后才触发下载，已是最新时仅提示不下载）。
- WebView 必须设置 `View.OVER_SCROLL_NEVER`（且 CSS 设置 `overscroll-behavior-y: none`），防止 Android 12+ 弹性过滚拉伸底部导航栏。
- 应用图标使用标准 Android Adaptive Icon（`mipmap-anydpi-v26/ic_launcher.xml`），保持与 PWA `public/icon.svg` 视觉一致，禁止自带额外外圈图形。

## 前端交互与 UI 约束（`src/`）

- 遵循原生移动 App 信息架构：**单层页头**（仅显示当前页标题与页面专属动作）+ **四 Tab 底栏**（电话 / 短信 / 通话 / 设置）；明暗主题、保活总开关、客户端更新、设备/SIM 管理、音频诊断与唯一退出入口统一收归「设置」页。
- 移动端采用**全宽通栏无框列表（edge-to-edge）**与 `1px` 细分割线，禁止多层外边距与卡片套卡片。
- 全站**禁止使用浏览器原生 `<select>`**，号码、线路、卡槽、筛选均使用统一风格的横向胶囊选择器（`.chip-strip` / `.sim-chip`）。
- 短信列表按号码聚合为**真会话列表**（默认 2 行预览 + 验证码一键复制胶囊），搜索框默认折叠由顶栏图标展开；点击会话、写新短信、编辑号码等二级交互统一使用**全屏二级页（`.subpage`）**，且**所有全屏二级页必须写入 URL 历史栈（如 `?thread=` / `?compose=1` / `?editProfile=` / `?newProfile=1`）并通过 `navigate(-1)` 返回**，严禁仅靠纯 `useState` 切换二级页导致系统返回键跨页跳转，禁止底部模糊半屏弹窗与双重弹窗。
- 电话页空闲态保持极简（顶部紧凑卡选择 + 大号居中号码 + T9 拨号盘 + 呼叫按钮），禁止在空闲态堆砌调试文案与音频诊断（音频诊断归入「设置」页）。

## 机型模块与批量装机（`modules/`）

- 机型专属 Magisk / 系统钩子模块统一沉淀在 `modules/<机型>/`（总则见 `modules/README.md`）；每个模块目录遵循 Magisk 模块格式，`module.prop` 的 `description` 标注适用机型。
- 每个机型的 `README.md` 必须维护模块清单、验证命令与脱敏后的「已配置设备记录」；真实 serial / 域名 / 令牌只记在本地忽略文件 `modules/<机型>/devices.local.md`，禁止提交到公开仓库。
- 安装用 `modules/<机型>/scripts/install.sh <serial> [all|<module-id>]`，新机完整配置用 `scripts/provision.sh`（真实域名/token 只通过环境变量传入，禁止写入仓库或模板）。
- Android 15 + Magisk ≥30.7 在 charger 模式不加载 Magisk（`magiskinit` 跳过加载与 `overlay.d/*.rc`），依赖 Magisk 的插电自启/overlay 在 charger 模式无效，必须写入真实 `/system/etc/init/*.rc`（见 `modules/mi-note-3/phonelink_autoboot/`），ROM OTA 覆盖 `/system` 后需重新安装。

## 提交前检查

- 运行 `npm test` 与 `npm run build` 确认通过。
- 检查 `git diff --cached` 确保不包含真实域名、IP、端口、令牌、序列号或调试残留。
