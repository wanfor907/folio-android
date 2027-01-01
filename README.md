# Folio 安卓版

这是 [proclus381/folio](https://github.com/proclus381/folio/tree/791256d493a0b40a3f3dea04e787083a612f6a06) 的非官方 Android 适配版。应用支持在本地管理和阅读电子书，提供简体中文与英文界面、底部阅读工具和日夜外观。

## 下载安装

在 [最新正式版](https://github.com/wanfor907/folio-android/releases/latest) 的 Assets 中下载以 `.apk` 结尾的安装包。需要 Android 10 或更新系统及支持 WebGL 2 的系统 WebView。

- 已安装同一签名的旧版时，建议先在设置中备份书库，再打开 APK 选择「更新」。请保留旧应用和数据。
- 从 1.0.11 起，点右下角齿轮，打开「关于 → 检查更新」。有新版时可查看说明、下载及安装。首次可能需要在 Android 中允许 Folio 安装应用，最后一步由系统请求确认。
- 从 1.0.12 起，Folio 默认在启动时通过 GitHub 检查更新。发现新版时，可选「稍后」或「查看更新」。在「设置 → 关于」关掉「启动时自动检查更新」后，仍可手动检查。
- 从 1.0.13 起，点「跳过此版本」后，启动时不再提醒这一版。在「关于」页仍能手动检查并安装，后续版本仍会提醒。
- 从 1.0.14 起，可在「设置 → 关于」查看已跳过的版本号。点「取消跳过」后，若自动检查已开启，下次启动时会再次提醒仍可用的这一版。
- 安装前会核对大小、SHA-256、包名、版本和签名证书。更新检查无需上传书库。离线时仍可查看当前版本和更新日志。

## 源码与构建

每个正式版附带一份完整的 `Folio-<版本号>-source.zip`，其中包含对应的上游源码和 Android 适配代码。也可使用下面的命令同时克隆本仓库和固定版本的上游子模块。

```sh
git clone --recurse-submodules https://github.com/wanfor907/folio-android.git
```

详见 [Android 构建与测试说明](android/README.md) 和 [完整更新日志](android/changelog.json)。独立构建使用自己的签名，无法直接覆盖本仓库发布的签名 APK。

## 版权与许可

Folio 原作 © 2026 proclus381。Android 适配修改于 2026 年 12 月 30 日至 2027 年 1 月 1 日。原作及适配代码按 [GPL-3.0-only](LICENSE) 分发，不附带担保。字体、素材和第三方库的许可见 [版权说明](COPYRIGHT) 及完整源码包中对应的文件。

## English

An unofficial Android adaptation of Folio. Download the APK and the matching full source archive from [Releases](https://github.com/wanfor907/folio-android/releases/latest). Starting with 1.0.11, use **Settings → About → Check for updates**. As of 1.0.12, Folio also checks GitHub at launch and prompts you only if an update is available. To disable automatic checks, turn off **Check for updates at launch** in **Settings → About**. Starting with 1.0.13, choose **Skip this version** to silence reminders for that release. You can still check for it manually, and the next version will trigger a new prompt if automatic checks are enabled. Starting with 1.0.14, **Settings → About** shows the skipped version. Choose **Undo skip** to restore its reminder at the next launch if the version is still available and automatic checks are on. Folio verifies the download and requests installation through Android. Back up your library before updating and keep the previous installation in place.
