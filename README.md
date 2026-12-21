# PhoneLink

**把备用机上的手机卡，变成主力机里随时可用的第二部手机。**

国内号、海外号、多张 eSIM 插在家里一台备用 Android 手机上，主力机装一个 PhoneLink 客户端，在任何网络下都能用这些号码接打电话、收发短信。来电时锁屏全屏响铃，接起来就是正常通话；验证码短信到了点一下就复制；要用哪个 eSIM 号，远程切过去即可。

服务端、托管端、客户端全部自建，不依赖第三方转发服务、FCM 推送或 `ntfy`。

<p align="center">
  <img src="./docs/screenshots/demo-call.gif" width="240" alt="来电接听、免提与挂断" />
  &nbsp;
  <img src="./docs/screenshots/demo-sms.gif" width="240" alt="验证码短信到达、复制与回复" />
  &nbsp;
  <img src="./docs/screenshots/demo-esim-switch.gif" width="240" alt="远程切换 eSIM" />
</p>
<p align="center"><sub>来电接听 · 免提 · 挂断　｜　验证码到达即复制 · 会话内回复　｜　远程切换 eSIM（2 倍速）</sub></p>

## 能做什么

### 用备用机的号码打真电话

不是“来电提醒”，而是真正的双向通话：对方打进备用机的号码，主力机响铃、接听、说话，和用本机打电话一样；也可以在主力机上选好卡直接拨出。

- 语音走公网 WebRTC/Opus，经自建 coturn 中继，5G、Wi-Fi、外地都能用。
- 托管端在系统层采集和注入通话音轨（`AudioPolicyRoute` / `INCALL_MUSIC`），对方听到的就是普通手机通话。
- 按 `TelephonyRegistry` 精确通话状态控制麦克风，对方真正接通前不开麦；音频全程不落盘。
- 通话中可切换听筒/免提、静音；挂断后音频模式立即复位，不会压低后续铃声和短信提示音。

### 锁屏也能接到来电

客户端常驻一条前台通知维持 WSS 长连接（25 秒心跳、网络切换与链路变化主动防抖重连、Doze 休眠闹钟唤醒重连、15 分钟系统 `JobScheduler` 自愈看门狗、亮屏/解锁通知自愈），实测日常耗电只增加约 1%～3%。

- 锁屏时亮屏弹出**全屏来电界面并外放响铃**，解锁状态下顶部横幅弹出；
- 点击短信通知直达对应会话，点击来电通知直接接听；
- 内置 Android 全品牌保活引导（自动识别小米 HyperOS/MIUI、华为 HarmonyOS/EMUI、荣耀 MagicOS、OPPO/一加/realme ColorOS、vivo/iQOO OriginOS、三星 One UI、魅族 Flyme 与原生 Android，直达对应省电策略、自启动/后台管理、锁屏/悬浮窗与全屏通知设置，并核验电池无限制、小米 `MILLET_NO_RESTRICT_APP` 与系统后台限制状态），展示 Android 11+ 历史退出原因诊断，并提供“5 秒后触发锁屏来电”自测按钮。

### 一台备用机，管多张卡

- 实体卡与 eSIM 混用，每张卡都有自己的号码、信号格数 / dBm、蜂窝制式、IMS 与 Wi-Fi Calling 状态；托管机电量和充电状态一并上报。
- **远程切换 eSIM**：在主力机上点“切换”，托管机自动亮屏、通过 SIM 卡 STK 菜单启用目标配置、切完息屏，并核实目标 ICCID 已激活、网络已注册后才报告成功。
- 每条短信和通话都记录当时使用的本机号码；未激活的卡禁止发信和拨号，避免静默换成另一张卡发送或拨出、产生意外扣费。
- 支持多台托管机（多线路），数据、接口与实时事件按线路完全隔离。

### 像原生 App 一样顺手

- 底部四个 Tab：电话 / 短信 / 通话 / 设置；单层页头，无双顶栏。
- 短信按号码聚合成会话，验证码自动识别为胶囊，一点即复制。
- 会话、写短信、编辑号码等二级页都写入历史记录，系统返回键行为符合预期。
- 浅色 / 深色主题，与 Android 状态栏同步；设置页内检查更新、一键下载新版客户端。

