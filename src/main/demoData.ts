import type {
  ArchiveRecord,
  LocalTemplate,
  ProfileField,
  TaskItem,
} from "../shared/types";
import { formatLocalDate } from "./aiEngine.ts";

export const DEFAULT_COURSES = [
  "计算机系统基础",
  "线性代数",
  "大学物理实验",
  "Building Agentic AI Products",
];

export const DEFAULT_PROFILE_FIELDS: ProfileField[] = [
  { id: "pf-name", key: "STUDENT_NAME", label: "姓名", value: "张同学" },
  { id: "pf-id", key: "STUDENT_ID", label: "学号", value: "202401001" },
  { id: "pf-major", key: "MAJOR", label: "专业", value: "计算机科学与技术" },
  { id: "pf-email", key: "EMAIL", label: "校园邮箱", value: "zhang@gbu.edu.cn" },
  { id: "pf-dorm", key: "DORM", label: "宿舍号", value: "松山湖校区 3栋 502" },
  { id: "pf-phone", key: "PHONE", label: "联系电话", value: "138-0000-0000", sensitive: true },
];

export const DEFAULT_TEMPLATES: LocalTemplate[] = [
  {
    id: "tpl-leave",
    name: "课程请假邮件（纯本地变量替换）",
    category: "邮件模板",
    body: `尊敬的老师：

您好！我是{{MAJOR}}专业的{{STUDENT_NAME}}（学号：{{STUDENT_ID}}）。
因个人身体原因，无法参加本周的课程，特此向您请假，后续我会及时向同学借阅笔记并按时完成本次作业。

感谢您的理解！
联系邮箱：{{EMAIL}}
联系电话：{{PHONE}}`,
  },
  {
    id: "tpl-lab-cover",
    name: "实验报告封面信息",
    category: "课业文档",
    body: `姓名：{{STUDENT_NAME}}
学号：{{STUDENT_ID}}
专业：{{MAJOR}}
邮箱：{{EMAIL}}`,
  },
  {
    id: "tpl-signup",
    name: "社团/讲座快速报名条",
    category: "表单填报",
    body: `{{STUDENT_NAME}} / {{STUDENT_ID}} / {{MAJOR}} / {{EMAIL}} / {{DORM}}`,
  },
];

function offsetDateStr(daysFromNow: number, time?: string): string {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysFromNow);
  const d = formatLocalDate(target);
  return time ? `${d} ${time}` : d;
}

export function createDemoTasks(): TaskItem[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: "demo-task-1",
      intent: "ddl",
      title: "计算机系统基础 Lab3 实验报告提交",
      courseOrOrg: "计算机系统基础",
      dueDatetime: offsetDateStr(2, "23:59"),
      locationOrLink: "课程网站（附 PDF 报告）",
      confidence: 0.96,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: "明确包含课程名、作业编号及具体截止时间",
      rawSourceText: "各位同学，计算机系统基础的 Lab3 后天晚23:59前提交到课程网站，记得附 PDF 实验报告。",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-task-2",
      intent: "event",
      title: "GBU AI Seminar: Agentic Systems in Practice",
      courseOrOrg: "人工智能学院",
      dueDatetime: offsetDateStr(4, "14:30"),
      locationOrLink: "松山湖校区 T1-202",
      confidence: 0.95,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: "识别为校内学术讲座活动，包含时间与地点",
      rawSourceText: "【GBU AI Seminar】本周下午14:30，松山湖校区T1-202，Prof. Li 主讲 Agentic Systems，无需报名。",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-task-3",
      intent: "ddl",
      title: "光电效应实验报告提交（缺少截止时间）",
      courseOrOrg: "大学物理实验",
      dueDatetime: null,
      locationOrLink: "实验楼 305 提交箱",
      confidence: 0.62,
      status: "needs_review",
      missingFields: ["due_datetime"],
      validationWarnings: ["缺少明确截止/活动时间，已转入待确认队列"],
      reason: "通知仅提示“尽快提交”，未给出明确截止日期，等待人工补全",
      rawSourceText: "提醒一下大家，大学物理实验的光电效应实验报告记得尽快交到实验楼305箱子里，这学期要求手写原始数据。",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: "demo-task-4",
      intent: "ddl",
      title: "Final Group Project Part 1 提案与 1 分钟视频",
      courseOrOrg: "Building Agentic AI Products",
      dueDatetime: offsetDateStr(7, "17:00"),
      locationOrLink: "AILab.gbu.edu.cn 作业通道",
      confidence: 0.97,
      status: "active",
      missingFields: [],
      validationWarnings: [],
      reason: "明确识别为课程小组作业及提交平台",
      rawSourceText: "Final Group Project Part 1 报告与 1 分钟视频请于下周17:00前提交至 AILab。",
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createDemoArchives(): ArchiveRecord[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: "demo-arc-1",
      originalPath: "(演示样例) ~/Downloads/123456.pdf",
      originalName: "123456.pdf",
      targetPath: null,
      suggestedName: "计算机系统基础_Slides_Pipelining.pdf",
      course: "计算机系统基础",
      fileType: "Slides",
      topicSlug: "Pipelining",
      confidence: 0.94,
      status: "needs_review",
      reason: "演示样例：可拖入任意真实本地 PDF/DOCX/PPTX/ZIP/MD 文件体验真实重命名、移动与一键撤销",
      snippetPreview: "Chapter 4: Processor Architecture - Sequential Y86-64 Implementations and Pipelining...",
      validationWarnings: ["演示占位记录（未关联真实磁盘路径），请拖入真实本地文件体验物理移动与撤销"],
      createdAt: nowIso,
    },
  ];
}
