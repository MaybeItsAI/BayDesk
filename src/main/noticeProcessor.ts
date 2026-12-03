import { randomUUID } from "node:crypto";
import { isLocalAiEndpoint } from "../shared/aiEndpoint.ts";
import { applyCourseBindingPolicy } from "../shared/courseFilter.ts";
import { resolveEventKind } from "../shared/eventModel.ts";
import type { CommitNoticeDecision, TaskItem } from "../shared/types";
import type {
  CommitPendingCandidateDecision,
  PersistedNoticeCandidate,
  PluginNoticeItemInput,
  PluginNoticeSubmission,
  PluginNoticeSubmitAck,
} from "../shared/pluginTypes.ts";
import {
  analyzeNoticeText,
  detectSensitiveContent,
  postValidateNotice,
  type RawNoticeModelOutput,
  type ValidatedNoticeItem,
} from "./aiEngine.ts";
import {
  normalizeReferenceDate,
  parseNoticeLocally,
  resolveRelativeDateExpression,
} from "./localNoticeParser.ts";
import type { BayDeskStore } from "./store.ts";
import { matchExistingTask } from "./taskMatcher.ts";

export { normalizeReferenceDate, parseNoticeLocally, resolveRelativeDateExpression };

export function buildCandidateDraft(
  item: ValidatedNoticeItem,
  rawSourceText: string,
  configuredCourses: readonly string[],
  fallbackName?: string,
  sourceLabel?: string
): Omit<TaskItem, "id" | "createdAt" | "updatedAt"> {
  const p = item.parsed;
  const cleanSource = sourceLabel?.trim() || fallbackName?.trim() || undefined;
  const tags = Array.isArray(p.tags) ? p.tags : [];
  const title = p.title || "未命名校园事项";
  const kind = resolveEventKind({
    kind: p.kind,
    intent: p.intent,
    tags,
    title,
    startDatetime: p.start_datetime ?? null,
    endDatetime: p.end_datetime ?? null,
  });
  const baseDraft: Omit<TaskItem, "id" | "createdAt" | "updatedAt"> = {
    intent: p.intent,
    kind,
    tags,
    title,
    courseOrOrg: p.course_or_org,
    suggestedCourse: null,
    dueDatetime: p.due_datetime,
    startDatetime: p.start_datetime ?? null,
    endDatetime: p.end_datetime ?? null,
    locationOrLink: p.location_or_link,
    confidence: p.confidence,
    status: p.needs_review ? "needs_review" : "active",
    missingFields: p.missing_fields,
    validationWarnings: item.validationWarnings,
    reason: p.reason,
    rawSourceText: rawSourceText || fallbackName || "通知",
    ...(cleanSource ? { sourceLabel: cleanSource } : {}),
  };
  return applyCourseBindingPolicy(baseDraft, configuredCourses);
}

function buildFromPluginItemInput(
  input: PluginNoticeItemInput,
  rawSourceText: string,
  sourceLabel: string,
  courses: readonly string[],
  allowedTagNames: readonly string[],
  referenceDateStr: string
): Omit<TaskItem, "id" | "createdAt" | "updatedAt"> {
  const parsed: RawNoticeModelOutput = {
    intent: input.intent ?? (input.kind === "event" ? "event" : "ddl"),
    kind: input.kind,
    tags: Array.isArray(input.tags) ? [...input.tags] : [],
    title: input.title.trim() || "未命名通知事项",
    course_or_org: input.courseOrOrg ?? null,
    time_quote: input.dueDatetime ?? null,
    due_datetime: input.dueDatetime ?? null,
    start_datetime: input.startDatetime ?? null,
    end_datetime: input.endDatetime ?? null,
    location_or_link: input.locationOrLink ?? null,
    confidence: typeof input.confidence === "number" ? input.confidence : 0.9,
    needs_review: Boolean(input.needsReview),
    missing_fields: input.dueDatetime ? [] : ["due_datetime"],
    reason: input.reason?.trim() || `源自 ${sourceLabel}`,
  };
  const warnings = postValidateNotice(
    parsed,
    rawSourceText || input.title,
    referenceDateStr,
    [...allowedTagNames]
  );
  return buildCandidateDraft(
    { parsed, validationWarnings: warnings },
    rawSourceText,
    courses,
    undefined,
    sourceLabel
  );
}