## 界面预览

| 拨号 | 短信会话 | 对话详情 | 通话记录 | 设备与 SIM |
| :---: | :---: | :---: | :---: | :---: |
| <img src="./docs/screenshots/dialer.png" width="160" alt="拨号" /> | <img src="./docs/screenshots/sms-list.png" width="160" alt="短信会话" /> | <img src="./docs/screenshots/sms-thread.png" width="160" alt="对话详情" /> | <img src="./docs/screenshots/calls.png" width="160" alt="通话记录" /> | <img src="./docs/screenshots/settings.png" width="160" alt="设备与 SIM" /> |
| <img src="./docs/screenshots/dialer-dark.png" width="160" alt="拨号（深色）" /> | <img src="./docs/screenshots/sms-list-dark.png" width="160" alt="短信会话（深色）" /> | <img src="./docs/screenshots/sms-thread-dark.png" width="160" alt="对话详情（深色）" /> | <img src="./docs/screenshots/calls-dark.png" width="160" alt="通话记录（深色）" /> | <img src="./docs/screenshots/settings-dark.png" width="160" alt="设备与 SIM（深色）" /> |

> 截图与动图均为脱敏演示数据，由 `scripts/capture-readme-media.mjs` 生成。锁屏全屏来电为 Android 原生界面，未包含在浏览器录制中。

## 工作方式

```text
主力机 PhoneLink 客户端 ──WSS 信令 + WebRTC 语音──▶ 自建服务端（Node.js + coturn）◀──WSS──  备用机托管 APK（插卡）
        锁屏来电 / 通知 / 控制台                      多线路路由、短信库、通话记录         实体卡 + eSIM，特权进程收发短信、桥接通话音频
```

## 仓库结构

```text
server/            Node.js 服务端（ESM + node:sqlite + ws + @roamhq/wrtc）
src/               React 19 + Vite PWA 前端（单层页头 + 四 Tab 原生移动交互、全屏二级页、深浅色主题）
host/              Android 托管 APK Gradle 工程（app.phonelink.host，插卡备用机特权进程）
client/            Android 主力机保活壳 APK Gradle 工程（app.phonelink.client，WSS 保活 + 锁屏来电 + WebView 桥接）
bridge/telephony/  托管 APK 特权进程复用的 Android 精确信令与通话音频逻辑
scripts/           host/client APK 构建、有线激活、ABI 校验、无 SIM TURN 双向媒体验证与 README 演示素材录制脚本
deploy/            Docker Compose 部署模板与 systemd 服务单元模板（根目录 Dockerfile 构建服务端镜像）
tests/             Node 后端/鉴权/多卡测试与 Java AudioPolicyRoute 单元测试
```

## 快速开发与运行

服务端需要 Linux、Node.js 22.18+ 与 npm；构建 APK 另需 JDK 21、Python 3、Android SDK Platform 36 与 platform-tools。以下命令均在仓库根目录的 Bash 中执行，手机端目前只构建 arm64-v8a。

### 1. 配置与启动服务端

```bash
cp config.example.yaml config.yaml
# 填写 server、admin（username/password）、auth.apiToken、telephony.iceServers 与 hosts[]
npm install
npm run build
npm run server
```

#### 设置或修改网页管理员密码

- 网页控制台与原生客户端使用 `admin.username` + `admin.password` 登录（网页默认下发 7 天 `HttpOnly` / `SameSite=Lax` / HTTPS `Secure` 会话 Cookie；原生客户端携带 `{ persistent: true }` 换取 365 天设备会话 Token，登录失败按 IP 限速）。
- 留空 `admin.password: ""` 时服务仍可正常启动（托管端连接与 Bearer API 不受影响），网页登录将提示「管理员密码未配置」。
- 设置或修改密码：将 `config.yaml` 中的 `admin.password` 改为新的明文密码（UTF-8 不超过 72 字节），重启服务后会自动以 bcrypt cost 12 生成哈希并原子写回原字段（保留注释与其他配置）；也可直接填写合法的 `$2a$` / `$2b$` / `$2y$` 哈希。

