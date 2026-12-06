import test from "node:test";
import assert from "node:assert/strict";

import {
  analyzeFileSnippet,
  detectSensitiveContent,
  postValidateNotice,
  type RawNoticeModelOutput,
} from "../src/main/aiEngine.ts";
import { DEFAULT_EVENT_TAGS } from "../src/main/defaults.ts";
import { buildCandidateDraft, parseNoticeLocally } from "../src/main/noticeProcessor.ts";
import { cleanCjkOcrSpacing } from "../src/main/ocrEngine.ts";

const TEST_COURSES = [
  "数据结构与算法",
  "计算机组成原理",
  "线性代数",
  "机器学习",
  "大学英语",
];

function parseDrafts(text: string, referenceDate: string) {
  return parseNoticeLocally(text, TEST_COURSES, DEFAULT_EVENT_TAGS, referenceDate).map((item) =>
    buildCandidateDraft(item, text, TEST_COURSES)
  );
}

test("cleanCjkOcrSpacing normalizes spaced CJK dates, full-width colons, and OCR time dashes", () => {
  assert.equal(
    cleanCjkOcrSpacing(
      "开始时间： 2026 年 12 月 05 日 17 ： 00\n结束时间： 2026 年 12 月 05 日 21 ： 30"
    ),
    "开始时间： 2026年12月05日 17:00\n结束时间： 2026年12月05日 21:30"
  );
  assert.equal(
    cleanCjkOcrSpacing("2026 ． 12 ． 06\n19 ： 00 一 21 ： 00 教学楼 Ｂ306"),
    "2026.12.06\n19:00-21:00 教学楼 B306"
  );
  assert.equal(
    cleanCjkOcrSpacing("时间： 11 月 28 日 10 ： 00 ． 12 ： 00\n9 ： 0 0 一 1 7 ： 0 0"),
    "时间： 11月28日 10:00-12:00\n9:00-17:00"
  );
});

test("postValidateNotice tolerates full-width OCR time cues, backfills due_datetime, and blocks hallucinations", () => {
  const tagNames = DEFAULT_EVENT_TAGS.map((t) => t.name);

  const ocrRaw =
    "志愿活动\n开始时间： 2026 年 12 月 05 日 17 ： 00\n结束时间： 2026 年 12 月 05 日 21 ： 30";
  const fromPoster: RawNoticeModelOutput = {
    intent: "event",
    kind: "event",
    tags: ["活动"],
    title: "校园志愿活动",
    course_or_org: null,
    time_quote: "2026年12月05日 17:00 - 21:30",
    due_datetime: null,
    start_datetime: "2026-12-05 17:00",
    end_datetime: "2026-12-05 21:30",
    location_or_link: "学生活动中心",
    confidence: 0.92,
    needs_review: false,
    missing_fields: [],
    reason: "海报识别",
  };
  const posterWarnings = postValidateNotice(fromPoster, ocrRaw, "2026-12-01", tagNames);
  assert.equal(fromPoster.due_datetime, "2026-12-05 17:00");
  assert.equal(fromPoster.start_datetime, "2026-12-05 17:00");
  assert.equal(fromPoster.end_datetime, "2026-12-05 21:30");
  assert.equal(fromPoster.needs_review, false);
  assert.equal(posterWarnings.length, 0);

  const compoundCue: RawNoticeModelOutput = {
    intent: "event",
    kind: "event",
    tags: ["讲座"],
    title: "暑期科研线上宣讲会",
    course_or_org: null,
    time_quote: "明晚 8点",
    due_datetime: "2026-12-08 20:00",
    start_datetime: "2026-12-08 20:00",
    end_datetime: null,
    location_or_link: "腾讯会议号：382-491-605",
    confidence: 0.9,
    needs_review: false,
    missing_fields: [],
    reason: "口语时间测试",
  };
  const cueWarnings = postValidateNotice(
    compoundCue,
    "各位同学，明晚8点举办暑期科研线上宣讲会。",
    "2026-12-07",
    tagNames
  );
  assert.equal(compoundCue.due_datetime, "2026-12-08 20:00");
  assert.equal(compoundCue.needs_review, false);
  assert.equal(cueWarnings.length, 0);

  const hallucinated: RawNoticeModelOutput = {
    intent: "event",
    kind: "event",
    tags: ["活动"],
    title: "心理咨询常驻服务",
    course_or_org: null,
    time_quote: null,
    due_datetime: null,
    start_datetime: "2026-12-10 14:00",
    end_datetime: "2026-12-10 15:00",
    location_or_link: "C201",
    confidence: 0.85,
    needs_review: false,
    missing_fields: [],
    reason: "无日期文本测试",
  };
  postValidateNotice(
    hallucinated,
    "心灵关怀计划 面向对象：全体学生 地点：C201 时长：50分钟/次",
    "2026-12-01",
    tagNames
  );
  assert.equal(hallucinated.due_datetime, null);
  assert.equal(hallucinated.start_datetime, null);
  assert.equal(hallucinated.end_datetime, null);
  assert.equal(hallucinated.needs_review, true);
});

