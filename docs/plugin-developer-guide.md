# BayDesk 插件开发指南（v1）

本指南面向希望为 BayDesk 编写独立插件的同学。无需修改 BayDesk 宿主源码，即可在 10 分钟内从零做出一个「学院官网讲座源」插件并打包安装到正在运行的 BayDesk 中。

---

## 一、运行模型与第一版信任范围

- **安装位置**：外部插件安装在 BayDesk 的用户数据目录（`<userData>/plugins/`），与 BayDesk 主程序安装目录分离。
- **进程隔离**：带后台逻辑的独立插件（`runtime: "worker"`）在 Electron 原生 `utilityProcess` 独立进程中运行，与宿主通过受控 JSON-RPC 协议通信。
- **第一版信任范围**：第一版插件系统用于运行**受信任的本地插件包**（`.bdpkg` / `.zip` 或本地目录）。独立进程用于**生命周期管理、崩溃隔离与资源回收**，**不作为运行任意不可信第三方代码的安全沙箱**。
- **数据归属与最小暴露**：插件无法直接访问 `BayDeskStore`、`AppStateSnapshot` 或通用 Electron IPC，只能按 `manifest.json` 声明的权限调用受限宿主 API。用户确认后的日程归 BayDesk 宿主管理，卸载插件后日程与提醒均不受影响。
- **界面极简原则**：插件卡片与配置面板遵循 BayDesk「无小字」规范——不填副标题、字段注释或大段说明文字，仅用简短标签（2–6 字）、状态胶囊与操作按钮。

---

## 二、快速上手：编写「学院官网讲座源」插件

仓库已提供一个可直接运行的完整示例目录：[plugins/examples/college-lectures](../plugins/examples/college-lectures)。新建一个文件夹，只需两个文件：

### 1. 插件清单 `manifest.json`

```json
{
  "id": "edu.gbu.college-lectures",
  "name": "学院官网讲座源",
  "version": "1.0.0",
  "description": "拉取学院官网讲座公告并向 BayDesk 提交待确认日程候选。",
  "author": "Your Name",
  "hostApiVersion": "^1.0.0",
  "runtime": "worker",
  "main": "worker.cjs",
  "permissions": ["notice:submit", "storage:state"],
  "contributions": {
    "noticeSources": [
      {
        "id": "college-lecture-feed",
        "name": "学院官网讲座公告"
      }
    ],
    "dashboardCards": [
      {
        "id": "college-lectures-card",
        "title": "学院讲座源",
        "shortLabel": "讲座源",
        "description": "一键同步学院官网最新学术讲座公告",
        "category": "plugin",
        "tonal": "mauve",
        "defaultSize": "sm",
        "allowedSizes": ["sm", "md"],
        "surfaces": ["grid", "workspace"],
        "defaultEnabled": false,
        "requiredData": ["plugin.cardState"],
        "actions": ["plugin.invokeAction"]
      }
    ]
  }
}
```

清单校验规则：
- `id`：2–64 位小写字母、数字及 `. _ -`，禁止使用 `baydesk.*` 保留命名空间，也不可伪造 `source: "builtin"`。
- `hostApiVersion`：支持语义化版本范围（当前宿主 API 版本为 `1.0.0`），不兼容的包会被拒绝安装。
- `main`：必须是插件包内相对路径，禁止绝对路径或 `..` 目录穿越。
- `dashboardCards[].id`：不可与系统核心卡片（如 `workload`、`hero`、`board`、`schedule`）或其他已安装插件冲突。

### 2. 插件入口 `worker.cjs`

插件导出 `activate(hostApi)`，返回一个包含可选生命周期与交互钩子的对象：

