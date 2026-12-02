# BayDesk

面向 GBUer 的 Agentic 校园看板：提取日程、自动归档文件、本地一键填充常用信息，并支持热插拔插件扩展。

---

## 功能

- **日程与日历**：`Ctrl/Cmd + Shift + B` 唤出悬浮框粘贴群通知，自动提取 DDL、归入课程。
- **文件归档**：拖入 PDF / Office / ZIP 等文件，按课程自动命名整理。
- **常用资料卡片**：可保存学号、邮箱、宿舍号，复制后快速使用。
- **插件系统（「设置 → 插件」）**：支持系统内置插件（如「时间负载」）与本地 `.bdpkg` 独立插件（如「校园邮箱」只读 IMAP 同步）在运行中热安装、停用、更新（含失败自动回滚）与卸载。详见 [插件开发指南](docs/plugin-developer-guide.md)。

---

## 快速开始

安装包在 [Releases](https://github.com/MaybeItsAI/BayDesk/releases) 或 [Actions](https://github.com/MaybeItsAI/BayDesk/actions) 下载。**「设置」** 填入 DeepSeek 的 API Key 后即可使用。

### Windows
下载 `*-win-x64-nsis.exe`（安装版）或 `*-win-x64-portable.exe`（绿色版）直接运行。

### macOS
Apple Silicon 下载 `*-mac-arm64.dmg`，Intel 下载 `*-mac-x64.dmg`，拖进「应用程序」。  
首次打开如提示无法验证开发者，终端执行：
```bash
xattr -cr /Applications/BayDesk.app
```

### Linux
- AppImage：`chmod +x BayDesk-*.AppImage && ./BayDesk-*.AppImage`
- Debian / Ubuntu：`sudo apt install ./BayDesk-*.deb`

---

## 从源码运行

需要 Node.js 22+：

```bash
npm install
npm run dev
```

<details>
<summary>打包、插件与测试命令</summary>

```bash
npm run dist:win         # Windows (.exe)
npm run dist:mac         # macOS (.dmg)
npm run dist:linux       # Linux (AppImage / .deb)

npm run plugin:pack      # 打包「校园邮箱」独立插件包至 dist/plugins/
npm run plugin:pack:demo # 额外产出 v2 热升级、失败回滚演示包与「学院官网讲座源」示例包

npm run typecheck
npm test
```

若 `npm install` 跳过了 Electron 下载，运行一次 `node node_modules/electron/install.js`。
</details>
