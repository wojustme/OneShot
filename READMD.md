# OneShot 开发与发布指南

[使用说明与快捷键](README.md) · [性能测试记录](docs/performance.md) · [GitHub Actions](https://github.com/wojustme/OneShot/actions/workflows/release.yml) · [已发布版本](https://github.com/wojustme/OneShot/releases)

## 准备环境

在 macOS 或 Windows x64 上安装 Node.js 24 和 npm。macOS 需要可通过 `xcrun` 调用的 Swift 编译器和 `lipo`。Windows 的文字识别使用系统自带的 PowerShell、WinRT OCR 和已安装的识别语言包。

```sh
git clone https://github.com/wojustme/OneShot.git
cd OneShot
npm ci
npm start
```

`npm start` 先构建，再启动 Electron。修改源代码后退出托盘中的应用，再运行一次即可。只调试图片编辑时，可以拖入 PNG 或 JPEG，无需采集桌面。

开机启动仅在打包后的应用中可设置，开发模式不会注册 Electron。可用 `npm run build` 和 `npx electron . --oneshot-login` 模拟后台启动。应能直接使用快捷键，从菜单栏或托盘打开主窗口后才加载截图历史。此命令不会修改系统登录项。

## 代码结构

| 目录或文件 | 主要职责 |
| --- | --- |
| `src/main/main.ts`、`menus.ts` | 应用生命周期、窗口入口、托盘和全局快捷键 |
| `src/main/login.ts`、`assets/installer.nsh` | 读写系统登录项、识别登录启动、卸载 Windows 版时清理启动项 |
| `src/main/workflow.ts`、`capture.ts`、`frames.ts` | 截图与录屏会话、显示器选择、屏幕采集和 OCR 调用 |
| `src/main/windows.ts`、`preload.ts` | 窗口创建、按窗口类型分发 IPC、向界面提供受限接口 |
| `src/main/pins.ts`、`store.ts`、`files.ts` | 置顶贴图、偏好设置、历史和文件导出 |
| `src/renderer/` | React 主窗口、选区和标注画布、美化、合图、长截图与录屏控件 |
| `src/shared/` | 跨进程接口、坐标与像素换算、拼接重叠检测 |
| `native/` | macOS Vision 和 Windows OCR 的本机实现 |
| `assets/`、`scripts/` | 图标与插画源文件、esbuild 构建、图标转换和通用 OCR 编译 |
| `tests/` | 单元测试、界面测试、屏幕采集测试、安装产物检查 |
| [electron-builder.yml](electron-builder.yml) | 应用标识、打包文件清单、平台资源和 NSIS 安装选项 |

界面通过 `window.shot` 与主进程通信。新增操作时，同步更新 `src/shared/model.ts` 里的接口、`preload.ts` 和主进程中允许调用该操作的窗口类型。新增运行时资源时，在构建脚本和打包清单中都加入相应文件。

## 开发与验证

| 命令 | 检查范围 |
| --- | --- |
| `npm run format` / `npm run format:check` | 写入格式 / 仅检查源码、测试和构建脚本 |
| `npm test` | TypeScript 类型检查、构建、系统登录项状态、裁剪与缩放、拼接匹配、窗口合图、分块写入和中断保护 |
| `npm run test:ui` | 用隔离配置和测试图片验证后台启动、全局快捷键开关和重启后的状态、标注、OCR、复制、保存、历史、贴图、合图与美化导出 |
| `npm run test:perf` | 在临时目录生成 30 张 4K 测试图和 64 MiB 模拟录屏，记录首页、图片打开及保存耗时，检查分块保存时的内存和文件内容 |
| `npm run test:displays` | 调用真实屏幕采集，检查显示器、选区与像素尺寸 |
| `npm run test:sessions` | 在主屏打开临时窗口，测试滚动拼接与短录屏 |
| `node tests/packaged.mjs "可执行文件路径"` | 启动打包后的应用，检查版本、OCR 资源、macOS 菜单栏常驻配置、外观与延时菜单、图片编辑器、截图颜色通道、后台启动、快捷键注册与释放 |

界面测试需要图形桌面，OCR 测试需要英文识别能力。真实屏幕测试另需系统授权，请保持测试窗口可见。CI 的安装验证使用随应用提供的插画，无需屏幕录制权限。

本地登录测试模拟系统登录项的读写，避免影响当前账户。仅在 GitHub 托管的临时构建机上，安装验证还会注册、读取并移除真实登录项。要手动验证完整流程，可在安装后的应用中开启「开机启动」，注销后再次登录，确认主窗口保持隐藏且快捷键可用。关闭开关并重复登录，确认应用不再自动启动。

### 如何复测性能

在图形桌面中运行 `npm run test:perf`。测试使用独立的临时目录、模拟屏幕和测试剪贴板。对照旧版本时请使用同一套测试脚本，详见[性能测试记录中的复测步骤](docs/performance.md#复测步骤)。实测桌面采集和真实录屏请分别运行 `npm run test:displays` 和 `npm run test:sessions`。

## 本地打包

在目标系统执行相应命令。安装包输出到 `release/v<版本号>/`，版本号取自 `package.json`。

| 命令 | 输出 |
| --- | --- |
| `npm run dist:mac` | `OneShot-<版本号>-mac-universal.dmg`，含 Apple 芯片和 Intel 两种架构 |
| `npm run dist:win` | `OneShot-<版本号>-win-x64-Setup.exe`，使用 NSIS 安装向导 |
| `npm run dist:win:zip` | 可选的 Windows x64 ZIP，供手动解压使用 |

以上命令只在本机生成文件。macOS 采用临时签名，未做 Apple 公证。Windows 安装包未进行代码签名。生成的 `dist/`、`release/`、`.test-data/`、证书和本地环境文件均不应提交。

## 发布新版本

[工作流](.github/workflows/release.yml) 在 macOS 和 Windows 执行干净安装、格式检查、测试和打包。macOS 验证并挂载 DMG，检查签名和双架构。Windows 将 EXE 静默安装到临时目录。两端随后启动应用，打开示例图片进入编辑器。

- 向 `main` 推送、发起面向 `main` 的拉取请求，或在 Actions 页面选择 **Run workflow**，都会构建并保留通过验证的安装包 7 天。
- 只有推送与项目版本一致的 `v主版本.次版本.修订号` 标签才会发布正式版。两个平台全部通过后，独立的发布任务下载本次构建的两个文件，生成 `SHA256SUMS.txt`，再一起创建 GitHub Release。
- 构建任务只读。发布任务使用 GitHub 自动提供的 `GITHUB_TOKEN` 和仓库内容写入权限，不需要配置个人令牌。

发布修订版本时，先在 `main` 更新版本与锁文件，再更新 README 的安装包链接和更新摘要。参照 [v0.2.2 示例](docs/releases/v0.2.2.md) 编写对应版本的发布说明。缺少该文件时，GitHub 会自动生成说明。

```sh
npm version patch --no-git-tag-version
version=$(node -p 'require("./package.json").version')
# 更新 README.md 和 docs/releases/v$version.md 后继续
npm run format:check
npm test
git add package.json package-lock.json README.md "docs/releases/v$version.md"
git commit -m "Release OneShot $version"
git push origin main
```

确认本次提交在 Actions 的两个构建都通过后，在同一提交上创建并推送标签。

```sh
version=$(node -p 'require("./package.json").version')
git tag -a "v$version" -m "OneShot v$version"
git push origin "v$version"
```

在 [Actions](https://github.com/wojustme/OneShot/actions) 查看标签对应的运行记录。若网络中断，可以在该次运行中重试失败的任务。已经公开的版本需要更改文件时，请发布新的修订号。

## 校验安装包

从 [v0.2.2 Release](https://github.com/wojustme/OneShot/releases/tag/v0.2.2) 下载对应的安装包与 [SHA256SUMS.txt](https://github.com/wojustme/OneShot/releases/download/v0.2.2/SHA256SUMS.txt)，在下载目录中执行下方命令。

**macOS**

```sh
grep -F 'OneShot-0.2.2-mac-universal.dmg' SHA256SUMS.txt | shasum -a 256 -c -
```

**Windows PowerShell**

```powershell
$file = 'OneShot-0.2.2-win-x64-Setup.exe'
$hash = (Get-FileHash -Algorithm SHA256 $file).Hash
(Get-Content .\SHA256SUMS.txt) -contains "$hash  $file"
```

macOS 应显示 `OK`，Windows 应显示 `True`。如果结果不同，请停止安装并重新核对版本和下载来源。
