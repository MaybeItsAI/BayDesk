import type {
  ArchiveRecord,
  CourseScheduleItem,
  TaskItem,
} from "./types";

export const COURSE_TAGS = new Set(["课程", "作业"]);
export const NON_COURSE_TAGS = new Set(["活动", "讲座", "行政"]);

/**
 * Returns true when a task represents a non-course campus item
 * (such as an activity, lecture, or administrative notice) rather than a course item.
 */
export function isNonCourseTask(
  task: Pick<TaskItem, "intent" | "tags">
): boolean {
  const tags = Array.isArray(task.tags) ? task.tags : [];
  if (tags.some((t) => COURSE_TAGS.has(t.trim()))) {
    return false;
  }
  if (tags.some((t) => NON_COURSE_TAGS.has(t.trim()))) {
    return true;
  }
  return task.intent === "event" || task.intent === "admin";
}

/**
 * Returns true only when a task legitimately belongs to a course.
 * Tasks tagged as 活动/讲座/行政 (without 课程/作业) never count as course items.
 */
export function isCourseTask(
  task: Pick<TaskItem, "intent" | "tags" | "courseOrOrg">
): boolean {
  if (!task.courseOrOrg || !task.courseOrOrg.trim()) return false;
  return !isNonCourseTask(task);
}

/**
 * Derives the display list of courses from configured courses, timetable,
 * archived course files, and course-related tasks only.
 * Activity/lecture/admin organizers are never promoted into courses.
 */
export function deriveCourseNames(
  configuredCourses: readonly string[],
  tasks: readonly Pick<TaskItem, "intent" | "tags" | "courseOrOrg">[],
  archives: readonly Pick<ArchiveRecord, "course" | "status">[] = [],
  timetable: readonly Pick<CourseScheduleItem, "course">[] = []
): string[] {
  const set = new Set<string>();
  for (const c of configuredCourses) {
    const clean = c.trim();
    if (clean) set.add(clean);
  }
  for (const t of tasks) {
    if (isCourseTask(t) && t.courseOrOrg) {
      set.add(t.courseOrOrg.trim());
    }
  }
  for (const a of archives) {
    if (a.status === "archived" && a.course?.trim()) {
      set.add(a.course.trim());
    }
  }
  for (const s of timetable) {
    if (s.course?.trim()) {
      set.add(s.course.trim());
    }
  }
  return Array.from(set);
}
