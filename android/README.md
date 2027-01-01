# Folio 安卓本地版

这个目录把 [proclus381/folio 的 791256d 版本](https://github.com/proclus381/folio/tree/791256d493a0b40a3f3dea04e787083a612f6a06) 制作为本地签名的安卓应用。上游提交对应桌面版 1.0.5。安卓版本为 1.0.14，沿用本项目的签名身份，未经上游官方签名。

安卓适配日期为 2026 年 12 月 30 日至 2027 年 1 月 1 日。上游 Folio 版权归 proclus381 所有。Folio 及本目录中的适配代码按 GPL-3.0-only 提供，不附带担保。完整条款和各项第三方声明见 [LICENSE](../folio/LICENSE) 和 [COPYRIGHT](../folio/COPYRIGHT)。原有字体、素材和第三方库保留各自的许可证。

## 1.0.14 的使用与升级

从 1.0.10 或更早版本升级时，请先从 [GitHub Releases](https://github.com/wanfor907/folio-android/releases/latest) 下载新版 APK，直接安装一次。1.0.11 起可以打开「设置 → 关于 → 检查更新」。若有更高版本，先查看版本号、大小和更新说明，再选择「下载并安装」。下载中可取消。设备首次要求授权时，点「允许安装」，在安卓设置中允许 Folio 安装应用，返回后在系统对话框确认更新。拒绝授权或取消不会卸载旧版。详见 [Android 的安装来源授权说明](https://developer.android.com/distribute/marketing-tools/alternative-distribution)。

1.0.12 起默认在启动时自动检查更新，只有发现新版才弹窗。选择「稍后」即可继续使用，选择「查看更新」可查看版本详情并按上述流程下载。1.0.13 起可选择「跳过此版本」，以后启动时不再提醒这一版，发现后续新版仍会提醒。仍可在「设置 → 关于」手动查找并下载安装跳过的版本。已是最新版或检查失败时保持静默。可在「设置 → 关于」关闭或重新开启「启动时自动检查更新」，手动检查始终可用。

1.0.14 起，有已跳过的版本时，「设置 → 关于」会显示已跳过的版本号。点「取消跳过」会清除此记录。若已开启「启动时自动检查更新」，下次启动时可以再次收到同一版本的提醒。取消跳过不会更改自动检查开关，也不会开始下载。

自动和手动检查均通过 HTTPS 查询本仓库的最新正式版，下载使用 GitHub 下载服务。检查请求不包含书库、阅读进度或笔记。无法访问 GitHub 时可手动重试，或在能访问 GitHub 的设备上下载 APK 后传到手机。安装仍需在系统对话框确认。

点底部右侧的齿轮，选择「关于」即可查看当前版本和更新日志。最近两版默认展开，点击任一版本行即可展开或收起详情。日志随安装包离线提供，在「通用」切换界面语言后同步切换。早期四个安装包使用同一版本号 1.0.5，页面用构建序号区分。

从 1.0.5 的构建 4 起，每增加一项功能，补丁号加 1。1.0.6 至 1.0.9 的四项改进在 1.0.9 中合并交付。

| 计数 | 功能 | 用法 |
| --- | --- | --- |
| 1.0.6 | 界面语言 | 在右下角齿轮中选择简体中文或 English。首次按设备语言选择，中文设备使用简体中文，其他设备使用英文。书名、正文、用户书架和笔记保留原文。 |
| 1.0.7 | 玻璃质感 | 底栏叠加背景模糊、书封映色、弧面亮边和按压反光。正文保持原来的纸张渲染。 |
| 1.0.8 | 底部导航 | 书架和阅读导航移到底部，菜单向上展开。阅读时轻点页面中央可隐藏或唤回控件。搜索结果仍在上方。 |
| 1.0.9 | 日夜外观 | 在设置的「外观」中选择跟随系统、白天或夜间。默认跟随设备，固定选项优先。灯光与环境可分别调整两种外观下的墙面和深色书页。 |
| 1.0.10 | 关于 | 在「设置 → 关于」查看本机安装的版本及每一版的更新内容。 |
| 1.0.11 | 检查更新 | 在「关于」中手动查询正式版，下载、校验并交给系统安装。 |
| 1.0.12 | 启动时自动检查更新 | 默认开启，发现新版才提醒。在「设置 → 关于」可调整开关。 |
| 1.0.13 | 跳过此版本 | 在启动更新弹窗跳过当前提示的版本，仍可手动下载安装。 |
| 1.0.14 | 取消跳过 | 在「设置 → 关于」查看已跳过的版本号并取消跳过，开启自动检查时可恢复该版本的启动提醒。 |

Android 15 起，在三键导航下沿用设备的系统按键底色，即使应用手动选了相反的外观也保持按键清晰。手势条和状态栏按页面配色。两种导航的衬底行为见 [Android 的边到边显示说明](https://developer.android.com/about/versions/15/behavior-changes-15#edge-to-edge)。

同一台设备上，使用本项目原签名的旧版用户可以直接打开新版 APK 并选择「更新」。建议先在旧版设置底部的 Backup 导出书库。保留旧应用及其数据。换机时，在新设备导入备份 ZIP。

## 代码差异

原始仓库位于相邻的 `folio`，保持原样。新增的安卓代码都在本目录。

| 文件 | 用途 |
| --- | --- |
| `AndroidManifest.xml` 和 `res` | 声明应用、桌面入口、文件打开方式和自适应图标。图标复用上游的 512 像素原图。 |
| `src/…/MainActivity.java` | 管理系统 WebView、交互刷新率提示、系统栏、屏幕旋转、返回手势和文件选择器。 |
| `src/…/LibraryClient.java` | 通过固定 HTTPS 来源从 APK 内加载资源。限制脚本来源，保留上游目录及词典的 HTTPS 请求。 |
| `src/…/DocumentBridge.java` 和 `web/android.js` | 经系统文档选择器按授权目录导入，按块导出 PDF 或备份 ZIP，同步设备外观、启动配色和语言。 |
| `web/preferences.js` 和 `web/locale.js` | 在场景创建前读取外观与语言偏好，处理设置切换和动态界面翻译。 |
| `src/…/AppUpdates.java`、`UpdateSource.java`、`UpdateInstaller.java` | 检查当前版本、限制 HTTPS 下载来源、写入应用私有缓存、核对大小、SHA-256、应用标识、版本和签名，使用 Android 安装会话请求用户确认。 |
| [changelog.json](./changelog.json) | 「关于」页面的中英文更新记录。构建时核对清单，生成随 APK 分发的本地脚本。 |
| `web/android.css` | 隐藏网页专用提示，实现玻璃风格的导航、工具栏、菜单和窄屏布局。 |
| `web/display.js` | 负责按需绘制、动静分辨率切换和日照定时更新。 |
| `prepare-web.ps1` | 在打包副本中接入绘制调度、纹理缓存及 WebView PDF 兼容改动。匹配不到预期的上游代码时会中止。 |
| `build.ps1` | 编译、对齐、签名和检查 APK。在打包副本中引入安卓脚本与样式。 |
| `make-source.py` | 使用 Python 3.11 及以上，在原工作区执行 `python -X utf8 .\android\make-source.py .` 可从干净的上游 Git 仓库和安卓源码生成并逐项校验源代码 ZIP。 |
| `tests/chrome` | 生成无版权争议的测试文件，用本地 Chrome 在触屏尺寸下检查阅读器核心功能。 |

版本 10502 修正了 Android 16 自带 WebView 133 上书页一直模糊的问题。原版的辅助绘图线程在打开书本时可能一直没有响应，导致正文停留在占位图。构建时只在 APK 内的 js/pdfdoc.js 将 PAINTS_ITSELF 设为 false，改用 Folio 已有的 Canvas 路径。PDF.js 仍负责解析文档，上游文件保持不变。大幅扫描件在低性能设备上可能需要更多时间绘制。

版本 10503 保留上述修复。操作层采用受 [Apple Liquid Glass 材质设计](https://developer.apple.com/design/human-interface-guidelines/materials) 启发的 CSS 高光、边缘和背景模糊。正文没有玻璃滤镜，整屏面板使用实色底。系统报告需要更高对比度或降低透明度时，控件改用实色。此包在安卓上运行，不依赖苹果原生框架。

版本 10504 支持小米 14 与小米 15 Pro 共用同一安装包。应用依照 WebView 扣除系统栏、刘海和键盘后的可用尺寸排版。针对较窄的窗口，长双页页码分行，搜索词让出按钮空间，横屏画笔面板可滚动。封面上方位置不足时，书名会移到封面下方，短窗口的书架标签与按钮共用一行。翻页期间转屏只按当前运动精度调整一次画布，停稳后恢复静态精度。

Android 15 及更高版本在触控、滚轮或按键翻页时请求较高刷新率，静置约一秒、进入省电状态或失焦后恢复 WebView 的提示。其他版本沿用系统调度。实际帧率由屏幕模式、系统与 WebView 共同决定，详见 [Android 刷新率提示说明](https://developer.android.com/develop/ui/views/animations/adaptive-refresh-rate)。

普通光照下，页面稳定且待处理绘制结束后停止申请动画帧。触控、异步书页完成、缩放或恢复前台均可唤醒。烛火、雨和树影等动态光源仍会消耗资源。平移或缩放的速度与剩余距离均低于阈值时，视角直接落到目标位置，避免浮点误差导致额外绘制。

静止画布尽量按设备像素比绘制，通常上限为 460 万像素。在浏览器报告的设备内存档位不超过 2 GB 时采用 240 万像素上限。翻页、左右换页和书架滑动期间，画布临时以 195 万像素为目标，低内存设备为 52 万。每边保留至少 72% 的静态像素，运动结束后恢复。书写、使用放大镜或打开词典时保留静态精度。翻页投影采用较小的软阴影贴图。

书页、书名和书柜的长期纹理始终以静态比例为准。缓存优先保留当前跨页及前后各一跨，保护仍在翻动的书页。已被淘汰的缓存页不能触发重复读取。大型扫描件和低内存设备会减少远页预绘与额外的 PDF 副本。

网页以 `https://appassets.androidplatform.net/index.html?dev` 打开。这个地址在应用内直接映射到 APK 资源。查询参数沿用上游关闭 Service Worker 缓存的开关，避免升级时残留旧脚本。应用没有开启 WebView 远程调试。阅读进度、批注和书库存入应用私有的 WebView 数据区。

## 在 Windows 重建

使用 PowerShell 7、JDK 17、Android SDK Platform 36 和 Build Tools 36.0.0。在包含 `android` 与 `folio` 两个目录的根目录运行命令。源码 ZIP 未捆绑 JDK、Android SDK 或个人密钥。解压后可指定已装 SDK 与 JDK 的位置。

```powershell
chcp 65001 | Out-Null
pwsh -File .\android\build.ps1
# 在另一台机器上也可以显式指定工具路径
pwsh -File .\android\build.ps1 -SdkRoot "D:\Android\Sdk" -JdkRoot "C:\Program Files\Java\jdk-17"
```

输出为 `output\Folio-1.0.14.apk` 和 `output\folio-update.json`。脚本使用 AAPT2、javac、D8、zipalign 和 apksigner，通过清单、签名和资源校验后才写入目标位置。每次构建使用独立临时目录。签名和 ZIP 时间戳可能导致重建后的 APK 摘要不同。

默认签名身份保存在当前 Windows 用户的 `.android\folio-local` 下。首次构建自动创建 PKCS#12 文件，随机口令通过 Windows 当前用户的 DPAPI 加密保存。请保留这两项和原 Windows 用户环境。只把文件复制到其他电脑通常无法解密口令。不要向别人发送签名目录。

覆盖升级时保持包名 `io.github.proclus381.folio.local`、签名身份和上述 WebView 来源不变。当前为 1.0.14 和 11400，上一版为 1.0.13 和 11300。包名末段的 `.local` 用于保留应用身份。若系统提示签名冲突，请先核对安装包和签名。卸载或清除应用数据会移除本地书库。

## 每次更新

1. 在 `AndroidManifest.xml` 更新三段式 `versionName` 并提高 `versionCode`。构建和源码归档脚本按清单命名。
2. 在 `changelog.json` 数组最前面增加一条记录，保留以往版本。`version` 和 `code` 与清单一致，`date` 采用本地交付日（YYYY-MM-DD）。`zh-CN` 与 `en` 分别填写逐条对应的更新说明。多项功能合并交付时，在每条前注明对应的版本号。
3. APK 和源码包都会检查首条记录与清单是否相符。APK 构建还检查版本是否重复、代码是否倒序、日期是否有效，以及两种语言的条目是否非空且数量相同。打包后在「关于」复查当前版本和历史内容。
4. 发布正式版使用 `v<版本号>` 标签。将同一次构建的 `Folio-<版本号>.apk`、`Folio-<版本号>-source.zip`、`folio-update.json` 放到同一个正式 Release，三项齐全后再设为最新版本。更新清单含包名、版本号、代码、日期、大小、摘要及两种语言的说明。确认[最新清单](https://github.com/wanfor907/folio-android/releases/latest/download/folio-update.json)中的大小和摘要与下载的 APK 相符。构建不会自动上传文件。
5. 自行签名的版本只能覆盖本签名的安装包。维护独立分支时请相应更换 `UpdateSource.java` 的仓库路径和发布来源。

## 复查阅读器

使用 Node.js、Python 3.10 及以上、Google Chrome 和已安装的 `playwright` 模块。可将环境变量 `FOLIO_PLAYWRIGHT_PATH` 设为本机 Playwright 模块路径。若本机下载工具会接管本地 HTTP 的二进制文件，可启用测试脚本的本地 TLS 模式，需要安装 OpenSSL。

```powershell
python -X utf8 .\android\tests\chrome\fixtures.py .\qa-work\chrome\fixtures
$env:FOLIO_QA_TLS = '1'
# 如需在 Windows 上用 Chrome 的 Direct3D 11 渲染和三倍像素比测试
$env:FOLIO_QA_GPU = '1'
$env:FOLIO_QA_HIDPI = '1'
python -X utf8 -m zipfile -e .\output\Folio-1.0.14.apk .\qa-work\apk
node .\android\tests\chrome\mobile-check.mjs .\qa-work\apk\assets\web .\qa-work\chrome
node .\android\tests\chrome\bridge-check.mjs .\qa-work\apk\assets\web .\qa-work\chrome
```

三倍屏测试覆盖 440 × 960 和 400 × 890 两组逻辑尺寸。后者检查中文跳页、翻动中转为横屏、返回扣除系统栏的 400 × 819 视口和静态画布恢复。请使用能报告高于 2 GB 内存档位的 Chrome 环境运行这组高清测试。

Chrome 测试用于检查网页阅读器。安卓验收需安装生成的 APK，使用系统文件选择器导入样书并检查真实书页，至少核对一个含有正文的页面。只检查页码变化会漏掉占位图未替换的问题。
