---
description: BayDesk 仓库 AI 编码规范：编写与修改代码禁止添加任何普通注释。
---

# BayDesk AI 编码规则

## 代码禁止添加注释

- 在本仓库中编写、修改或重构任何代码文件（包括但不限于 `.ts`、`.tsx`、`.js`、`.jsx`、`.mjs`、`.cjs`、`.css`、`.html` 及测试代码中的内联脚本字符串）时，**严禁添加任何单行注释（`// ...`）、块级注释（`/* ... */`）、JSDoc（`/** ... */`）或 HTML 注释（`<!-- ... -->`）**。
- 通过清晰的命名、小函数拆分和明确的类型定义让代码自解释，不要用注释解释代码逻辑或标注“TODO / 修复说明 / 改动原因”。
- 唯一例外：编译器或工具链正常运行所必需的指令（例如 [vite-env.d.ts](src/renderer/src/vite-env.d.ts) 中的 `/// <reference types="vite/client" />`），以及用户在当前指令中明确要求添加注释的情况。
- 涉及协作约束与架构边界时，同时遵守 [CONTRIBUTING.md](CONTRIBUTING.md) 中的开发铁律、UI「严禁堆砌小字」规范及三道验证（`npm run typecheck`、`npm test`、`npm run build`）。
