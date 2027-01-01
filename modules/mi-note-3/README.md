# 小米 Note 3（Mi Note 3 / jason）托管机模块

- 机型：小米 Note 3（`jason`，`lineage_jason`，arm64-v8a）
- ROM：LineageOS 22.2（Android 15 / API 35，`lineage_jason-userdebug`）
- Root：Magisk 31.1（`31.1:MAGISK:R`，boot 分区方案），内核 4.4.302
- 权限：SELinux Enforcing；system-as-root（`/` 即 system 分区，ext4）；`/system` 可 `mount -o rw,remount /` 写入（本 ROM 未启用 dm-verity 拦截）。该写入会落盘到真实分区，**OTA / 重刷 ROM 后会丢失，需要重新执行安装脚本**。

## 模块清单

| 模块 id | 版本 | 作用 | 安装位置 | 备注 |
| --- | --- | --- | --- | --- |
| `charge_guard` | v1.0 | 防鼓包：电量 ≥95% 通过 `/sys/class/power_supply/battery/input_suspend=1` 停充，≤80% 恢复；每 10s 轮询；日志 `/data/adb/modules/charge_guard/charge_guard.log` | `/data/adb/modules/charge_guard/` | 阈值在 `charge_guard.conf`（`STOP_LEVEL` / `RESUME_LEVEL` / `POLL_INTERVAL`）；`service.sh` 由 Magisk late_start 服务启动 |
| `phonelink_audio_route` | v1 | 增加 `AUDIO_OUTPUT_FLAG_INCALL_MUSIC` 输出 `incall_music_uplink` 并路由到 `Telephony Tx`；`system.prop` 设 `vendor.audio.feature.incall_music.enable=true`；替换 32/64 位 `audio.primary.sdm660.so` 与 `audio_policy_configuration.xml` | `/data/adb/modules/phonelink_audio_route/` | 需重启生效；补丁来源与校验和见 `phonelink_audio_route/PATCHING.md`；升级 ROM 后必须重新生成/核对 |
| `phonelink_autoboot` | v1.0 | 插电状态下意外断电后，设备上电进入 charger 模式时自动 `sys.powerctl=reboot` 重启进入 Android（暖重启保持充电，bootloader 按正常启动处理） | 模块记录：`/data/adb/modules/phonelink_autoboot/`；实际钩子：`/system/etc/init/phonelink_autoboot.rc`（真实 `/system` 分区，label `u:object_r:system_file:s0`） | **Magisk 30.7+ 在 charger 模式会跳过加载 Magisk / overlay.d**（commit `b55f597cc`），所以不能作为普通 Magisk overlay 生效；必须写真实 `/system/etc/init`（Android init 会目录扫描该路径）。移除模块时由模块内 `uninstall.sh` 清理 `/system` 文件 |

已确认存在但**不属于本仓库维护**的模块（装机时若出现可清理）：

- `charge_pilot`（第三方预测温控充放模块）— 已标记 `remove`，重启后由 Magisk 移除。
- `hosts`（Magisk 内置 Systemless Hosts）— 已标记 `remove`，重启后由 Magisk 移除。

## 已配置设备记录

| serial | 机型 | hostId | 已安装模块 | 配置日期 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `789c***` | Mi Note 3 (jason) | `line-1` | `charge_guard` v1.0、`phonelink_audio_route` v1、`phonelink_autoboot` v1.0（另含 host APK + `99-phonelink-host.sh` + `/data/adb/phonelink/activate-host.sh`） | 2027-01-01 | LineageOS 22.2 / Android 15 / Magisk 31.1；已验证 autoboot 充电模式自动重启（见下） |
| `74a7***` | Mi Note 3 (jason) | `line-2` | `charge_guard` v1.0、`phonelink_audio_route` v1、`phonelink_autoboot` v1.0（另含 host APK + `99-phonelink-host.sh` + `activate-host.sh`） | 2027-01-01 | 原已装 charge_guard/audio_route（与仓库校验和一致）并配置 line-2；本次补装 autoboot，实测断电约 21s 自动重启回 Android |
| `6321***` | Mi Note 3 (jason) | `line-4` | `charge_guard` v1.0、`phonelink_audio_route` v1、`phonelink_autoboot` v1.0（另含 host APK + `99-phonelink-host.sh` + `activate-host.sh`） | 2027-01-01 | 原已装 charge_guard/audio_route（与仓库校验和一致）并配置 line-4；本次补装 autoboot，实测断电离线约 8s、约 32s 后回到 Android，`boot_completed=1` |

> 新增设备时复制本表追加一行即可。

## 安装 / 批量装机

依赖：macOS/Linux + `adb`，设备已授权 USB 调试并授予 Magisk superuser 权限给 Shell。

```bash
cd modules/mi-note-3

# 1) 只装/重装模块（全部或指定 module id）
./scripts/install.sh <serial> all
./scripts/install.sh - phonelink_autoboot     # "-" 自动选择第一台已授权设备

# 2) 新机完整配置模板（安装 host APK、模块、host 连接参数、权限与锁屏设置）
SERIAL=<serial> \
HOST_ID=line-1 \
HOST_ORIGIN=https://<你的服务端域名> \
HOST_TOKEN=<config.yaml 中该 host 的 token> \
./scripts/provision.sh

# 3) 重启生效
adb -s <serial> reboot
```

说明：

