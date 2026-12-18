# PhoneLink 部署和接口指南

[返回项目首页](../README.md)

## 开始前

服务端使用 Linux、Node.js 22.18+ 和 npm。构建 APK 另需 JDK 21、Python 3、Android SDK Platform 36 和 platform-tools。以下命令均在仓库根目录的 Bash 中运行。手机端目前只构建 arm64-v8a。

## 仓库结构

```text
server/            Node.js 服务端（ESM + node:sqlite + ws + @roamhq/wrtc）
src/               React 19 + Vite PWA 前端（深浅色主题、URL 查询状态、全局音频保活）
host/              Android 托管 APK Gradle 工程（app.phonelink.host）
bridge/telephony/  托管 APK 特权进程复用的 Android 精确信令与通话音频逻辑
scripts/           APK 构建、激活、ABI 校验与无 SIM TURN 双向媒体验证脚本
deploy/            systemd 服务单元模板
tests/             Node 后端测试与 Java AudioPolicyRoute 单元测试
```

## 快速开发与运行

### 1. 配置与启动服务端

```bash
umask 077
cp config.example.yaml config.yaml
openssl rand -hex 32  # 写入 auth.apiToken
openssl rand -hex 32  # 写入 hosts[0].token，不能与上面相同
${EDITOR:-vi} config.yaml
# 填写 server、admin（username/password）、auth.apiToken、telephony.iceServers 与 hosts[]
npm ci
npm run build
npm run server
```

服务默认示例仅监听本机 127.0.0.1:8080。用 `curl http://127.0.0.1:8080/health` 检查启动结果。首次启动时设备在线数为 0 属正常现象。示例令牌占位符无法通过配置校验。每增加一部手机，增加一个独立的 hosts 条目，分别生成随机令牌。首次使用可以不填 profiles。

#### 从手机访问服务

为服务准备可从手机访问的域名和受信任的 HTTPS 证书。下面的 Nginx 片段适用于直接接收客户端连接的 HTTPS server 块，网页和两个 WebSocket 路径共用同一域名。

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

将 telephony.iceServers 中的示例 TURN 地址、用户名和密码替换为真实可用的中继配置。确认浏览器和托管手机都能访问 TURN 服务，且中继端口范围已放行。网页能打开不代表语音可用，建议先运行文末的无 SIM 媒体验证。

#### 设置或修改网页管理员密码

- 网页控制台使用 `admin.username` + `admin.password` 登录（登录后下发 `HttpOnly` / `SameSite=Lax` / HTTPS `Secure` 会话 Cookie，支持过期与退出登录，登录失败按 IP 限速）。
- 留空 `admin.password: ""` 时服务仍可正常启动（托管端连接与 Bearer API 不受影响），网页登录将提示「管理员密码未配置」。
- 设置或修改密码：将 `config.yaml` 中的 `admin.password` 改为新的明文密码（UTF-8 不超过 72 字节），重启服务后会自动以 bcrypt cost 12 生成哈希并原子写回原字段（保留注释与其他配置）；也可直接填写合法的 `$2a$` / `$2b$` / `$2y$` 哈希。

开发调试可使用 tmux 管理脚本（会话名 `phonelink-dev`，包含 `server` 与 `web` 两个热重载窗口）：

```bash
./tmux-dev-manager.sh start    # start | stop | restart | status | health | attach
```

修改 `config.yaml`、依赖或监听地址后需重启服务进程。

<a id="api"></a>

### 2. HTTP API 与 WebSocket 入口

