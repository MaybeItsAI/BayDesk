# BayDesk 团队开发与代码规范

> **目标**：轻量、强隔离、易读易改，界面克制无废话，同时为后续扩展与插件化留好接口。  
> **原则**：先跑通核心功能，不做过度设计；靠「独立小文件 + 简单注册数组 + 明确边界」守住代码质量。

---

## 一、5 条开发铁律

### 1. 强隔离：一功能一模块，绝不往大文件里继续塞
- **新增独立功能**（如提醒、时间线、课表、导入器）必须建独立文件/小目录，只通过极薄的入口挂到主流程上，做到**删掉该模块不影响其他功能**。
- **既有大文件（如 `src/main/index.ts`、`SettingsModal.tsx`）**：禁止再往里堆新功能的业务逻辑，改到哪顺手拆哪。
- **三条物理边界**：
  1. `src/renderer/` 只能通过 `window.baydesk` 调用主进程，严禁引入 `node:*` / `electron` 或 `src/main/*`。
  2. API Key 与插件凭据明文只留在主进程（经系统 `safeStorage` 加密存储），永不传给渲染进程或导出备份。
  3. 跨功能模块之间不直接改对方内部状态，统一通过 `store` 暴露的方法交互。

### 2. 零原生编译，按场景务实选依赖
- **全仓库坚持零 C++ 原生编译依赖**，保证 Windows / macOS / Linux 三端 `npm install` 与打包顺畅。
- **宿主核心保持轻量**：优先使用 Node 22 / Electron / 浏览器原生 API（如系统提醒用 Electron `Notification` + `setTimeout`，单测用 `node:test`）。
- **复杂协议与插件内部务实选库**：面对复杂协议栈（IMAP / MIME / MCP / AST 等）或在独立插件包内部，允许选用成熟的纯 JS 库，不必为了绝对零依赖手搓难维护的协议栈。
- 新增宿主 `dependencies` 前在群里确认包体积与跨平台兼容性。

### 3. 插件架构边界与扩展方向
BayDesk 已落地第一版插件系统（支持系统内置插件与本地独立 `.bdpkg` 插件）：
- **统一注册与窄接口**：首页卡片统一走响应式注册表（`src/renderer/src/lib/dashboardRegistry.ts`），通知来源统一经受控宿主管道持久化与去重（`src/main/noticeProcessor.ts`）；同类扩展（如文件解析器、应用快捷键、导出格式）继续用注册表而非长 `if / else`。
- **受控隔离边界**：独立后台插件运行于 Electron `utilityProcess`，仅通过受限 JSON-RPC 按清单权限访问状态、凭据（主进程 `safeStorage`）与通知提交，禁止暴露整个 `BayDeskStore`、完整状态快照或通用 IPC。第一版定位为受信任本地包的生命周期管理与崩溃隔离。
- **核心数据类型向下兼容扩展**：新增字段一律用可选属性（如 `startDatetime?`、`remindBeforeMinutes?`、`pendingNoticeCandidates?`），不破坏已有本地用户数据；用户已确认日程归 BayDesk 宿主所有，卸载插件不影响日程与提醒。
- **后续演进方向**：按需逐步扩展侧栏自定义面板、更细粒度的受控数据只读/订阅 API，以及流式 RPC 通信。

### 4. 易读易改：逻辑与界面分离
- **单文件尽量 ≤ 300 行**（超过 400 行优先考虑按职责拆分）。
- **纯逻辑与 UI 分离**：时间计算、过滤排序、快捷键匹配、防幻觉校验、协议解析等逻辑写在无 React / Electron 依赖的纯函数模块（如 `src/renderer/src/lib/`、`src/main/` 独立逻辑文件），`.tsx` 只管状态与渲染。
- **TypeScript 严守底线**：禁用 `any`；跨进程改动先在 `src/shared/types.ts` 和 `src/preload/index.ts` 对齐类型；UI 颜色和间距统一走 `src/renderer/src/index.css` 的 CSS 变量（`var(--...)`），不写死色值。
- **严禁代码注释**：所有代码文件（`.ts/.tsx/.js/.mjs/.cjs/.css/.html`）一律不写普通注释（仅保留编译器必需指令如 `/// <reference ... />`），靠清晰命名、小函数与明确类型自解释；面向用户的报错统一提供清晰中文提示。

