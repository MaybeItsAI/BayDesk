import type { MailHeaderSummary } from "./imapClient.ts";

export interface LocalHeaderFilterConfig {
  senderKeywords: string[];
  subjectKeywords: string[];
  excludeSubjectKeywords?: string[];
  cloudAiAllowedSources: string[];
}

export const DEFAULT_FILTER_CONFIG: LocalHeaderFilterConfig = {
  senderKeywords: [
    "gbu.edu.cn",
    "教务",
    "学院",
    "学术",
    "辅导员",
    "通知",
    "lecture",
    "notice",
  ],
  subjectKeywords: [
    "通知",
    "讲座",
    "报告",
    "考试",
    "测验",
    "作业",
    "实验",
    "报名",
    "活动",
    "改期",
    "调课",
    "补课",
    "截稿",
    "答辩",
    "ddl",
    "seminar",
  ],
  excludeSubjectKeywords: ["退订", "广告", "促销", "优惠券", "抽奖", "newsletter"],
  cloudAiAllowedSources: [],
};

/**
 * Local header-level pre-filter executed BEFORE fetching any message body.
 * Prevents downloading irrelevant personal/promotional email bodies.
 */
export function matchesLocalHeaderFilter(
  header: Pick<MailHeaderSummary, "from" | "subject">,
  config: LocalHeaderFilterConfig
): { matched: boolean; reason: string } {
  const fromLower = (header.from || "").toLowerCase();
  const subjLower = (header.subject || "").toLowerCase();

  for (const ex of config.excludeSubjectKeywords ?? []) {
    const clean = ex.trim().toLowerCase();
    if (clean && subjLower.includes(clean)) {
      return { matched: false, reason: `主题命中排除词 "${ex}"` };
    }
  }

  const senders = config.senderKeywords.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const subjects = config.subjectKeywords.map((s) => s.trim().toLowerCase()).filter(Boolean);

  const senderHit = senders.length === 0 || senders.some((kw) => fromLower.includes(kw));
  const subjectHit = subjects.length === 0 || subjects.some((kw) => subjLower.includes(kw));

  if (senderHit && subjectHit) {
    return { matched: true, reason: "发件人与主题均命中本地校园通知规则" };
  }
  if (!senderHit && !subjectHit) {
    return { matched: false, reason: "发件人与主题均未命中筛选规则" };
  }
  if (!senderHit) {
    return { matched: false, reason: "发件人未命中筛选规则" };
  }
  return { matched: false, reason: "主题未命中筛选规则" };
}

/**
 * Explicit consent check determining whether a matched email's body is permitted
 * to be sent to the user's configured cloud AI provider.
 * Defaults to false when `cloudAiAllowedSources` is empty.
 */
export function isSourceAllowedForCloudAi(
  fromHeader: string,
  folderDisplayName: string,
  allowedSources: readonly string[]
): boolean {
  const rules = allowedSources.map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (rules.length === 0) return false;
  const target = `${fromHeader} ${folderDisplayName}`.toLowerCase();
  return rules.some((rule) => target.includes(rule));
}
