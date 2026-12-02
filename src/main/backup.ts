import type {
  AppStateSnapshot,
  ArchiveRecord,
  CourseMeta,
  CourseScheduleItem,
  EventTag,
  LocalTemplate,
  ProfileField,
  ScratchpadNote,
  TaskItem,
} from "../shared/types";

export interface BayDeskBackupPayload {
  format: "baydesk-backup";
  version: 1;
  exportedAt: string;
  includeSensitiveProfile: boolean;
  data: {
    tasks: TaskItem[];
    archives: ArchiveRecord[];
    courses: string[];
    courseMetas?: Record<string, CourseMeta>;
    eventTags: EventTag[];
    templates: LocalTemplate[];
    timetable: CourseScheduleItem[];
    notes?: ScratchpadNote[];
    profileFields: ProfileField[];
  };
}

export function createBackupPayload(
  snapshot: AppStateSnapshot,
  options: { includeSensitiveProfile?: boolean } = {}
): BayDeskBackupPayload {
  const includeSensitive = Boolean(options.includeSensitiveProfile);
  // API Key is NEVER exported in backups for security
  const profileFields: ProfileField[] = snapshot.profileFields.map((field) =>
    field.sensitive && !includeSensitive
      ? { ...field, value: "" }
      : { ...field }
  );

  return {
    format: "baydesk-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    includeSensitiveProfile: includeSensitive,
    data: {
      tasks: snapshot.tasks,
      archives: snapshot.archives,
      courses: snapshot.settings.courses,
      courseMetas: snapshot.settings.courseMetas ?? {},
      eventTags: snapshot.settings.eventTags,
      templates: snapshot.templates,
      timetable: snapshot.timetable ?? [],
      notes: snapshot.notes ?? [],
      profileFields,
    },
  };
}

export function parseBackupPayload(rawJson: string): BayDeskBackupPayload["data"] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error("备份文件不是合法的 JSON 格式。");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("备份文件结构无效。");
  }

  const obj = parsed as Partial<BayDeskBackupPayload>;
  if (obj.format !== "baydesk-backup" || !obj.data || typeof obj.data !== "object") {
    throw new Error("这不是有效的 BayDesk 备份文件。");
  }

  const d = obj.data as Partial<BayDeskBackupPayload["data"]>;
  return {
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    archives: Array.isArray(d.archives) ? d.archives : [],
    courses: Array.isArray(d.courses)
      ? d.courses.filter((c): c is string => typeof c === "string" && c.trim().length > 0)
      : [],
    courseMetas:
      d.courseMetas && typeof d.courseMetas === "object" && !Array.isArray(d.courseMetas)
        ? (d.courseMetas as Record<string, CourseMeta>)
        : {},
    eventTags: Array.isArray(d.eventTags) ? d.eventTags : [],
    templates: Array.isArray(d.templates) ? d.templates : [],
    timetable: Array.isArray(d.timetable) ? d.timetable : [],
    notes: Array.isArray(d.notes) ? d.notes : [],
    profileFields: Array.isArray(d.profileFields) ? d.profileFields : [],
  };
}
