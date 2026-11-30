import type { EventTag, TagColorKey } from "../../../shared/types";

export interface CourseTone {
  bg: string;
  ink: string;
}

const COURSE_TONES: CourseTone[] = [
  { bg: "var(--course-blue-bg)", ink: "var(--course-blue-ink)" },
  { bg: "var(--course-green-bg)", ink: "var(--course-green-ink)" },
  { bg: "var(--course-orange-bg)", ink: "var(--course-orange-ink)" },
  { bg: "var(--course-purple-bg)", ink: "var(--course-purple-ink)" },
  { bg: "var(--course-cyan-bg)", ink: "var(--course-cyan-ink)" },
];

export const TAG_COLOR_ORDER: TagColorKey[] = [
  "blue",
  "purple",
  "emerald",
  "amber",
  "cyan",
  "rose",
  "slate",
];

export const TAG_COLOR_SWATCHES: Record<TagColorKey, string> = {
  blue: "#2563eb",
  purple: "#7c3aed",
  emerald: "#059669",
  amber: "#d97706",
  cyan: "#0891b2",
  rose: "#e11d48",
  slate: "#475569",
};

const TAG_TONES: Record<TagColorKey, CourseTone> = {
  blue: { bg: "var(--course-blue-bg)", ink: "var(--course-blue-ink)" },
  purple: { bg: "var(--course-purple-bg)", ink: "var(--course-purple-ink)" },
  emerald: { bg: "var(--course-green-bg)", ink: "var(--course-green-ink)" },
  amber: { bg: "var(--tone-amber-bg)", ink: "var(--tone-amber-ink)" },
  cyan: { bg: "var(--course-cyan-bg)", ink: "var(--course-cyan-ink)" },
  rose: { bg: "var(--tone-danger-bg)", ink: "var(--tone-danger-ink)" },
  slate: { bg: "var(--surface-muted)", ink: "var(--ink-secondary)" },
};

export function getTagToneByColor(color: TagColorKey): CourseTone {
  return TAG_TONES[color] ?? TAG_TONES.blue;
}

export function getTagTone(tagName: string, eventTags: EventTag[]): CourseTone {
  const matched = eventTags.find((t) => t.name === tagName);
  if (matched) return getTagToneByColor(matched.color);
  return TAG_TONES.slate;
}

export function getCourseTone(courseName: string | null, courses: string[]): CourseTone {
  if (!courseName) {
    return {
      bg: "var(--surface-muted)",
      ink: "var(--ink-secondary)",
    };
  }
  const idx = courses.indexOf(courseName);
  if (idx >= 0) {
    return COURSE_TONES[idx % COURSE_TONES.length];
  }
  let hash = 0;
  for (let i = 0; i < courseName.length; i++) {
    hash = (hash * 31 + courseName.charCodeAt(i)) >>> 0;
  }
  return COURSE_TONES[hash % COURSE_TONES.length];
}