export function commitNoticeDecisionsToStore(
  store: BayDeskStore,
  decisions: readonly CommitNoticeDecision[]
): { createdCount: number; updatedCount: number; tasks: TaskItem[] } {
  const nowIso = new Date().toISOString();
  const affected: TaskItem[] = [];
  let createdCount = 0;
  let updatedCount = 0;

  const configuredCourses = store.getCourses();
  for (const decision of decisions) {
    if (decision.action === "skip") continue;
    const normalizedDraft = applyCourseBindingPolicy(
      { ...decision.draft, kind: resolveEventKind(decision.draft) },
      configuredCourses
    );
    if (decision.action === "update" && decision.targetTaskId) {
      const updated = store.updateTask(decision.targetTaskId, {
        title: normalizedDraft.title,
        kind: normalizedDraft.kind,
        tags: normalizedDraft.tags,
        courseOrOrg: normalizedDraft.courseOrOrg,
        suggestedCourse: normalizedDraft.suggestedCourse ?? null,
        dueDatetime: normalizedDraft.dueDatetime,
        startDatetime: normalizedDraft.startDatetime ?? null,
        endDatetime: normalizedDraft.endDatetime ?? null,
        locationOrLink: normalizedDraft.locationOrLink,
        status: normalizedDraft.status,
        missingFields: normalizedDraft.missingFields,
        validationWarnings: normalizedDraft.validationWarnings,
        reason: normalizedDraft.reason,
        rawSourceText: normalizedDraft.rawSourceText,
        ...(normalizedDraft.sourceLabel ? { sourceLabel: normalizedDraft.sourceLabel } : {}),
      });
      if (updated) {
        updatedCount += 1;
        affected.push(updated);
      }
      continue;
    }
    const task: TaskItem = {
      id: randomUUID(),
      ...normalizedDraft,
      status: "active",
      validationWarnings: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.addTask(task);
    createdCount += 1;
    affected.push(task);
  }

  return { createdCount, updatedCount, tasks: affected };
}

export function commitPendingNoticeDecisions(
  store: BayDeskStore,
  decisions: readonly CommitPendingCandidateDecision[]
): { createdCount: number; updatedCount: number; tasks: TaskItem[] } {
  const batchDecisions: CommitNoticeDecision[] = decisions.map((d) => ({
    action: d.action,
    draft: d.draft,
    targetTaskId: d.targetTaskId,
  }));
  const result = commitNoticeDecisionsToStore(store, batchDecisions);
  const candidateIds = decisions.map((d) => d.candidateId).filter(Boolean);
  if (candidateIds.length > 0) {
    store.removePendingNoticeCandidates(candidateIds, true);
  }
  return result;
}

/**
 * Processes a notice submission from a plugin, runs privacy/AI/local parsing & reschedule
 * matching, checks session eligibility right before persisting, deduplicates atomically,
 * and returns a persistence ACK to the plugin.
 */
export async function ingestPluginNoticeSubmission(params: {
  store: BayDeskStore;
  pluginId: string;
  submission: PluginNoticeSubmission;
  isStillEligible: () => boolean;
  onPersisted?: () => void;
}): Promise<PluginNoticeSubmitAck> {
  const { store, pluginId, submission, isStillEligible, onPersisted } = params;
  const sourceId = submission.sourceId?.trim();
  if (!sourceId) {
    return {
      ok: false,
      persisted: false,
      acceptedCount: 0,
      deduplicatedCount: 0,
      candidateIds: [],
      error: "候选通知缺少稳定的来源标识（sourceId）。",
      code: "INVALID_SOURCE_ID",
    };
  }

  if (!isStillEligible()) {
    return {
      ok: false,
      persisted: false,
      acceptedCount: 0,
      deduplicatedCount: 0,
      candidateIds: [],
      error: "插件实例已停用，拒绝写入数据。",
      code: "INSTANCE_REVOKED",
    };
  }

  const rawText = (submission.rawText ?? "").trim();
  const sourceLabel = submission.sourceLabel?.trim() || pluginId;
  const referenceDateStr = normalizeReferenceDate(submission.sentAt);
  const courses = store.getCourses();
  const eventTags = store.getEventTags();
  const allowedTagNames = eventTags.map((t) => t.name);

  let drafts: Array<{
    subKey: string;
    draft: Omit<TaskItem, "id" | "createdAt" | "updatedAt">;
  }> = [];

  if (Array.isArray(submission.items) && submission.items.length > 0) {
    drafts = submission.items.slice(0, 10).map((item, idx) => ({
      subKey: item.subKey?.trim() || String(idx),
      draft: buildFromPluginItemInput(
        item,
        rawText,
        sourceLabel,
        courses,
        allowedTagNames,
        referenceDateStr
      ),
    }));
  } else {
    if (!rawText) {
      return {
        ok: true,
        persisted: true,
        acceptedCount: 0,
        deduplicatedCount: 0,
        ignored: true,
        candidateIds: [],
      };
    }

    const aiConfig = store.getAiRuntimeConfig();
    let validated: ValidatedNoticeItem[] | null = null;

    if (
      submission.allowCloudAi &&
      (aiConfig.apiKey.trim() || isLocalAiEndpoint(aiConfig.baseUrl))
    ) {
      const privacy = detectSensitiveContent(rawText);
      if (privacy.sensitive) {
        return {
          ok: false,
          persisted: false,
          acceptedCount: 0,
          deduplicatedCount: 0,
          blockedByPrivacy: true,
          candidateIds: [],
          error: privacy.reason ?? "检测到敏感内容，已拦截云端解析。",
          code: "PRIVACY_BLOCKED",
        };
      }
      const aiResult = await analyzeNoticeText(
        aiConfig,
        rawText,
        courses,
        eventTags,
        referenceDateStr
      );
      if (!aiResult.error && !aiResult.blockedByPrivacy) {
        const items =
          aiResult.parsedItems && aiResult.parsedItems.length > 0
            ? aiResult.parsedItems
            : aiResult.parsed
              ? [{ parsed: aiResult.parsed, validationWarnings: aiResult.validationWarnings }]
              : [];
        if (items.length > 0) validated = items;
      }
    }

    if (!validated) {
      validated = parseNoticeLocally(rawText, courses, eventTags, referenceDateStr);
    }

    const actionable = validated.filter((it) => it.parsed.intent !== "ignore");
    if (actionable.length === 0) {
      return {
        ok: true,
        persisted: true,
        acceptedCount: 0,
        deduplicatedCount: 0,
        ignored: true,
        candidateIds: [],
      };
    }

    drafts = actionable.map((item, idx) => ({
      subKey: String(idx),
      draft: buildCandidateDraft(item, rawText, courses, undefined, sourceLabel),
    }));
  }

  // Re-check eligibility AFTER any async AI work and BEFORE persisting to BayDeskStore
  if (!isStillEligible()) {
    return {
      ok: false,
      persisted: false,
      acceptedCount: 0,
      deduplicatedCount: 0,
      candidateIds: [],
      error: "插件实例在解析期间已停用，已丢弃迟到数据。",
      code: "INSTANCE_REVOKED",
    };
  }

  const existingTasks = store.getTasks();
  const nowIso = new Date().toISOString();
  const incomingCandidates: PersistedNoticeCandidate[] = drafts.map(({ subKey, draft }) => {
    const id = randomUUID();
    const sourceKey = `${pluginId}::${sourceId}#${subKey}`;
    const fingerprint = submission.contentFingerprint
      ? `${pluginId}::fp::${submission.contentFingerprint}#${subKey}`
      : undefined;
    return {
      id,
      tempId: id,
      pluginId,
      sourceId,
      sourceKey,
      sourceLabel,
      ...(fingerprint ? { contentFingerprint: fingerprint } : {}),
      ...(submission.sentAt ? { sentAt: submission.sentAt } : {}),
      receivedAt: nowIso,
      draft,
      matchedExisting: matchExistingTask(draft, existingTasks),
    };
  });

  const persisted = store.upsertPendingNoticeCandidates(incomingCandidates);
  if (persisted.accepted.length > 0) onPersisted?.();

  return {
    ok: true,
    persisted: true,
    acceptedCount: persisted.accepted.length,
    deduplicatedCount: persisted.deduplicatedCount,
    candidateIds: persisted.accepted.map((c) => c.id),
  };
}
