"use strict";

/**
 * 示例插件：学院官网讲座源（无需修改任何 BayDesk 宿主代码）
 * 演示如何通过 BayDesk 插件宿主 API：
 * 1. 提交带稳定 sourceId 的候选通知
 * 2. 推送首页卡片视图模型
 * 3. 提供通用配置与「立即拉取」操作
 */
async function activate(hostApi) {
  let state = Object.assign(
    {
      feedUrl: "https://cs.gbu.edu.cn/lectures.json",
      lastSyncedAt: null,
      fetchedCount: 0,
    },
    (await hostApi.getState()) || {}
  );

  async function syncCard() {
    await hostApi.updateCardState("college-lectures-card", {
      cardId: "college-lectures-card",
      title: "学院讲座源",
      badge: state.lastSyncedAt ? "已同步" : "待同步",
      badgeTone: state.lastSyncedAt ? "success" : "default",
      metrics: [
        { label: "累计推送", value: `${state.fetchedCount} 条` },
        {
          label: "上次同步",
          value: state.lastSyncedAt ? state.lastSyncedAt.slice(11, 19) : "未同步",
        },
      ],
      actions: [{ id: "fetchNow", label: "拉取最新讲座", tone: "primary" }],
    });
  }

  async function fetchSampleLectures() {
    // 真实插件中可在此用 fetch(state.feedUrl) 拉取学院公告 HTML/RSS/JSON
    const sample = {
      id: "gbu-cs-2026-12-09-systems",
      publishedDate: "2026-12-02",
      title: "分布式存储与操作系统前沿学术讲座",
      startDatetime: "2026-12-09 14:30",
      endDatetime: "2026-12-09 16:30",
      location: "产研楼 A301 报告厅",
    };

    const ack = await hostApi.submitNotice({
      sourceId: `college-lecture:${sample.id}`,
      sourceLabel: "学院官网讲座源",
      sentAt: sample.publishedDate,
      rawText: `${sample.title} 将于 ${sample.startDatetime}-${sample.endDatetime.slice(11)} 在 ${sample.location} 举行。`,
      allowCloudAi: false,
      items: [
        {
          title: sample.title,
          intent: "event",
          kind: "event",
          tags: ["讲座"],
          dueDatetime: sample.startDatetime,
          startDatetime: sample.startDatetime,
          endDatetime: sample.endDatetime,
          locationOrLink: sample.location,
          reason: "来自学院官网讲座源",
        },
      ],
    });

    if (ack.ok && ack.persisted) {
      state.lastSyncedAt = new Date().toISOString();
      state.fetchedCount += ack.acceptedCount;
      await hostApi.setState(state);
      await hostApi.updateStatus({
        statusDetail: `最近拉取新增 ${ack.acceptedCount} 条`,
        lastSyncedAt: state.lastSyncedAt,
      });
      await syncCard();
      return {
        ok: true,
        message:
          ack.acceptedCount > 0
            ? `已推送 ${ack.acceptedCount} 条讲座候选到首页`
            : "暂无新增讲座（已自动去重）",
      };
    }
    return { ok: false, error: ack.error || "推送失败" };
  }

  await syncCard();

  return {
    async getPanelState() {
      return {
        pluginId: hostApi.pluginId,
        title: "学院官网讲座源",
        fields: [
          {
            key: "feedUrl",
            label: "公告地址",
            type: "text",
            placeholder: "https://cs.gbu.edu.cn/lectures.json",
          },
        ],
        values: { feedUrl: state.feedUrl },
        secretStatus: {},
        actions: [{ id: "fetchNow", label: "立即拉取", tone: "primary" }],
      };
    },
    async saveConfig(patch) {
      if (typeof patch.feedUrl === "string" && patch.feedUrl.trim()) {
        state.feedUrl = patch.feedUrl.trim();
        await hostApi.setState(state);
        await syncCard();
      }
      return { ok: true, message: "已保存讲座源地址" };
    },
    async invokeAction(action) {
      if (action === "fetchNow") return fetchSampleLectures();
      return { ok: false, error: `未知操作：${action}` };
    },
    async deactivate() {
      // 清理定时器/连接
    },
  };
}

module.exports = { activate };
