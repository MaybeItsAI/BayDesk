# BayDesk — GBU 跨平台桌面智能效率看板

> **课程：** *Building Agentic AI Products with Vibe Coding*（大湾区大学 GBU）
> **技术栈：** Electron + React + TypeScript + Tailwind CSS + DeepSeek API（零原生 C++ 依赖）

## 核心功能（MVP 范围）

1. **链路 A：通知文本 → 结构化 DDL / 活动看板**
   - 全局快捷键唤出极简悬浮框（默认 `Ctrl/Cmd + Shift + B`，支持系统托盘降级与按需读取剪贴板，不做后台静默监听）。
   - DeepSeek API 结构化 JSON 抽取 + 本地 14 天相对日期对照表 + 原文时间引用防幻觉核验。
   - 缺少明确时间、过期日期或低置信度通知自动进入黄色 **待确认队列（Needs Review）**，支持人工补全确认。
   - 支持单条/批量导出标准 `.ics` 日历文件（自带提前 2 小时提醒）。
2. **链路 B：杂乱学习文件 → 本地摘要解析、重命名与课程目录归档**
   - 拖拽或选择 `.pdf` / `.docx` / `.pptx` / `.zip`（含 Windows GBK 文件名兼容） / `.md` / `.txt` 文件。
   - 仅在本地提取前 1–2 页摘要或压缩包目录，绝不上传整份大文件；空文本/扫描件 PDF 本地直接拦截进入待确认队列。
   - 每次物理移动记录 `原路径 → 目标路径` 事务日志，顶部常驻 **「撤销上一步归档」** 一键还原按钮，防重名覆盖、兼容跨分区移动。
3. **链路 C：个人常用信息快捷卡片（100% 纯本地 · 零 AI 上传）**
   - 学号、姓名、专业、邮箱、宿舍号等个人敏感信息严格保存在本地，点击即刻复制（0ms 响应）。
   - 内置本地 `{{VAR}}` 模板变量填充（请假邮件、实验报告封面、报名信息条），零外发、零幻觉。

---

## 快速开始

### 1. 安装依赖
```bash
npm install
# 如果本机 npm 配置跳过了 Electron 二进制下载脚本，执行一次：
node node_modules/electron/install.js
```

### 2. 开发模式运行
```bash
npm run dev
```
打开软件后，进入左侧 **「系统设置」** 填入你的 DeepSeek API Key（默认使用系统密钥链加密保存在本机用户目录，也可以在启动前通过环境变量 `DEEPSEEK_API_KEY=sk-... npm run dev` 临时注入）。

### 3. 运行类型检查与核心自动化测试
```bash
npm run typecheck
npm run test:core
```

### 4. 模型评测基准（DeepSeek vs 本地模型实证对比）
```bash
DEEPSEEK_API_KEY="你的key" npm run benchmark -- deepseek
```
评测报告输出至 `benchmark/results/latest_report.md`。

### 5. 跨平台打包
```bash
npm run build
npm run dist:linux   # 生成 AppImage + .deb
npm run dist:win     # 在 Windows 或 CI 上生成 .exe 安装包与绿色版
npm run dist:mac     # 在 macOS 或 CI 上生成 .dmg
```
项目已内置 `.github/workflows/build.yml`，推送 Git Tag（如 `v0.1.0`）或在 GitHub Actions 手动触发即可自动构建三端安装包。
