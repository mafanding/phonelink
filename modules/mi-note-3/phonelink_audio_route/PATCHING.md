# phonelink_audio_route — 补丁说明（Mi Note 3 / jason）

本模块让 Mi Note 3（LineageOS 22.2 / Android 15）具备 `AUDIO_OUTPUT_FLAG_INCALL_MUSIC` 输出，并把
`Telephony Tx`（蜂窝上行）接到该输出，使 PhoneLink 服务端注入的语音能进入运营商通话上行。

## 依赖的原始厂商文件

以下文件不随仓库分发，需要从目标机同版本 ROM 取得（例如 `adb shell su -c cat /vendor/...`）：

- `/vendor/etc/audio_policy_configuration.xml`
- `/vendor/lib/hw/audio.primary.sdm660.so`（32 位）
- `/vendor/lib64/hw/audio.primary.sdm660.so`（64 位）

## 改动内容

1. `audio_policy_configuration.xml`：在 `voice_tx` 后新增 `incall_music_uplink` mixPort（`flags=AUDIO_OUTPUT_FLAG_INCALL_MUSIC`），并把 `Telephony Tx` 的路由源改为 `voice_tx,incall_music_uplink`。
2. `audio.primary.sdm660.so`（32/64 位）：在 PCM device 表中找到小端 16 字节表项 `(1, 1, 35, 35)`，把第 2 对 `35, 35` 改为 `1, 1`，让 incall music 上行走可用的 PCM 设备（改动 8 字节）。
3. `system.prop`：`vendor.audio.feature.incall_music.enable=true`。

## 复现构建

```bash
cd modules/mi-note-3/phonelink_audio_route
./build_patch.py orig/audio_policy_configuration.xml orig/audio32.primary.sdm660.so orig/audio.primary.sdm660.so
```

## 校验和（SHA-256，已入库的补丁产物）

```
454f3fa28d1c32f040c43fd5d013802945f70586dc14d874de628fa514986380  system/vendor/etc/audio_policy_configuration.xml
85b325ed0990885858611018d2b8cd03740c110ef4f11f29d67859a4ab4f3db1  system/vendor/lib/hw/audio.primary.sdm660.so
148983acc796c8d5d001fc43112fc13d22dea78ebc5a613e585ec475b2a8580a  system/vendor/lib64/hw/audio.primary.sdm660.so
```

## 验证

```bash
adb shell su -c 'getprop vendor.audio.feature.incall_music.enable'   # true
adb shell su -c 'dumpsys media.audio_policy | grep -n incall_music'  # 可见 incall_music_uplink 输出
```

更换 ROM / OTA 升级后，厂商 XML 或 HAL 文件可能变化，必须重新执行 `build_patch.py` 并重新验证。