#### 从手机访问服务

服务需要可从手机访问的域名与受信任的 HTTPS 证书。以下 Nginx 片段适用于直接接收客户端连接的 HTTPS server 块，网页与两个 WebSocket 路径共用同一域名：

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 3600s;
    proxy_buffering off;
}
```

`telephony.iceServers` 中的示例 TURN 地址、用户名和密码需替换为真实可用的中继配置，并确认主力机与托管机都能访问 TURN 服务、中继端口范围已放行。网页能打开不代表语音可用，建议先运行「测试与验证」中的无 SIM 媒体验证。

#### 开发调试

开发调试可使用 tmux 管理脚本（会话名 `phonelink-dev`，包含 `server` 与 `web` 两个热重载窗口）。Vite 开发代理与 `health` 命令默认指向 `8080`，`config.yaml` 使用其他端口时通过 `PHONELINK_PORT` 指定：

```bash
./tmux-dev-manager.sh start    # start | stop | restart | status | health | attach
```

修改 `config.yaml`、依赖或监听地址后需重启服务进程。

### 2. HTTP API 与 WebSocket 入口

- `GET /health`：公开健康检查，返回 `{ ok, hostsOnline, hostsTotal }`。
- 认证接口：`GET /api/auth/me`、`POST /api/auth/login`（支持 `{ persistent: true }` 签发 365 天设备 Token）、`POST /api/auth/logout`（支持 Cookie 与 Bearer 撤销并踢断对应 WSS）。
- 以下业务接口同时支持**网页登录 Cookie 会话**与 **`Authorization: Bearer <apiToken | persistentToken>`**：
  - `GET /api/hosts`：列出全部线路状态、电量/充电、SIM 信号/蜂窝/IMS/Wi-Fi Calling 状态与合并后的号码配置（`profiles`）；
  - `GET /api/hosts/:hostId/status`：单线路实时状态与远程切卡能力（`switchCapability`）；
  - `GET /api/hosts/:hostId/profiles`、`PUT /api/hosts/:hostId/profiles/:profileId`、`DELETE /api/hosts/:hostId/profiles/:profileId`：按设备与稳定配置身份（`profileId` / `iccid`）隔离的本机号码读取与人工绑定管理；
  - `POST /api/hosts/:hostId/profiles/:profileId/switch`：非激活号码显式确认切换（需 `{ confirm: true }` 与合法 18–22 位目标 ICCID，内置 15 秒单主机冷却保护，返回严格区分激活与业务注册的结果）；
  - `GET /api/hosts/:hostId/sms?limit=30&beforeId=&q=&number=&localProfileId=&localNumber=&sync=1`：读取/搜索/按本机号码筛选缓存短信（保留本机号码归属快照，`sync=1` 时向设备同步）；
  - `GET /api/hosts/:hostId/sms/:id`：按短信 ID 读取单条短信详情（供推送通知深链直达）；
  - `POST /api/hosts/:hostId/sms`：发送短信（支持幂等 `id` 与 `profileId` / `subscriptionId`，未激活卡拒绝发送，禁止静默回退错卡）；
  - `GET /api/hosts/:hostId/calls?limit=30&beforeId=&localProfileId=&localNumber=`：通话记录（含本机号码归属快照与筛选）；
  - `POST /api/hosts/:hostId/call/dial` / `answer` / `hangup`：发起呼叫（支持 `profileId` / `subscriptionId` 严格映射 `PhoneAccountHandle`，禁止静默回退错卡）、接听、挂断；
  - `GET /api/config/ice`：获取 WebRTC ICE/TURN 配置；
  - `GET /api/client/apk/info`、`GET /api/client/apk`：查询最新版本并下载带版本号的 Android 保活客户端安装包（`phonelink-client-v<versionName>.apk`）。
- `WSS /ws/client`：网页与主力机保活壳实时信令与 WebRTC 媒体协商通道（自动校验会话 Cookie，也兼容首帧 `{ t: "auth", token }`，支持长期设备 Token 与 `apiToken`）。
- `WSS /ws/host`：Android 托管 APK 主动上行通道（首帧 `{ v: 2, t: "auth", hostId, token }`）。

### 3. 构建与激活托管 APK（插卡备用机）

```bash
export JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk
# 可选：复制 host/host.local.properties.example 为 host/host.local.properties 预置 origin/hostId/token
./scripts/build-host.sh
adb install -r host/app/build/outputs/apk/debug/app-debug.apk
```

安装后（以及手机每次重启后）经 USB 执行有线激活命令，激活后即可拔线运行：

```bash
adb shell "$(cat scripts/activate-host.sh)"
```

激活命令同时授予 Android 13+ 的通知权限。托管服务始终以前台服务运行，但通知权限被拒时系统会隐藏其常驻通知；HyperOS 等 ROM 安装后可能默认拒绝，不影响功能，补授权后在服务下次启动时显示。若需使用远程 STK 切卡，建议关闭托管机锁屏密码以支持息屏自动唤醒切卡。

维护命令（仅接受 shell UID，不返回业务 Binder；`status` 同时返回 Android 11+ 最近退出原因 `exitReasons`）：

```bash
adb shell content call --uri content://app.phonelink.host.bridge --method status
adb shell content call --uri content://app.phonelink.host.bridge --method deactivate
```

### 4. 构建与使用 Android 主力机保活壳 APK

面向各类 Android 主力机（自动适配小米、华为、荣耀、OPPO/一加/realme、vivo/iQOO、三星、魅族及原生 Android），提供常驻 WSS 保活、周期自愈看门狗、锁屏全屏来电外放响铃、通话原生免提与内置 WebView 控制台：

```bash
export JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk
# 可选：复制 client/client.local.properties.example 为 client/client.local.properties
./scripts/build-client.sh
adb install -r client/app/build/outputs/apk/debug/app-debug.apk
```

构建完成后，也可直接登录网页控制台进入底部「设置」页下载 `phonelink-client-v<versionName>.apk` 安装；已安装客户端后，在「设置 → 检查更新」对比版本号并在确认后一键下载覆盖升级。

首次打开客户端输入服务端地址与管理员账号密码即可完成登录；随后进入底部「设置 → 后台保活与锁屏来电引导」按当前机型完成 4 项系统保活配置（电池无限制、自启动/后台管理、锁屏显示或悬浮窗、全屏来电通知），并在最近任务中锁定应用，最后点击「5 秒后触发锁屏来电测试」锁屏验证即可。

## 测试与验证

```bash
npm test                                                              # 后端配置、鉴权、协议、诊断、多线路隔离单测
npm run build                                                         # TypeScript 严格检查与前端打包
node --experimental-sqlite scripts/test-turn-media.js config.yaml     # 无 SIM 强制公网 TURN 双向 Opus 验证
```

## 首次验收

1. 登录后在「设置」页确认托管机在线，核对每个卡槽对应的本机号码；系统读不到号码时可手动绑定。多台托管机分别检查。
2. 用自己的测试号码验证短信收件归属与原卡回复，通话时确认两端都能听到对方声音。
3. 远程切换 eSIM 前确认托管机已解锁（或未设锁屏密码）、无通话、Wi-Fi 稳定且目标 ICCID 正确。切换时两张卡都可能重新注册网络；超时后先查看实际激活状态，不要连续重复操作。
4. 停用时执行上文的 `deactivate` 命令并在应用中停止托管。不要把 `config.yaml`、数据库、调试日志、密钥或预置了凭据的 APK 发布出去。

## 兼容性与使用条件

| 能力 | 使用条件 |
| --- | --- |
| 双向通话 | 依赖系统电话信令与通话音频路由，不同厂商、ROM 与版本可能有差异，建议先在自己的设备上测试双向人声。 |
| 收发短信 | 需要运营商开通对应业务。系统读不到本机号码时，可在「设置」页手动绑定。 |
| 远程切换 eSIM | 通过 SIM 卡 STK 菜单切换，已在 Redmi K40（HyperOS / Android 13）+ BeeSIM V1.3.6 上实测往返切换；需托管机已解锁且菜单匹配，切卡时可能短暂断网。 |
| Wi-Fi Calling | 可查看注册状态，实际能否使用取决于运营商、设备与网络。 |
| 实时提醒 | 安装 Android 客户端并完成保活设置后可锁屏接收；仅使用网页时需页面保持连接。 |

> 只在自己拥有或获准管理的设备上使用。托管机通过 ADB 激活具有 shell 权限的进程，服务端能读取短信并处理通话音频，请使用可信服务器并妥善保管凭据。电话、短信与漫游仍按运营商套餐计费。

## 生产部署

推荐以 Docker Compose 运行服务端：部署目录放 `docker-compose.yml`（模板见 `deploy/docker-compose.yml`）、`config/config.yaml` 与 `data/`，源码检出到其下的 `source/` 并由根目录 `Dockerfile` 构建镜像。

```bash
mkdir -p /opt/phonelink && cd /opt/phonelink
git clone https://github.com/shellus/phonelink.git source
cp source/deploy/docker-compose.yml . && mkdir -p config data
cp source/config.example.yaml config/config.yaml   # 填写真实值，stateDbPath 改为 /data/phonelink.db，server.host 改为 0.0.0.0
chown -R 1000:1000 config data                     # 容器内以 node 用户（UID 1000）运行
docker-compose build && docker-compose up -d
```

- `config/` 以目录挂载：管理员明文密码首次启动时会原子写回 bcrypt 哈希。
- 客户端 APK 在宿主机构建，`source/client/app/build/outputs/apk` 只读挂载进容器，重新构建后无需重建镜像即可下载。
- 模板默认加入外部 Docker 网络 `nginx`，由反向代理按容器名访问；不使用容器网络时改为映射端口。
- TURN 中继（如 coturn）需要宿主机网络与 UDP 端口段，建议直接运行在宿主机。
- 不使用容器时，可参考 `deploy/phonelink.service` 以 systemd 运行。

## 与同类方案对比

| | PhoneLink | [SmsForwarder](https://github.com/pppscn/SmsForwarder) | [SMS Gateway for Android](https://github.com/capcom6/android-sms-gateway) | [KDE Connect](https://kdeconnect.kde.org/) | [Microsoft 手机连接](https://support.microsoft.com/help/4531605) |
| --- | :---: | :---: | :---: | :---: | :---: |
| 远程收发短信 | ✅ | ✅ 转发 + 远程发信 | ✅ API | ✅ 同一局域网 | ✅ |
| 跨公网双向语音通话 | ✅ | ❌ 仅来电提醒 | ❌ | ❌ 仅来电提醒 | ⚠️ 需蓝牙近距离 |
| 主力机锁屏全屏来电 | ✅ | ❌ | ❌ | — 桌面端 | — 桌面端 |
| 远程切换 eSIM | ✅ | ❌ | ❌ | ❌ | ❌ |
| 完全自建、无第三方推送 | ✅ | ⚠️ 依赖所选推送渠道 | ✅ 本地模式 | ✅ | ❌ |

PhoneLink 只做双向短信和真人双向通话，不做通知转发、邮件推送或 AI 代接；需要把短信转发到 IM / Webhook 的场景，SmsForwarder 更合适。

## 兼容性反馈与许可证

在其他机型上跑通后，欢迎[提交兼容性反馈](https://github.com/shellus/phonelink/issues)，附上机型、Android / ROM 版本，以及收发短信、双向人声与切卡各自的测试结果；提交前请移除手机号、短信正文、卡片标识与令牌。

PhoneLink 原创代码采用 [MIT 许可证](LICENSE)。随仓库分发的 Gradle Wrapper 采用 [Apache-2.0](LICENSES/Apache-2.0.txt)，其他依赖各自遵循上游许可证。
