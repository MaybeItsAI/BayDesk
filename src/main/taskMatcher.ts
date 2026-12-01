import type { NoticeCandidateMatch, TaskItem } from "../shared/types";

export function normalizeMatchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s\-_.,，。:：;；()（）[\]【】《》「」!！?？/\\]+/g, "")
    .trim();
}

function buildBigrams(normalized: string): Set<string> {
  const grams = new Set<string>();
  if (normalized.length <= 2) {
    if (normalized) grams.add(normalized);
    return grams;
  }
  for (let i = 0; i < normalized.length - 1; i += 1) {
    grams.add(normalized.slice(i, i + 2));
  }
  return grams;
}

export function computeTitleSimilarity(a: string, b: string): number {
  const na = normalizeMatchText(a);
  const nb = normalizeMatchText(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return Math.max(0.75, ratio);
  }

  const ga = buildBigrams(na);
  const gb = buildBigrams(nb);
  let overlap = 0;
  for (const gram of ga) {
    if (gb.has(gram)) overlap += 1;
  }
  const union = ga.size + gb.size - overlap;
  return union === 0 ? 0 : overlap / union;
}

export function matchExistingTask(
  candidate: Pick<TaskItem, "title" | "courseOrOrg" | "dueDatetime">,
  existingTasks: readonly TaskItem[]
): NoticeCandidateMatch | undefined {
  let best: NoticeCandidateMatch | undefined;

  for (const existing of existingTasks) {
    if (existing.status === "completed") continue;

    const titleScore = computeTitleSimilarity(candidate.title, existing.title);
    const sameCourse =
      Boolean(candidate.courseOrOrg && existing.courseOrOrg) &&
      normalizeMatchText(candidate.courseOrOrg!) ===
        normalizeMatchText(existing.courseOrOrg!);
    const differentCourse =
      Boolean(candidate.courseOrOrg && existing.courseOrOrg) && !sameCourse;

    if (differentCourse && titleScore < 0.85) continue;

    const composite = Math.min(1, titleScore + (sameCourse ? 0.16 : 0));
    const threshold = sameCourse ? 0.56 : 0.72;
    if (composite < threshold) continue;

    const isDateChanged =
      Boolean(candidate.dueDatetime) &&
      candidate.dueDatetime !== existing.dueDatetime;

    const reason = isDateChanged
      ? `与已有日程「${existing.title}」高度相似，检测到时间变更（${existing.dueDatetime ?? "未定"} → ${candidate.dueDatetime}）`
      : `疑似与已有日程「${existing.title}」重复`;

    if (!best || composite > best.score) {
      best = {
        taskId: existing.id,
        title: existing.title,
        courseOrOrg: existing.courseOrOrg,
        dueDatetime: existing.dueDatetime,
        score: Number(composite.toFixed(2)),
        isDateChanged,
        reason,
      };
    }
  }

  return best;
}
