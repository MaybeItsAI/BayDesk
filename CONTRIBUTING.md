# BayDesk 团队开发与代码规范

> **目标**：轻量、强隔离、易读易改，同时为后续扩展与插件化留好接口。  
> **原则**：先跑通核心功能，不做过度设计；靠「独立小文件 + 简单注册数组 + 明确边界」守住代码质量。

---

## 一、5 条开发铁律

### 1. 强隔离：一功能一模块，绝不往大文件里继续塞
- **新增独立功能**（如提醒、时间线、课表、导入器）必须建独立文件/小目录，只通过极薄的入口挂到主流程上，做到**删掉该模块不影响其他功能**。
- **既有大文件（如 `src/main/index.ts`、`SettingsModal.tsx`）**：禁止再往里堆新功能的业务逻辑，改到哪顺手拆哪。
- **三条物理边界**：
  1. `src/renderer/` 只能通过 `window.baydesk` 调用主进程，严禁引入 `node:*` / `electron` 或 `src/main/*`。
  2. 隐私资料模块（Chain C）严禁引入 AI 或网络模块；API Key 明文只留在主进程，永不传给渲染进程。
  3. 跨功能模块之间不直接改对方内部状态，统一通过 `store` 暴露的方法交互。

### 2. 轻量优先：原生能做就不装包
- 优先使用 Node 22 / Electron / 浏览器原生 API（如系统提醒用 Electron `Notification` + `setTimeout`，单测用 `node:test`）。
- 坚持**零原生 C++ 编译依赖**，保证 Windows / macOS / Linux 三端 `npm install` 与打包顺畅。
- 新增 `dependencies` 前在群里确认包体积与跨平台兼容性。

### 3. 为插件留后路：两件零成本小事
在真正需要开放插件系统前，不提前造重型插件框架，只坚持两点：
- **同类扩展用「数组 / 注册表」代替长 `if / else`**：如文件解析器、应用快捷键（参考 `src/renderer/src/lib/appShortcuts.ts`）、导出格式、导航视图。UI 提示与实际注册共享同一份数据源，禁止多处硬编码。
- **核心数据类型向下兼容扩展**：新增字段一律用可选属性（如 `startDatetime?`、`remindBeforeMinutes?`、`meta?: Record<string, unknown>`），不破坏已有本地用户数据。

### 4. 易读易改：逻辑与界面分离
- **单文件尽量 ≤ 300 行**（超过 400 行优先考虑按职责拆分）。
- **纯逻辑与 UI 分离**：时间计算、过滤排序、快捷键匹配、防幻觉校验等逻辑写在无 React / Electron 依赖的纯函数模块（如 `src/renderer/src/lib/`、`src/main/` 独立逻辑文件），`.tsx` 只管状态与渲染。
- **TypeScript 严守底线**：禁用 `any`；跨进程改动先在 `src/shared/types.ts` 和 `src/preload/index.ts` 对齐类型；UI 颜色和间距统一走 `src/renderer/src/index.css` 的 CSS 变量（`var(--...)`），不写死色值。
- **不静默吞错**：空 `catch {}` 必须写一句注释说明为何可安全忽略；面向用户的报错统一提供清晰中文提示。

### 5. 合并前必过 3 道验证（含解决冲突后）
提交 PR、**尤其是解决完合并冲突后**，必须本地跑通以下 3 条命令全绿再合并：

```bash
npm run typecheck
npm test
npm run build
```

- `npm test` 会自动运行 `tests/` 下全部 `*.test.ts` 测试文件（CI 也会执行同一命令）。
- 新写的纯逻辑模块，请顺手在 `tests/` 下补齐核心边界单测。

---

## 二、常见新功能怎么放文件（示例）

| 新功能 | 推荐拆分方式 |
|---|---|
| **应用快捷键**（现成样板） | `src/renderer/src/lib/shortcut.ts`（纯匹配与格式化）+ `appShortcuts.ts`（单一配置源）+ `useShortcuts.ts`（React 绑定）+ `tests/shortcut.test.ts` |
| **DDL 原生提醒** | `src/main/reminderCalc.ts`（纯时间计算 + 单测）+ `src/main/reminder.ts`（`Notification` 调度，`index.ts` 仅 3 行接入） |
| **时间线视图** | `src/renderer/src/lib/timeline.ts`（纯分组排序 + 单测）+ `src/renderer/src/views/TimelineView.tsx`（平级视图） |
| **新文件格式解析** | 在文件解析注册表中新增一个独立提取器对象并注册，不写百行 `if/else` |

---

## 三、Git 与 PR 检查清单

- **提交信息**：推荐 `feat:` / `fix:` / `refactor:` / `docs:` / `test:` / `chore:` 前缀，一个 PR 尽量只做一件事。
- **合并前自检**：
  - [ ] 是否误恢复了已删文件/脚本（如解决 `package.json` 冲突时）？
  - [ ] 是否引入了不必要的第三方依赖？
  - [ ] 新增功能是否独立成小模块，没有继续堆进大文件？
  - [ ] 是否存在重复硬编码（如两处维护同一份快捷键/标签/列表）？
  - [ ] 浅色与深色主题、弹窗遮罩叠加场景是否都自测过？
  - [ ] `npm run typecheck`、`npm test`、`npm run build` 是否全部通过？
