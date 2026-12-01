import type { EventTag, ProfileField } from "../shared/types";

export const DEFAULT_EVENT_TAGS: EventTag[] = [
  {
    id: "tag-assignment",
    name: "作业",
    examples: "课后作业、实验报告、Lab提交、论文截稿、小组项目DDL",
    color: "blue",
  },
  {
    id: "tag-lecture",
    name: "讲座",
    examples: "学术讲座、Seminar、宣讲会、分享会、工作坊",
    color: "purple",
  },
  {
    id: "tag-course",
    name: "课程",
    examples: "调课通知、补课安排、随堂测验、考试时间、分组答辩",
    color: "emerald",
  },
  {
    id: "tag-admin",
    name: "行政",
    examples: "调查问卷、信息填报、评教、奖学金申请、辅导员通知、放假安排",
    color: "amber",
  },
  {
    id: "tag-activity",
    name: "活动",
    examples: "社团招新、志愿活动、比赛报名、校园文体活动",
    color: "cyan",
  },
];

export const DEFAULT_PROFILE_FIELDS: ProfileField[] = [
  { id: "pf-name", key: "STUDENT_NAME", label: "姓名", value: "" },
  { id: "pf-id", key: "STUDENT_ID", label: "学号", value: "" },
  { id: "pf-major", key: "MAJOR", label: "专业", value: "" },
  { id: "pf-email", key: "EMAIL", label: "校园邮箱", value: "" },
  { id: "pf-dorm", key: "DORM", label: "宿舍号", value: "" },
  { id: "pf-phone", key: "PHONE", label: "联系电话", value: "", sensitive: true },
];
