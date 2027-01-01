# 设备模块（Magisk / 系统钩子）

这里持久化 PhoneLink 托管机所需的机型专属模块源码、批量装机模板与设备配置记录。
**所有模块按机型分目录**，便于批量装机与回溯：

```
modules/
  README.md                    # 本文件：总则、机型矩阵、新增机型流程
  mi-note-3/                   # 小米 Note 3 (jason)
    README.md                  # 机型说明、模块清单、已配置设备记录、验证命令
    charge_guard/              # 防鼓包停充迟滞模块源码
    phonelink_audio_route/     # 通话上行音频路由模块（含补丁产物与复现脚本）
    phonelink_autoboot/        # 插电断电恢复自动启动（charger 模式 init 钩子）
    scripts/
      install.sh               # adb 安装指定/全部模块
      provision.sh             # 新机一键配置模板（host APK + 模块 + host 参数 + 权限）
      99-phonelink-host.sh     # Magisk service.d 开机激活托管脚本
    templates/
      host.xml.template        # 托管 APK shared_prefs 模板（占位符，不含真实凭据）
```

## 机型与模块矩阵

| 机型 | 代号 / ROM / Magisk | 模块 | 作用 |
| --- | --- | --- | --- |
| Mi Note 3 | `jason` / LineageOS 22.2（Android 15） / Magisk 31.1 | `charge_guard` v1.0 | 80–95% 停充迟滞防鼓包（`battery/input_suspend`） |
| Mi Note 3 | 同上 | `phonelink_audio_route` v1 | 增加 `AUDIO_OUTPUT_FLAG_INCALL_MUSIC` 输出并路由到 Telephony Tx |
| Mi Note 3 | 同上 | `phonelink_autoboot` v1.0 | 充电模式下断电恢复后自动重启进入 Android |

## 新增机型 / 新模块约定

1. 新建 `modules/<机型代号>/` 目录，并写 `README.md` 标注：机型全称、代号、ROM / Android / Magisk 版本、模块清单与验证命令、已配置设备记录。
2. 每个模块一个独立目录，遵循 Magisk 模块格式：`module.prop` + 可选 `service.sh` / `system/` / `system.prop` / `uninstall.sh`；`module.prop` 的 `description` 里写明适用机型。
3. 附上 `scripts/install.sh` 与 `scripts/provision.sh` 模板，统一走 adb + Magisk root。
4. **禁止提交**真实 `config.yaml`、`host.xml`、host token、域名凭据或设备日志；模板只放占位符。
5. 机型专属的系统级文件（例如需要写入真实 `/system` 的 init 钩子、打过补丁的厂商 HAL）放在对应模块目录并写清补丁来源与校验和（参考 `mi-note-3/phonelink_audio_route/PATCHING.md`）。
6. 每配置一台新设备，在该机型 `README.md` 的「已配置设备记录」表中追加一行（serial、hostId、装过的模块、日期与特殊备注）。