### 5. 合并前必过 3 道验证（含解决冲突后）
提交 PR、**尤其是解决完合并冲突后**，必须本地跑通以下 3 条命令全绿再合并（改动插件代码时同步运行 `npm run plugin:pack:demo`）：

```bash
npm run typecheck
npm test
npm run build
```

- `npm test` 会自动运行 `tests/` 下全部 `*.test.ts` 测试文件（CI 也会执行同一命令）。
- 新写的纯逻辑模块，请顺手在 `tests/` 下补齐核心边界单测。

---

## 二、UI 设计规范（严禁堆砌小字）

BayDesk 坚持克制、高信噪比的 Material You 风格，所有内置界面与插件界面均必须遵守：

1. **严禁堆砌解释性小字（Zero Descriptions）**：
   - 禁止在设置页顶部放长段原理/安全说明横幅。
   - 禁止在弹窗标题、卡片标题或区块标题下加灰色副标题说明句。
   - 禁止在表单输入框、开关或选项组下方堆放灰色解释文字（helper text）或大块 `info` 说明盒。
   - 禁止在卡片底部放页脚说明小字，或在二次确认（如清空/卸载）时塞长段免责文字（参考 `FilesTab.tsx` 直接用「取消 / 确认」二步按钮）。
2. **靠控件与文案自解释**：
   - 使用简短明确的标签（2–6 字，如 `接口地址`、`客户端授权码`、`同步文件夹`）、简短 `placeholder`、状态胶囊（1–4 字，如 `运行中`、`已连接`、`系统内置`）和动词按钮。
   - 协议机制、进程隔离、加密原理、去重逻辑等技术细节写进文档（`README.md` / `docs/`），不塞进界面。
3. **字号与层级底线**：
   - 常规标签与按钮字号保持 `12px–13.5px`，标题 `14px–16px`；避免为了塞字而使用 `10px–11.5px` 的低对比灰字段落。
   - 仅在发生真实错误、状态变化或展示核心数值指标时呈现简短文案。

---

## 三、常见新功能怎么放文件（示例）

| 新功能 | 推荐拆分方式 |
|---|---|
| **应用快捷键**（现成样板） | `src/renderer/src/lib/shortcut.ts`（纯匹配与格式化）+ `appShortcuts.ts`（单一配置源）+ `useShortcuts.ts`（React 绑定）+ `tests/shortcut.test.ts` |
| **DDL 原生提醒** | `src/main/reminderCalc.ts`（纯时间计算 + 单测）+ `src/main/reminder.ts`（`Notification` 调度，`index.ts` 仅 3 行接入） |
| **时间线视图** | `src/renderer/src/lib/timeline.ts`（纯分组排序 + 单测）+ `src/renderer/src/views/TimelineView.tsx`（平级视图） |
| **独立通知/卡片插件** | 参考 `docs/plugin-developer-guide.md` 与 `plugins/examples/college-lectures/`，独立打包为 `.bdpkg` 安装 |
| **新文件格式解析** | 在文件解析注册表中新增一个独立提取器对象并注册，不写百行 `if/else` |

---

## 四、Git 与 PR 检查清单

- **提交信息**：推荐 `feat:` / `fix:` / `refactor:` / `docs:` / `test:` / `chore:` 前缀，一个 PR 尽量只做一件事。
- **合并前自检**：
  - [ ] 是否误恢复了已删文件/脚本（如解决 `package.json` 冲突时）？
  - [ ] 是否引入了不必要的 C++ 原生依赖？
  - [ ] 新增功能是否独立成小模块，单文件是否控制在 300–400 行以内？
  - [ ] 是否存在重复硬编码（如两处维护同一份快捷键/标签/列表）？
  - [ ] 界面是否遵守「严禁堆砌小字」规范，删净了多余副标题、字段注释、顶部说明条与页脚小字？
  - [ ] 浅色与深色主题、弹窗遮罩叠加场景是否都自测过？
  - [ ] 是否确保未新增任何代码注释（参见 `AGENTS.md`）？
  - [ ] `npm run typecheck`、`npm test`、`npm run build` 是否全部通过？