test("localNoticeParser handles compound relative days, cross-year term papers, URLs, meeting IDs, and campus locations", () => {
  const paper = parseDrafts(
    "《机器学习》期末课程论文最终版请于1月5日23:59前提交至课程平台。",
    "2026-12-07"
  );
  assert.equal(paper[0].kind, "task");
  assert.equal(paper[0].intent, "ddl");
  assert.deepEqual(paper[0].tags, ["作业"]);
  assert.equal(paper[0].courseOrOrg, "机器学习");
  assert.equal(paper[0].dueDatetime, "2027-01-05 23:59");

  const onlineTalk = parseDrafts(
    "各位同学，明晚8点举办暑期科研项目线上宣讲会，腾讯会议号：382-491-605。",
    "2026-12-07"
  );
  assert.equal(onlineTalk[0].kind, "event");
  assert.deepEqual(onlineTalk[0].tags, ["讲座"]);
  assert.equal(onlineTalk[0].dueDatetime, "2026-12-08 20:00");
  assert.ok(onlineTalk[0].locationOrLink?.includes("382-491-605"));

  const homeworkLink = parseDrafts(
    "【数据结构与算法】请于12月11日23:59前将Lab 4实验报告提交至 https://bb.example.edu/cs201 。",
    "2026-12-07"
  );
  assert.equal(homeworkLink[0].courseOrOrg, "数据结构与算法");
  assert.equal(homeworkLink[0].locationOrLink, "https://bb.example.edu/cs201");

  const adminBuilding = parseDrafts(
    "【奖学金申报】请符合条件的同学于12月18日17:00前提交纸质申请表至行政楼302。",
    "2026-12-07"
  );
  assert.deepEqual(adminBuilding[0].tags, ["行政"]);
  assert.equal(adminBuilding[0].locationOrLink, "行政楼302");
});

