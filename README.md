# <img src="assets/logo.svg" width="36" alt=""> OneShot

[![构建与发布](https://github.com/wojustme/OneShot/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/wojustme/OneShot/actions/workflows/release.yml)
[![最新版本](https://img.shields.io/github/v/release/wojustme/OneShot?label=下载)](https://github.com/wojustme/OneShot/releases/latest)

OneShot 是一款适用于 **macOS 和 Windows** 的中文截图工具。可以框选屏幕、标注图片、拼接长截图，也可以把图片和文字置顶在桌面上。截图、录屏和文字识别都在本机完成。

[下载 macOS 通用版](https://github.com/wojustme/OneShot/releases/download/v0.2.2/OneShot-0.2.2-mac-universal.dmg) · [下载 Windows x64 版](https://github.com/wojustme/OneShot/releases/download/v0.2.2/OneShot-0.2.2-win-x64-Setup.exe) · [安装说明](#安装与启动) · [快捷键](#截图和标注) · [开发与发布](READMD.md) · [反馈问题](https://github.com/wojustme/OneShot/issues)

![OneShot 主窗口](docs/home.png)

## v0.2.2 更新

- **macOS 纯菜单栏常驻** · 运行时仅显示在顶部菜单栏，不再占用程序坞（Dock）或出现在 `Cmd + Tab` 列表中。从菜单栏、全局快捷键或贴图菜单唤起窗口与保存面板时自动前置聚焦。
- **全新偏好设置与快捷键面板** · 采用分组内嵌卡片与双列开关网格，配备语义图标、3D 立体键帽与录制高亮光环。弹窗顶栏新增「常规偏好 / 快捷键一览」分段切换，双栏速查表一屏展示全部截图与标注快捷键。
- **首页与深色模式升级** · 升级快捷功能磁贴、顶栏胶囊、历史截图数量角标与毛玻璃悬浮操作栏，优化深色模式下的山湖横幅和空状态插画对比度。

[完整发布说明](https://github.com/wojustme/OneShot/releases/tag/v0.2.2) · [性能实测](#性能实测) · [与 v0.2.1 比较](https://github.com/wojustme/OneShot/compare/v0.2.1...v0.2.2)

## 第一次截图

1. 按 **Ctrl + 1**，拖动鼠标框选区域。单击可选中当前整屏。
2. 松开鼠标后，按 **A** 画箭头或 **M** 打马赛克。标注完成后，按 **Enter** 复制截图。
3. 按 **Ctrl + 2** 将剪贴板中的图片或文字贴到桌面。按 **Ctrl + 3** 隐藏全部贴图，再按一次恢复。

这三个全局快捷键在 macOS 和 Windows 上默认都用 **Ctrl**。在首页右上角打开「键盘快捷键」或「偏好设置」，可单独开关每一项。点击按键组合即可改键，关闭后仍会保留组合，重启后也会记住开关状态。

例如，关闭「剪贴板贴图」后，其他应用就能使用 Ctrl + 2。OneShot 首页和托盘里的贴图按钮仍然可用。「恢复默认」会恢复三个默认组合并全部启用。[查看开关示例](docs/shortcuts.png)

## 安装与启动

选择对应系统的安装包。升级前，请先从菜单栏或系统托盘退出正在运行的 OneShot。

| 系统 | v0.2.2 安装包 | 安装方法 |
| --- | --- | --- |
| macOS · Apple 芯片与 Intel | [下载 DMG](https://github.com/wojustme/OneShot/releases/download/v0.2.2/OneShot-0.2.2-mac-universal.dmg) | 打开磁盘映像，把 OneShot 拖入「应用程序」，然后推出磁盘映像 |
| Windows · x64 | [下载 EXE](https://github.com/wojustme/OneShot/releases/download/v0.2.2/OneShot-0.2.2-win-x64-Setup.exe) | 运行安装向导，选择安装目录，按提示完成安装 |

Mac 包使用临时签名，尚未通过 Apple 公证。Windows 安装包未进行代码签名，系统可能提示来源未验证。请从本仓库下载，可用 [SHA256SUMS.txt](https://github.com/wojustme/OneShot/releases/download/v0.2.2/SHA256SUMS.txt) [校验安装包](READMD.md#校验安装包)。

- **首次截图** · macOS 提示时，在「系统设置 → 隐私与安全性 → 屏幕与系统音频录制」中允许 OneShot，再退出并重新打开。开发运行时可能显示为 Electron。只标注本地图片无需录屏权限。
- **开机启动** · 在首页右上角的「偏好设置」中打开「开机启动」。下次登录后，直接按已启用的截图快捷键即可开始截图。
- **常驻与退出** · macOS 版仅常驻顶部菜单栏，不占用程序坞；关闭主窗口后，已开启的快捷键仍可用。从 macOS 菜单栏或 Windows 系统托盘打开主窗口、截图、贴图或退出。

如果开机启动未生效，Mac 请先将 OneShot 移到「应用程序」再打开，并在「系统设置 → 通用 → 登录项与扩展」中检查 OneShot。Windows 可在「设置 → 应用 → 启动」中检查。返回 OneShot 的偏好设置时，开关会重新读取系统状态。

历史版本见 [Releases](https://github.com/wojustme/OneShot/releases)。试用主分支的改动，可在 [Actions](https://github.com/wojustme/OneShot/actions/workflows/release.yml?query=branch%3Amain) 选择成功的构建，下载并解压 `OneShot-DMG` 或 `OneShot-EXE`。

## 常见用法

- **并排对比两个窗口** · 打开「窗口截图」，按住 Shift 点选窗口，或先点「多选合图」。按点选顺序排列，选择横排或竖排，再点「截取并标注」。最多可选 6 个窗口。合图过大时会等比例缩小。
- **重复截同一位置** · 完成一次屏幕截图后，再按 Ctrl + 1，在框选前按 D。OneShot 会在原显示器上选中上次范围，画面来自本次截图。选区位置仅在当前进程中保留。
- **让截图适合发到文档里** · 框选或打开图片后按 B，在「美化截图」里预览并调整背景、边距、圆角和阴影。左下角显示最终像素尺寸。透明背景请保存为 PNG，JPEG 会用白色填充透明区域。关闭美化面板可返回原图继续标注。普通复制和保存默认保留原尺寸，不添加样式。

![美化截图面板](docs/studio.png)

- **把图片里的文字留在桌面** · 框选后按 O，校对识别结果，点「文字贴图」。拖动标题栏可移动贴图，正文可选择复制，右上角可一键复制全文。长文字可滚动查看。
- **管理贴图** · 按 Ctrl + 3，或通过首页右上角和托盘菜单批量隐藏或恢复。激活贴图后，方向键微调位置，按住 Shift 每次移动 10 个逻辑像素，按 G 切换圆角。圆角显示不改动原始图片。

![可选中复制的文字贴图](docs/text-pin.png)

## 截图和标注

| 操作 | 方法 |
| --- | --- |
| 区域截图 | 两端均为 Ctrl + 1。拖动框选，单击选中当前整屏。按 Esc 退出 |
| 窗口 / 全屏 / 延时 | 在主窗口选择。全屏使用指针所在屏幕，延时可选 3、5、10 秒 |
| 调整选区 | 拖动边框控制点。V 切回移动模式，拖动选区或用方向键微调，按住 Shift 加快 |
| 取色 | 框选前移动指针，按 C 复制十六进制色值，Shift + C 复制 RGB 色值 |
| 标注 | R 矩形、E 椭圆、L 直线、A 箭头、P 画笔、H 荧光笔、F 局部高亮、N 序号、M 马赛克、T 文字 |
| 标注样式 | 直线和箭头按住 Shift 可约束角度。调色板可调整颜色、粗细和不透明度，马赛克保持不透明 |
| 文字输入 | 单击添加文字，Enter 确认，Shift + Enter 换行，Esc 放弃文字 |
| 撤销与重做 | ⌘ / Ctrl + Z，重做时加 Shift |
| 复制 | Enter、⌘ / Ctrl + C，或在移动模式下双击选区 |
| 保存 / 贴图 | ⌘ / Ctrl + S 保存 PNG 或 JPEG，⌘ / Ctrl + T 置顶。偏好设置中可选择保存或贴图时同时复制图片 |
| 识别文字 | O 在本机识别选区，可校对后复制。macOS 使用 Vision，Windows 使用系统 OCR，需要可用的 PowerShell 和对应语言包 |
| 显隐工具栏 | 空格。工具栏遮挡内容时可以暂时隐藏 |
| 贴图操作 | Ctrl + 2 贴出剪贴板图片或文字。图片可拖动，滚轮缩放，右键菜单调整透明度，空格重新标注，双击或 Esc 关闭 |
| 导入图片 | 在主窗口打开、拖入 PNG / JPEG，或按 ⌘ / Ctrl + V 粘贴图片 |

## 长截图和录屏

- **滚动长截图** · 先框选待滚动的内容，尽量避开固定页眉、滚动条和动画。点向下箭头以框选时的画面作为首屏。手动向下滚动，保留约三分之一相同内容，点「接一屏」。可以撤销上一屏，点「完成」进入标注和保存。最多 40 屏、30,000 像素高、6,400 万像素，任一达到上限时先完成当前截图。
- **区域录屏** · 框选后点摄像机，再点「开始录制」。录制无声 WebM 视频，目标帧率为 24 fps。点「停止」或再按截图快捷键，随后点「保存视频」。当控制条挡住选区时会自动隐藏，可用截图快捷键或托盘菜单停止。视频在内存中暂存，约 240 MiB 时自动停止，适合短录制。
- 长截图和录屏都从实时屏幕取画面。请在标注前启动。多屏可在任一显示器上框选，单个选区限定在一块显示器内。

## 本地数据

复制、保存或贴图完成时，默认在用户数据目录的 `shots` 子目录保留最近 30 张 PNG。可在「偏好设置」中关闭新增记录，在首页单独移除或清空已有记录。清空记录不影响自己另存的文件。历史图片中的标注已与像素合并，可以继续加标注。文字贴图不写入图片历史。截图、录屏与 OCR 均在本机处理，当前版本未接入在线翻译。

## 性能实测

在同一台 Apple M3 Pro Mac 上，用相同脚本对比两个版本的源码构建。首页耗时取两次平均值，截图、打开和保存耗时取五次中位数，录屏保存各测一次。

| 典型操作 | v0.2.0 | v0.2.1 |
| --- | ---: | ---: |
| 有 30 张 4K 历史截图时启动到首页可用 | 1,245.5 ms | 645 ms |
| 模拟全屏截图进入编辑器 | 434 ms | 397 ms |
| 打开 4K PNG 进入编辑器 | 265 ms | 157 ms |
| 标注后保存，同时复制并写入历史 | 161 ms | 66 ms |
| 保存约 64 MiB 模拟录屏时的工作集峰值增量 | 320 MiB | 102 MiB |

新版首屏仅加载 8 张预览，第一次滚动看完所有预览可能更慢。以上数据仅反映本次 macOS 测试。[性能测试记录](docs/performance.md)包含逐轮数据、复测步骤，以及早期双屏测试中内存开销增加的情况。

## 从源码启动

安装 Node.js 24 和 npm。macOS 还需要含 Swift 编译器的 Xcode 命令行工具。在项目根目录运行以下命令。

```sh
npm ci
npm start
```

运行 `npm test` 检查类型、构建应用并执行单元测试。用 `npm run test:perf` 复测启动、编辑和录屏保存。更多测试、本地打包和 Actions 发布步骤见[开发与发布指南](READMD.md)。

## 设计参考

沿用 [PixPin 的选区标注和贴图流程](https://pixpin.cn/docs/getting-started/quick-start)，参考 [iShot 的多窗口截图、取色和圆角阴影](https://www.better365.cn/ishot.html) 与 [SnipasteX 的文字识别、贴图管理及保存选项](https://apps.apple.com/us/app/snipastex-screenshot-tool/id6796914713?mt=12)。OneShot 独立实现，图标与山湖插画的源文件在 `assets/`。
