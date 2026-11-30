export interface CourseTone {
  bg: string;
  ink: string;
}

const COURSE_TONES: CourseTone[] = [
  { bg: "var(--m3-course-blue-bg)", ink: "var(--m3-course-blue-ink)" },
  { bg: "var(--m3-course-green-bg)", ink: "var(--m3-course-green-ink)" },
  { bg: "var(--m3-course-orange-bg)", ink: "var(--m3-course-orange-ink)" },
  { bg: "var(--m3-course-purple-bg)", ink: "var(--m3-course-purple-ink)" },
  { bg: "var(--m3-course-cyan-bg)", ink: "var(--m3-course-cyan-ink)" },
];

export function getCourseTone(courseName: string | null, courses: string[]): CourseTone {
  if (!courseName) {
    return {
      bg: "var(--m3-surface-container)",
      ink: "var(--m3-on-surface-variant)",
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