test("localNoticeParser handles real-world poster OCR, signature dates, dot/slash dates, bracket titles, and dual splits", () => {
  const startEndPoster = parseDrafts(
    "合\n国\n乐\n《国乐剧场》志愿活动\n开始时间： 2026 年 12 月 05 日 17 ： 00\n结束时间： 2026 年 12 月 05 日 21 ： 30\n活动地点：校园学生活动中心",
    "2026-12-01"
  );
  assert.equal(startEndPoster[0].title, "《国乐剧场》志愿活动");
  assert.equal(startEndPoster[0].dueDatetime, "2026-12-05 17:00");
  assert.equal(startEndPoster[0].startDatetime, "2026-12-05 17:00");
  assert.equal(startEndPoster[0].endDatetime, "2026-12-05 21:30");
  assert.deepEqual(startEndPoster[0].tags, ["活动"]);

  const withSignatureDate = parseDrafts(
    "【启新一载，为你留一张照片】\n各位同学好：\n12月4日（本周五），学校安排拍立得团队进校驻点。\n时间地点：\n12月4日（星期五）\n9:00—13:30　体育馆门口\n14:00—17:00　教学楼中庭\n宣传部\n2026年12月1日",
    "2026-12-01"
  );
  assert.equal(withSignatureDate[0].title, "启新一载，为你留一张照片");
  assert.equal(withSignatureDate[0].dueDatetime, "2026-12-04 09:00");
  assert.equal(withSignatureDate[0].endDatetime, "2026-12-04 13:30");
  assert.equal(withSignatureDate[0].locationOrLink, "体育馆门口");
  assert.deepEqual(withSignatureDate[0].tags, ["活动"]);

  const bioLecture = parseDrafts(
    "HUMANITIES FORUM:\n技术时代的精神技艺\n主讲嘉宾 某教授\n出版专著四部，中英文论文数十篇。\n主持人：某教授\n2026 ． 12 ． 06\n19 ： 00 一 21 ： 00 教学楼 Ｂ306",
    "2026-12-01"
  );
  assert.equal(bioLecture[0].title, "技术时代的精神技艺");
  assert.equal(bioLecture[0].kind, "event");
  assert.deepEqual(bioLecture[0].tags, ["讲座"]);
  assert.equal(bioLecture[0].dueDatetime, "2026-12-06 19:00");
  assert.equal(bioLecture[0].endDatetime, "2026-12-06 21:00");
  assert.equal(bioLecture[0].locationOrLink, "教学楼 B306");

  const dotDateAndFullWidthClock = parseDrafts(
    "【招募通知】手作活动工作人员招募\n我们将于12.10周四下午17：00-18：00举办活动。",
    "2026-12-05"
  );
  assert.equal(dotDateAndFullWidthClock[0].dueDatetime, "2026-12-10 17:00");
  assert.equal(dotDateAndFullWidthClock[0].endDatetime, "2026-12-10 18:00");

  const versionNotDate = parseDrafts(
    "【本周日产业大咖活动】\n议题：反作弊对抗中的AI魅影 v1.1 议题分享。",
    "2026-11-26"
  );
  assert.equal(versionNotDate[0].title, "本周日产业大咖活动");
  assert.equal(versionNotDate[0].dueDatetime, "2026-11-29");
  assert.deepEqual(versionNotDate[0].tags, ["讲座"]);

  const dotClockRange = parseDrafts(
    "【本周产业大咖活动信息】\n11月28号（本周六）上午10点\n1.讲座10.00-11.00\n2.学员读书会分享\n11.00-12.00",
    "2026-11-26"
  );
  assert.equal(dotClockRange[0].dueDatetime, "2026-11-28 10:00");
  assert.equal(dotClockRange[0].endDatetime, "2026-11-28 11:00");
  assert.deepEqual(dotClockRange[0].tags, ["讲座"]);

  const dualRegAndEvent = parseDrafts(
    "【企业导师活动报名通知】\n请有意向参与的同学在今天下午16:00前完成报名链接填写 https://forms.example.edu/demo 。\n活动安排\n时间：11月28日（周六）上午",
    "2026-11-26"
  );
  assert.equal(dualRegAndEvent.length, 2);
  assert.equal(dualRegAndEvent[0].kind, "task");
  assert.equal(dualRegAndEvent[0].dueDatetime, "2026-11-26 16:00");
  assert.equal(dualRegAndEvent[1].kind, "event");
  assert.equal(dualRegAndEvent[1].dueDatetime, "2026-11-28");

  const volunteerNoDate = parseDrafts(
    "【招募｜寒假招生志愿者】\n返乡回高中宣讲，可认定志愿时长。报名详情留意后续通知。",
    "2026-12-01"
  );
  assert.deepEqual(volunteerNoDate[0].tags, ["活动"]);
  assert.equal(volunteerNoDate[0].dueDatetime, null);
  assert.equal(volunteerNoDate[0].status, "needs_review");
});

test("privacy guardrail blocks secrets and allows ordinary campus phone and student IDs", async () => {
  assert.equal(
    detectSensitiveContent("测试密钥 sk-testDemoKey1234567890abcdef").sensitive,
    true
  );
  assert.equal(
    detectSensitiveContent("联系人电话 13800138000，学号 2024010088，会议号 382-491-605").sensitive,
    false
  );
  const shortScan = await analyzeFileSnippet(
    { baseUrl: "", model: "", apiKey: "" },
    "scan_page1.pdf",
    "  扫描页 1  ",
    TEST_COURSES
  );
  assert.equal(shortScan.blockedByPrivacy, false);
  assert.equal(shortScan.parsed?.file_type, "Unknown");
  assert.equal(shortScan.parsed?.needs_review, true);
});
