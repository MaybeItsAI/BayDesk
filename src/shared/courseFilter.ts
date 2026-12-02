import { resolveEventKind } from "./eventModel.ts";
import type {
  ArchiveRecord,
  CourseScheduleItem,
  TaskItem,
} from "./types";

export const HOMEWORK_TAGS = new Set(["作业", "实验"]);
export const COURSE_TAGS = new Set(["课程", "作业", "实验"]);
export const NON_COURSE_TAGS = new Set(["活动", "讲座", "行政"]);
const SURVEY_OR_ADMIN_RE = /(?:问卷|评教|填报|报名|申请表|统计表|体检|放假|调休)/i;
const HOMEWORK_TITLE_RE = /(?:作业|实验|lab|习题|报告|论文|project|大作业|编程题|quiz|预习)/i;

/**
 * Returns true when a task represents a homework / assignment item.
 * Per product design, courses bind ONLY to homework items (not surveys, lectures, activities, or admin notices).
 */
export function isHomeworkTask(
  task: Pick<TaskItem, "kind" | "intent" | "tags" | "title" | "startDatetime" | "endDatetime">
): boolean {
  const tags = Array.isArray(task.tags) ? task.tags.map((t) => t.trim()) : [];
  if (tags.some((t) => HOMEWORK_TAGS.has(t))) {
    return true;
  }
  if (tags.some((t) => NON_COURSE_TAGS.has(t)) || tags.includes("课程")) {
    return false;
  }
  const kind = resolveEventKind(task);
  if (kind !== "task") return false;
  const title = task.title ?? "";
  if (SURVEY_OR_ADMIN_RE.test(title) && !HOMEWORK_TITLE_RE.test(title)) {
    return false;
  }
  if (task.intent === "admin" && !HOMEWORK_TITLE_RE.test(title)) {
    return false;
  }
  return task.intent === "ddl" || HOMEWORK_TITLE_RE.test(title);
}

/**
 * Returns true when a task represents a non-course campus item
 * (anything other than homework).
 */
export function isNonCourseTask(
  task: Pick<TaskItem, "kind" | "intent" | "tags" | "title" | "startDatetime" | "endDatetime">
): boolean {
  return !isHomeworkTask(task);
}

/**
 * Returns true only when a task is a homework item AND is bound to a course.
 */
export function isCourseTask(
  task: Pick<TaskItem, "kind" | "intent" | "tags" | "title" | "courseOrOrg" | "startDatetime" | "endDatetime">
): boolean {
  if (!task.courseOrOrg || !task.courseOrOrg.trim()) return false;
  return isHomeworkTask(task);
}

/**
 * Matches a candidate course name against the user's configured courses list.
 */
export function matchConfiguredCourse(
  rawCourse: string | null | undefined,
  configuredCourses: readonly string[]
): string | null {
  const clean = (rawCourse ?? "").trim();
  if (!clean || configuredCourses.length === 0) return null;
  const lower = clean.toLowerCase();
  for (const c of configuredCourses) {
    if (c.trim().toLowerCase() === lower) return c.trim();
  }
  return null;
}

/**
 * Enforces the course-binding policy on a parsed or newly created draft:
 * 1. Only homework tasks can bind to a course.
 * 2. If the detected course is not in `configuredCourses`, the homework defaults to
 *    NO course (`courseOrOrg: null`) and preserves `suggestedCourse` so the UI prompts
 *    the user with a pre-filled course confirmation.
 */
export function applyCourseBindingPolicy<
  T extends Pick<
    TaskItem,
    "kind" | "intent" | "tags" | "title" | "courseOrOrg" | "suggestedCourse" | "startDatetime" | "endDatetime"
  >,
>(draft: T, configuredCourses: readonly string[]): T {
  const hw = isHomeworkTask(draft);
  if (!hw) {
    return {
      ...draft,
      courseOrOrg: null,
      suggestedCourse: null,
    };
  }

  const candidate = (draft.courseOrOrg ?? draft.suggestedCourse ?? "").trim();
  if (!candidate) {
    return {
      ...draft,
      courseOrOrg: null,
      suggestedCourse: null,
    };
  }

  const matched = matchConfiguredCourse(candidate, configuredCourses);
  if (matched) {
    return {
      ...draft,
      courseOrOrg: matched,
      suggestedCourse: null,
    };
  }

  return {
    ...draft,
    courseOrOrg: null,
    suggestedCourse: candidate,
  };
}

/**
 * Derives the display list of courses from configured courses, timetable,
 * and archived course files. Unconfigured task names are never silently promoted.
 */
export function deriveCourseNames(
  configuredCourses: readonly string[],
  tasks: readonly Pick<TaskItem, "kind" | "intent" | "tags" | "title" | "courseOrOrg" | "startDatetime" | "endDatetime">[],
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
