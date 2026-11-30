# BayDesk

面向 GBUer 的 Agentic 校园看板：提取日程、自动归档文件、本地一键填充常用信息。

---

## 功能

- **日程与日历**：`Ctrl/Cmd + Shift + B` 唤出悬浮框粘贴群通知，自动提取 DDL、归入课程。
- **文件归档**：拖入 PDF / Office / ZIP 等文件，按课程自动命名整理。
- **常用资料卡片**：可保存学号、邮箱、宿舍号，复制后快速使用。

---

## 快速开始

安装包在 [Releases](https://github.com/MaybeItsAI/BayDesk/releases) 或 [Actions](https://github.com/MaybeItsAI/BayDesk/actions) 下载。**「设置」** 填入 DeepSeek（或任意 OpenAI 兼容接口）的 API Key 后即可使用。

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
<summary>打包与测试命令</summary>

```bash
npm run dist:win     # Windows (.exe)
npm run dist:mac     # macOS (.dmg)
npm run dist:linux   # Linux (AppImage / .deb)

npm run typecheck
npm run test:core
DEEPSEEK_API_KEY="你的key" npm run benchmark -- deepseek
```

若 `npm install` 跳过了 Electron 下载，运行一次 `node node_modules/electron/install.js`。
</details>
