import type { EventTag, LocalTemplate, ProfileField } from "../shared/types";

export const DEFAULT_REMIND_BEFORE_MINUTES = [1440, 120, 30] as const;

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
    color: "slate",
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

export const DEFAULT_TEMPLATES: LocalTemplate[] = [
  {
    id: "tpl-leave",
    name: "课程请假邮件",
    category: "学业沟通",
    body: `尊敬的老师：

您好！我是 {{MAJOR}} 专业的 {{STUDENT_NAME}}（学号：{{STUDENT_ID}}）。
因故无法按时参加本次课程，特向您申请请假。课后我会及时补齐讲义与作业，如有需要我也可提供相关证明。

此致
敬礼！

{{STUDENT_NAME}}
{{EMAIL}}`,
  },
  {
    id: "tpl-late-hw",
    name: "作业补交/延期说明",
    category: "学业沟通",
    body: `老师/助教您好：

我是 {{STUDENT_NAME}}（学号：{{STUDENT_ID}}，{{MAJOR}}）。
关于本次作业提交，因特殊情况希望申请延期/补交，目前已完成大部分内容，预计将在 [填写时间] 前提交完整版本。给您添麻烦了，感谢理解！

联系方式：{{EMAIL}}`,
  },
  {
    id: "tpl-professor-meet",
    name: "导师/实验室约见邮件",
    category: "科研交流",
    body: `尊敬的老师：

您好！我是 {{MAJOR}} 专业的 {{STUDENT_NAME}}（学号：{{STUDENT_ID}}）。
我对您课题组的研究方向非常感兴趣，希望能预约您方便的时间（例如本周 [周X 下午]）进行 15 分钟左右的交流，向您请教课题组近况与学习建议。

期待您的回复，祝工作顺利！

{{STUDENT_NAME}}
{{EMAIL}}`,
  },
  {
    id: "tpl-self-intro",
    name: "报名/问卷速填信息",
    category: "校园活动",
    body: `姓名：{{STUDENT_NAME}}
学号：{{STUDENT_ID}}
专业：{{MAJOR}}
校园邮箱：{{EMAIL}}
宿舍：{{DORM}}
联系电话：{{PHONE}}`,
  },
];