- `provision.sh` 会把 `host.xml`（含 token）只写入本机 `mktemp` 临时文件（600 权限）并推送到
  托管 APK 的私有 `shared_prefs/`，不会写入仓库或日志；仓库内只保留 `templates/host.xml.template`。
- `charge_guard`、`phonelink_audio_route` 是标准的 Magisk 模块安装（`/data/adb/modules/<id>`）。
- `phonelink_autoboot` 除在 `/data/adb/modules/` 留下记录外，还会通过 `device-install-autoboot.sh`
  remount `/` 读写后安装 `/system/etc/init/phonelink_autoboot.rc`，并恢复只读挂载。

## 验证命令

```bash
# 模块列表
adb shell su -c 'ls -la /data/adb/modules'

# 音频路由模块
adb shell su -c 'getprop vendor.audio.feature.incall_music.enable'           # true
adb shell su -c 'dumpsys media.audio_policy | grep -n incall_music'          # 出现 incall_music_uplink

# 防鼓包模块
adb shell su -c 'tail -5 /data/adb/modules/charge_guard/charge_guard.log'
adb shell su -c 'cat /sys/class/power_supply/battery/capacity /sys/class/power_supply/battery/input_suspend'

# autoboot 钩子
adb shell su -c 'ls -laZ /system/etc/init/phonelink_autoboot.rc; cat /system/etc/init/phonelink_autoboot.rc'

# autoboot 实测（保持 USB/充电线连接）：
adb -s <serial> shell su -c 'reboot -p'
# 预期：设备进入充电模式后自动重启回 Android，adb 重新枚举，sys.boot_completed=1
```

2027-01-01 实测结果（Mi Note 3，真实 serial 见本地 `devices.local.md`）：USB 连接状态下执行 `reboot -p` 约 18s 后进入 charger 模式并自动触发 `sys.powerctl=reboot`，约 42s 回到 Android（`sys.boot_completed=1`、`ro.bootmode=unknown`、uptime 归零）；重启后 `/system` 已恢复 `ro` 挂载，`/system/etc/init/phonelink_autoboot.rc` 仍在且 label 为 `u:object_r:system_file:s0`；`charge_guard` 服务自动启动（cap=92%、`input_suspend=0`、Charging）；`vendor.audio.feature.incall_music.enable=true`；host APK 正常运行；`charge_pilot` 与 `hosts` 按 `remove` 标记已被 Magisk 清除。目前 `/data/adb/modules/` 仅保留 `charge_guard`、`phonelink_audio_route`、`phonelink_autoboot` 三个模块。

另一台 Mi Note 3（脱敏 serial `74a7***`，hostId `line-2`）也已于 2027-01-01 完成同套模块：原 `charge_guard` / `phonelink_audio_route` 文件与仓库 SHA-256 完全一致，补装 `phonelink_autoboot` 后实测 `reboot -p`（USB 连接）约 21s 自动回到 Android（`boot_completed=1`，主机 uptime 归零），重启后 `/system` 恢复 ro、`charge_guard` 服务启动（cap=89%、Charging、`input_suspend=0`）、`vendor.audio.feature.incall_music.enable=true`、host APK（含 privileged 进程）运行正常。

第三台 Mi Note 3（脱敏 serial `6321***`，hostId `line-4`）同样于 2027-01-01 完成：原 `charge_guard` / `phonelink_audio_route` 哈希与仓库一致，补装 `phonelink_autoboot` 后实测 `reboot -p`（USB 连接）离线约 8s、约 32s 后回到 Android（`boot_completed=1`、uptime 归零）；重启后 `/system` 恢复 ro、`phonelink_autoboot.rc` 仍在、`charge_guard` 服务启动（cap=65%、Charging、`input_suspend=0`）、`vendor.audio.feature.incall_music.enable=true`、host APK 运行正常。

## 故障排查 / 注意事项

- **autoboot 在 Android 15 + Magisk 31 的坑**：Magisk ≥30.7 的 `magiskinit` 在 `androidboot.mode=charger` 时直接 `recovery_or_charger()` 恢复 stock init 并中止，不加载 Magisk、不解析 `overlay.d/*.rc`，因此任何依赖 Magisk 运行的模块/overlay 在 charger 模式都不可用。只能写真实 `/system` 的 init 配置。
- **`/system` 写入风险**：脚本会短暂 remount `/` 为 rw 并恢复 ro；请勿在写文件过程中断电。后续 ROM OTA 会覆盖 `/system/etc/init/phonelink_autoboot.rc`，此时重新运行 `./scripts/install.sh <serial> phonelink_autoboot` 即可。
- **防鼓包与断电**：`charge_guard` 的停充态是运行时 sysfs 状态，重启后驱动恢复默认（继续充电）；断电恢复重启进入 Android 后 `service.sh` 会自动重新接管。若断电发生在停充态（80–95% 之间），设备会消耗电池电量直至电池完全耗尽；恢复供电后由 `phonelink_autoboot` 拉起。
- **音频模块**：更换 LineageOS 版本后 `/vendor` 内 HAL / policy 文件可能变化，先核对 `/vendor` 文件哈希并用 `phonelink_audio_route/build_patch.py` 重新生成补丁，再重启验证 `dumpsys media.audio_policy`。
- **不要提交**设备上的 `/data/data/app.phonelink.host/shared_prefs/host.xml`、token、真实域名与服务端配置。