```js
"use strict";

async function activate(hostApi) {
  let state = Object.assign(
    { feedUrl: "https://cs.gbu.edu.cn/lectures.json", lastSyncedAt: null, fetchedCount: 0 },
    (await hostApi.getState()) || {}
  );

  let timer = null;

  async function syncCard() {
    await hostApi.updateCardState("college-lectures-card", {
      cardId: "college-lectures-card",
      title: "学院讲座源",
      badge: state.lastSyncedAt ? "已同步" : "待同步",
      badgeTone: state.lastSyncedAt ? "success" : "default",
      metrics: [{ label: "累计推送", value: `${state.fetchedCount} 条` }],
      actions: [{ id: "fetchNow", label: "拉取最新讲座", tone: "primary" }],
    });
  }

  async function fetchNow() {
    // 真实场景可在此通过 fetch(state.feedUrl) 抓取学院官网公告
    const ack = await hostApi.submitNotice({
      sourceId: "college-lecture:gbu-cs-2026-12-09-systems",
      sourceLabel: "学院官网讲座源",
      sentAt: "2026-12-02",
      rawText: "分布式存储与操作系统前沿学术讲座将于 2026-12-09 14:30-16:30 在产研楼 A301 举行。",
      allowCloudAi: false,
      items: [
        {
          title: "分布式存储与操作系统前沿学术讲座",
          intent: "event",
          kind: "event",
          tags: ["讲座"],
          dueDatetime: "2026-12-09 14:30",
          startDatetime: "2026-12-09 14:30",
          endDatetime: "2026-12-09 16:30",
          locationOrLink: "产研楼 A301 报告厅",
          reason: "来自学院官网讲座源",
        },
      ],
    });

    // 务必确认宿主返回 ok && persisted 后再推进本地同步进度
    if (ack.ok && ack.persisted) {
      state.lastSyncedAt = new Date().toISOString();
      state.fetchedCount += ack.acceptedCount;
      await hostApi.setState(state);
      await hostApi.updateStatus({ statusDetail: `新增 ${ack.acceptedCount} 条`, lastSyncedAt: state.lastSyncedAt });
      await syncCard();
      return { ok: true, message: ack.acceptedCount > 0 ? `已推送 ${ack.acceptedCount} 条候选` : "无新增讲座（已去重）" };
    }
    return { ok: false, error: ack.error || "提交失败" };
  }

  await syncCard();

  return {
    async getPanelState() {
      return {
        pluginId: hostApi.pluginId,
        title: "学院官网讲座源",
        fields: [{ key: "feedUrl", label: "公告地址", type: "text" }],
        values: { feedUrl: state.feedUrl },
        secretStatus: {},
        actions: [{ id: "fetchNow", label: "立即拉取讲座", tone: "primary" }],
      };
    },
    async saveConfig(patch) {
      if (typeof patch.feedUrl === "string" && patch.feedUrl.trim()) {
        state.feedUrl = patch.feedUrl.trim();
        await hostApi.setState(state);
        await syncCard();
      }
      return { ok: true, message: "已保存配置" };
    },
    async invokeAction(action) {
      if (action === "fetchNow") return fetchNow();
      return { ok: false, error: `未知操作：${action}` };
    },
    async deactivate() {
      // 停用时务必清理所有定时器与网络连接
      if (timer) clearInterval(timer);
    },
  };
}

module.exports = { activate };
```

---

## 三、受限宿主 API 与消息示例

| 方法 | 所需权限 | 说明 |
|---|---|---|
| `hostApi.submitNotice(submission)` | `notice:submit` | 提交带稳定 `sourceId` 的候选通知；宿主完成去重与原子落盘后返回 ACK |
| `hostApi.getState()` / `setState(patch)` | `storage:state` | 读写本插件专属 `state.json`（游标与非敏感配置） |
| `hostApi.getSecret(key)` / `setSecret` / `deleteSecret` / `hasSecret` | `secrets:credential` | 宿主托管敏感凭据（优先 OS `safeStorage`，不可用时仅存内存会话） |
| `hostApi.updateCardState(cardId, viewModel)` | 清单声明卡片 | 推送首页 / 工作区声明式卡片内容与按钮 |
| `hostApi.updateStatus({ statusDetail, lastSyncedAt })` | 默认允许 | 更新插件管理页展示的运行摘要与上次同步时间 |

### 通知提交消息与 ACK 示例

发送给宿主 `notice.submit` 的负载：
```json
{
  "sourceId": "college-lecture:gbu-cs-2026-12-09-systems",
  "sourceLabel": "学院官网讲座源",
  "sentAt": "2026-12-02",
  "contentFingerprint": "cs.gbu.edu.cn::gbu-cs-2026-12-09-systems",
  "rawText": "主题：分布式存储前沿讲座\n本周五 14:30-16:30 在产研楼报告厅举行。",
  "allowCloudAi": false
}
```

宿主持久化成功后返回的 ACK：
```json
{
  "ok": true,
  "persisted": true,
  "acceptedCount": 1,
  "deduplicatedCount": 0,
  "candidateIds": ["d8f3c6a0-4e4e-4b3b-9c8a-1234567890ab"]
}
```

若插件在提交途中被用户停用，宿主立即撤销旧实例资格并拒绝写入：
```json
{
  "ok": false,
  "persisted": false,
  "acceptedCount": 0,
  "deduplicatedCount": 0,
  "candidateIds": [],
  "code": "INSTANCE_REVOKED",
  "error": "插件实例已停用，拒绝写入数据。"
}
```

---

## 四、打包与热安装步骤

1. **打包为 `.bdpkg`**（标准 ZIP 压缩包，根目录放 `manifest.json` 与 `worker.cjs`）：
   - 在本仓库可直接运行：
     ```bash
     npm run plugin:pack        # 仅打包校园邮箱独立插件包
     npm run plugin:pack:demo   # 同时打包校园邮箱 v1 / v2 / 故障回滚演示包 + 学院讲座源示例包
     ```
   - 产物输出在 `dist/plugins/*.bdpkg`。
2. **热安装到运行中的 BayDesk**：
   - 打开 BayDesk → 右上角齿轮「设置」→ 左侧「插件」→ 点击「安装本地插件包」→ 选择 `baydesk-plugin-college-lectures-1.0.0.bdpkg`。
   - 无需重启 BayDesk，插件即刻启动并出现在插件列表、小组件库和工作区中；点击「配置」→「立即拉取讲座」，首页顶部即显示待确认讲座候选。
3. **热更新与失败恢复**：
   - 升级版本号后重新打包 `.bdpkg`，在「设置 → 插件」点击对应插件行的「更新」即可原地热升级；若新版本启动抛出异常，宿主会自动回滚并重新拉起上一可用版本。
