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