- `GET /health`：公开健康检查，返回 `{ ok, hostsOnline, hostsTotal }`。
- 网页会话接口：`GET /api/auth/me`、`POST /api/auth/login`、`POST /api/auth/logout`。
- 以下业务接口同时支持**网页登录 Cookie 会话**与**机器调用 `Authorization: Bearer <apiToken>`**：
  - `GET /api/hosts`：列出全部线路状态、SIM/蜂窝/IMS Wi-Fi Calling 状态与合并后的号码配置（`profiles`）；
  - `GET /api/hosts/:hostId/status`：单线路实时状态与远程切卡能力（`switchCapability`）；
  - `GET /api/hosts/:hostId/profiles`、`PUT /api/hosts/:hostId/profiles/:profileId`、`DELETE /api/hosts/:hostId/profiles/:profileId`：按设备与稳定配置身份（`profileId` / `iccid`）隔离的本机号码读取与人工绑定管理；
  - `POST /api/hosts/:hostId/profiles/:profileId/switch`：非激活号码显式确认切换（需 `{ confirm: true }` 与合法 18–22 位目标 ICCID，通过特权进程从桌面直达 SIM 信息页并执行受保护 BeeSIM/STK 状态机切卡，飞行模式下自动临时关飞行模式且保持移动数据关闭、切完恢复并保活 Wi-Fi，返回严格区分激活与业务注册的结果）；
  - `GET /api/hosts/:hostId/sms?limit=30&beforeId=&q=&number=&localProfileId=&localNumber=&sync=1`：读取/搜索/按本机号码筛选缓存短信（保留本机号码归属快照，`sync=1` 时向设备同步）；
  - `POST /api/hosts/:hostId/sms`：发送短信（支持幂等 `id` 与 `profileId` / `subscriptionId`，未激活卡拒绝发送，禁止静默回退错卡）；
  - `GET /api/hosts/:hostId/calls?limit=30&beforeId=&localProfileId=&localNumber=`：通话记录（含本机号码归属快照与筛选）；
  - `POST /api/hosts/:hostId/call/dial` / `answer` / `hangup`：发起呼叫（支持 `profileId` / `subscriptionId` 严格映射 `PhoneAccountHandle`，禁止静默回退错卡）、接听、挂断；
  - `GET /api/config/ice`：获取 WebRTC ICE/TURN 配置。
- `WSS /ws/client`：网页实时信令与 WebRTC 媒体协商通道（自动校验会话 Cookie，也兼容机器首帧 `{ t: "auth", token }`）。
- `WSS /ws/host`：Android 托管 APK 主动上行通道（首帧 `{ v: 2, t: "auth", hostId, token }`）。

### 3. 构建与激活托管 APK

```bash
export JAVA_HOME=/path/to/jdk-21 ANDROID_HOME=/path/to/android-sdk
# 可选：复制 host/host.local.properties.example 为 host/host.local.properties 预置 origin/hostId/token
./scripts/build-host.sh
adb install -r host/app/build/outputs/apk/debug/app-debug.apk
```

打开手机端应用，填写 HTTPS 根地址（例如 `https://phone.example.com`，末尾不加斜杠）、与 hosts 条目匹配的 ID 和该设备的 token，点击「保存并启动托管」。机器 API 令牌不能用作设备令牌。允许应用后台运行和自启动。若构建时预置了令牌，请勿分发该 APK。

在手机上开启 USB 调试，连接可信电脑并确认授权，运行 `adb devices` 确认已连接目标手机。安装后（以及手机每次重启后）经 USB 执行有线激活命令，激活后即可拔线运行：

```bash
adb shell "$(cat scripts/activate-host.sh)"
```

激活命令同时授予 Android 13+ 的通知权限。托管服务始终以前台服务运行，但通知权限被拒时系统会隐藏其常驻通知；HyperOS 等 ROM 安装后可能默认拒绝，不影响功能，补授权后在服务下次启动时显示。

维护命令（仅接受 shell UID，不返回业务 Binder）：

```bash
adb shell content call --uri content://app.phonelink.host.bridge --method status
adb shell content call --uri content://app.phonelink.host.bridge --method deactivate
```

## 测试与验证

```bash
npm test                                                              # 后端配置、协议、多线路隔离单测
npm run build                                                         # TypeScript 严格检查与前端打包
node --experimental-sqlite scripts/test-turn-media.js config.yaml     # 无 SIM 强制公网 TURN 双向 Opus 验证
```

## 首次验收

1. 在浏览器登录，在「线路状态」确认设备在线，核对每个卡槽对应的本机号码。系统号码为空时可手动绑定。多部设备应分别检查。
2. 用自己的测试号码验证短信收件归属和原卡回复，通话时确认两端均能听见对方声音。
3. BeeSIM 需先确认设备已解锁、无通话、Wi-Fi 稳定且目标 ICCID 正确。建议先关闭移动数据和数据漫游。程序会尝试关闭移动数据、临时退出飞行模式，并在结束时尝试恢复飞行模式和 Wi-Fi。切换时两张卡都可能重新注册网络。超时后先查看实际激活状态，避免连续重复操作。
4. 如需停用，使用上面的 deactivate 命令并在应用中停止托管。不要将 config.yaml、数据库、调试日志、密钥或已预置凭据的 APK 发布到仓库。

## 生产部署

服务以宿主机 systemd 运行（模板见 `deploy/phonelink.service`），配合本机 `coturn.service` 与中央 Nginx 反向代理暴露 HTTPS/WSS。

使用 systemd 模板前，请创建对应的运行用户和组，核对 Node.js 路径、工作目录与配置权限。运行用户需要能写入数据库目录和配置文件所在目录，才能在首次启动时原子写回密码哈希。
