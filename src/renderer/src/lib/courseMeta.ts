import React from "react";
import {
  Atom,
  BookOpen,
  Brain,
  Code2,
  Compass,
  Cpu,
  Database,
  Dumbbell,
  FlaskConical,
  Globe,
  GraduationCap,
  Languages,
  Microscope,
  Music,
  Palette,
  Scale,
  Sigma,
  TrendingUp,
} from "lucide-react";
import type { CourseMeta } from "../../../shared/types";

export type CourseIconKey =
  | "sigma"
  | "code"
  | "cpu"
  | "atom"
  | "flask"
  | "microscope"
  | "brain"
  | "languages"
  | "book"
  | "palette"
  | "trending"
  | "scale"
  | "globe"
  | "compass"
  | "database"
  | "music"
  | "dumbbell"
  | "graduation";

export interface CourseIconOption {
  key: CourseIconKey;
  label: string;
  Icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  keywords: readonly string[];
}

export const COURSE_ICON_OPTIONS: readonly CourseIconOption[] = [
  {
    key: "sigma",
    label: "数学",
    Icon: Sigma,
    keywords: ["数学", "线代", "线性代数", "微积分", "高数", "概率", "数理", "离散", "统计", "代数", "分析", "几何", "math", "calc", "algebra"],
  },
  {
    key: "code",
    label: "编程",
    Icon: Code2,
    keywords: ["编程", "程序", "代码", "算法", "数据结构", "软件", "编译", "前端", "后端", "python", "java", "c++", "rust", "web", "code", "cs"],
  },
  {
    key: "cpu",
    label: "系统硬件",
    Icon: Cpu,
    keywords: ["系统", "操作系统", "组成原理", "体系结构", "微机", "嵌入式", "电路", "数字逻辑", "芯片", "网络", "计算机", "os", "arch"],
  },
  {
    key: "brain",
    label: "智能心理",
    Icon: Brain,
    keywords: ["人工智能", "机器学习", "深度学习", "神经网络", "视觉", "自然语言", "心理", "认知", "ai", "ml", "nlp"],
  },
  {
    key: "database",
    label: "数据信息",
    Icon: Database,
    keywords: ["数据库", "大数据", "数据挖掘", "信息系统", "存储", "sql", "data"],
  },
  {
    key: "atom",
    label: "物理力学",
    Icon: Atom,
    keywords: ["物理", "力学", "电磁", "光学", "量子", "热学", "相对论", "天体", "physics"],
  },
  {
    key: "flask",
    label: "化学实验",
    Icon: FlaskConical,
    keywords: ["化学", "有机", "无机", "材料", "实验", "化工", "chem", "lab"],
  },
  {
    key: "microscope",
    label: "生命医学",
    Icon: Microscope,
    keywords: ["生物", "生命", "基因", "细胞", "医学", "药学", "解剖", "bio", "med"],
  },
  {
    key: "languages",
    label: "语言写作",
    Icon: Languages,
    keywords: ["英语", "外语", "日语", "法语", "德语", "翻译", "写作", "口语", "听说", "雅思", "托福", "english", "writing"],
  },
  {
    key: "book",
    label: "人文社科",
    Icon: BookOpen,
    keywords: ["历史", "文学", "哲学", "语文", "思政", "近代史", "马原", "毛概", "习概", "通识", "阅读", "history", "lit"],
  },
  {
    key: "trending",
    label: "经管金融",
    Icon: TrendingUp,
    keywords: ["经济", "金融", "会计", "财务", "管理", "市场", "营销", "宏观", "微观", "博弈", "商", "econ", "finance"],
  },
  {
    key: "palette",
    label: "设计艺术",
    Icon: Palette,
    keywords: ["设计", "艺术", "美术", "交互", "色彩", "摄影", "影视", "传媒", "建筑", "design", "art", "ui"],
  },
  {
    key: "compass",
    label: "工程制图",
    Icon: Compass,
    keywords: ["工程", "机械", "制图", "测绘", "土木", "控制", "自动化", "机器人", "信号", "eng"],
  },
  {
    key: "scale",
    label: "法学伦理",
    Icon: Scale,
    keywords: ["法", "法律", "宪", "民法", "刑法", "伦理", "政治", "政策", "law"],
  },
  {
    key: "globe",
    label: "地理国际",
    Icon: Globe,
    keywords: ["地理", "地球", "环境", "气候", "国际", "外交", "社会", "地球科学", "geo"],
  },
  {
    key: "music",
    label: "音乐声学",
    Icon: Music,
    keywords: ["音乐", "乐理", "声学", "合唱", "钢琴", "音频", "music"],
  },
  {
    key: "dumbbell",
    label: "体育健康",
    Icon: Dumbbell,
    keywords: ["体育", "体测", "篮球", "足球", "羽毛球", "游泳", "健身", "瑜伽", "网球", "sport", "pe"],
  },
  {
    key: "graduation",
    label: "综合课程",
    Icon: GraduationCap,
    keywords: [],
  },
] as const;

const ICON_MAP = new Map<CourseIconKey, CourseIconOption>(
  COURSE_ICON_OPTIONS.map((opt) => [opt.key, opt])
);

export function isValidCourseIconKey(key: string | undefined): key is CourseIconKey {
  return Boolean(key && ICON_MAP.has(key as CourseIconKey));
}

export function inferCourseIcon(courseName: string): CourseIconKey {
  const lower = courseName.trim().toLowerCase();
  if (!lower) return "graduation";
  for (const opt of COURSE_ICON_OPTIONS) {
    if (opt.keywords.some((kw) => lower.includes(kw))) {
      return opt.key;
    }
  }
  return "book";
}

export function resolveCourseIconKey(
  courseName: string,
  courseMetas?: Record<string, CourseMeta>
): CourseIconKey {
  const explicit = courseMetas?.[courseName]?.icon;
  if (isValidCourseIconKey(explicit)) return explicit;
  return inferCourseIcon(courseName);
}

export function getCourseIconOption(key: CourseIconKey): CourseIconOption {
  return ICON_MAP.get(key) ?? ICON_MAP.get("book")!;
}

export const CourseIconGlyph: React.FC<{
  iconKey: CourseIconKey;
  className?: string;
  strokeWidth?: number;
}> = ({ iconKey, className = "h-5 w-5", strokeWidth = 1.95 }) => {
  const { Icon } = getCourseIconOption(iconKey);
  return React.createElement(Icon, { className, strokeWidth });
};

export function getSemesterPresets(now = new Date()): string[] {
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (m >= 8) {
    return [`${y} 秋`, `${y + 1} 春`, `${y} 春`, `${y} 暑`];
  }
  return [`${y} 春`, `${y} 秋`, `${y} 暑`, `${y - 1} 秋`];
}
