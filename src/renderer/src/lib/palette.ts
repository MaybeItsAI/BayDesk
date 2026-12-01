import type { EventTag, TagColorKey } from "../../../shared/types";

export interface CourseTone {
  bg: string;
  ink: string;
  border: string;
}

export type TonalFamilyKey = "mist" | "sage" | "sand" | "mauve" | "clay";

export interface TonalSurface {
  key: TonalFamilyKey;
  bg: string;
  ink: string;
  muted: string;
  bar: string;
}

export const TONAL_FAMILIES: Record<TonalFamilyKey, TonalSurface> = {
  mist: {
    key: "mist",
    bg: "var(--tonal-mist-bg)",
    ink: "var(--tonal-mist-ink)",
    muted: "var(--tonal-mist-muted)",
    bar: "var(--tonal-mist-bar)",
  },
  sage: {
    key: "sage",
    bg: "var(--tonal-sage-bg)",
    ink: "var(--tonal-sage-ink)",
    muted: "var(--tonal-sage-muted)",
    bar: "var(--tonal-sage-bar)",
  },
  sand: {
    key: "sand",
    bg: "var(--tonal-sand-bg)",
    ink: "var(--tonal-sand-ink)",
    muted: "var(--tonal-sand-muted)",
    bar: "var(--tonal-sand-bar)",
  },
  mauve: {
    key: "mauve",
    bg: "var(--tonal-mauve-bg)",
    ink: "var(--tonal-mauve-ink)",
    muted: "var(--tonal-mauve-muted)",
    bar: "var(--tonal-mauve-bar)",
  },
  clay: {
    key: "clay",
    bg: "var(--tonal-clay-bg)",
    ink: "var(--tonal-clay-ink)",
    muted: "var(--tonal-clay-muted)",
    bar: "var(--tonal-clay-bar)",
  },
};

const TONAL_ORDER: TonalFamilyKey[] = ["mist", "sage", "sand", "mauve", "clay"];

export const TAG_COLOR_ORDER: TagColorKey[] = [
  "blue",
  "purple",
  "emerald",
  "cyan",
  "slate",
  "amber",
  "rose",
];

export const TAG_COLOR_SWATCHES: Record<TagColorKey, string> = {
  blue: "#5b82c4",
  purple: "#846cb5",
  emerald: "#559472",
  amber: "#b5844a",
  cyan: "#5889a8",
  rose: "#ba6e74",
  slate: "#6b7382",
};

const TAG_TONES: Record<TagColorKey, CourseTone> = {
  blue: {
    bg: "var(--tonal-mist-bg)",
    ink: "var(--tonal-mist-ink)",
    border: "transparent",
  },
  purple: {
    bg: "var(--tonal-mauve-bg)",
    ink: "var(--tonal-mauve-ink)",
    border: "transparent",
  },
  emerald: {
    bg: "var(--tonal-sage-bg)",
    ink: "var(--tonal-sage-ink)",
    border: "transparent",
  },
  amber: {
    bg: "var(--tonal-sand-bg)",
    ink: "var(--tonal-sand-ink)",
    border: "transparent",
  },
  cyan: {
    bg: "var(--tonal-mist-bg)",
    ink: "var(--tonal-mist-ink)",
    border: "transparent",
  },
  rose: {
    bg: "var(--tonal-clay-bg)",
    ink: "var(--tonal-clay-ink)",
    border: "transparent",
  },
  slate: {
    bg: "var(--surface-tonal)",
    ink: "var(--ink-secondary)",
    border: "transparent",
  },
};

export function getTagToneByColor(color: TagColorKey): CourseTone {
  return TAG_TONES[color] ?? TAG_TONES.blue;
}

export function getTagTone(tagName: string, eventTags: EventTag[]): CourseTone {
  const matched = eventTags.find((t) => t.name === tagName);
  if (matched) return getTagToneByColor(matched.color);
  return TAG_TONES.slate;
}

function resolveCourseIndex(courseName: string, courses: string[]): number {
  const idx = courses.indexOf(courseName);
  if (idx >= 0) return idx;
  let hash = 0;
  for (let i = 0; i < courseName.length; i++) {
    hash = (hash * 31 + courseName.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function getTonalSurface(
  courseName: string | null,
  courses: string[],
  fallbackIndex = 0
): TonalSurface {
  if (!courseName) {
    return TONAL_FAMILIES[TONAL_ORDER[Math.abs(fallbackIndex) % TONAL_ORDER.length]];
  }
  const idx = resolveCourseIndex(courseName, courses);
  return TONAL_FAMILIES[TONAL_ORDER[idx % TONAL_ORDER.length]];
}

export function getTonalByIndex(index: number): TonalSurface {
  return TONAL_FAMILIES[TONAL_ORDER[Math.abs(index) % TONAL_ORDER.length]];
}

export function getCourseTone(courseName: string | null, courses: string[]): CourseTone {
  if (!courseName) {
    return {
      bg: "var(--surface-tonal)",
      ink: "var(--ink-secondary)",
      border: "transparent",
    };
  }
  const t = getTonalSurface(courseName, courses);
  return {
    bg: t.bg,
    ink: t.ink,
    border: "transparent",
  };
}
