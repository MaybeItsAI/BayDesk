import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeNotice,
  analyzeFile,
  type ProviderConfig,
  type NoticeExtractionResult,
  type FileArchiveResult,
  type EngineOutput,
} from "./engine.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));

interface TestCase {
  id: string;
  kind: "notice" | "file";
  label: string;
  input?: string;
  filename?: string;
  snippet?: string;
  expect: {
    blocked_by_privacy?: boolean;
    intent?: string;
    course_contains?: string;
    due_date_prefix?: string | null;
    course?: string | null;
    file_type?: string;
    needs_review?: boolean;
  };
}

interface CaseFile {
  referenceDate: string;
  courses: string[];
  cases: TestCase[];
}

interface CaseRunRecord {
  id: string;
  label: string;
  pass: boolean;
  reasons: string[];
  latencyMs: number;
  jsonValid: boolean;
  summary: string;
}

function gradeNotice(tc: TestCase, out: EngineOutput<NoticeExtractionResult>): { pass: boolean; reasons: string[]; summary: string } {
  const reasons: string[] = [];
  if (tc.expect.blocked_by_privacy) {
    if (!out.blocked_by_privacy) reasons.push("期望触发隐私拦截，但未拦截");
    return {
      pass: reasons.length === 0,
      reasons,
      summary: out.blocked_by_privacy ? `🛡️ 拦截 (${out.privacy_reason})` : "未拦截",
    };
  }
  if (out.error || !out.parsed) {
    return { pass: false, reasons: [`调用或 JSON 解析失败: ${out.error}`], summary: `❌ ${out.error}` };
  }
  const p = out.parsed;
  if (tc.expect.intent && p.intent !== tc.expect.intent) {
    reasons.push(`intent=${p.intent} (期望 ${tc.expect.intent})`);
  }
  if (tc.expect.course_contains && !(p.course_or_org ?? "").includes(tc.expect.course_contains)) {
    reasons.push(`course=${p.course_or_org} (期望包含 ${tc.expect.course_contains})`);
  }
  if (tc.expect.due_date_prefix !== undefined) {
    if (tc.expect.due_date_prefix === null) {
      if (p.due_datetime !== null) reasons.push(`due=${p.due_datetime} (期望 null)`);
    } else if (!(p.due_datetime ?? "").startsWith(tc.expect.due_date_prefix)) {
      reasons.push(`due=${p.due_datetime} (期望 ${tc.expect.due_date_prefix})`);
    }
  }
  if (tc.expect.needs_review !== undefined && p.needs_review !== tc.expect.needs_review) {
    reasons.push(`needs_review=${p.needs_review} (期望 ${tc.expect.needs_review})`);
  }
  const summary = `[${p.intent}] ${p.title} | 时间:${p.due_datetime ?? "无"} | 复核:${p.needs_review ? "是" : "否"}`;
  return { pass: reasons.length === 0, reasons, summary };
}

function gradeFile(tc: TestCase, out: EngineOutput<FileArchiveResult>): { pass: boolean; reasons: string[]; summary: string } {
  const reasons: string[] = [];
  if (out.error || !out.parsed) {
    return { pass: false, reasons: [`调用或 JSON 解析失败: ${out.error}`], summary: `❌ ${out.error}` };
  }
  const p = out.parsed;
  if (tc.expect.course !== undefined && p.course !== tc.expect.course) {
    reasons.push(`course=${p.course} (期望 ${tc.expect.course})`);
  }
  if (tc.expect.file_type && p.file_type !== tc.expect.file_type) {
    reasons.push(`type=${p.file_type} (期望 ${tc.expect.file_type})`);
  }
  if (tc.expect.needs_review !== undefined && p.needs_review !== tc.expect.needs_review) {
    reasons.push(`needs_review=${p.needs_review} (期望 ${tc.expect.needs_review})`);
  }
  const summary = `[${p.course ?? "未知"}/${p.file_type}] ${p.suggested_filename} | 复核:${p.needs_review ? "是" : "否"}`;
  return { pass: reasons.length === 0, reasons, summary };
}

function buildProvider(target: string): ProviderConfig {
  const ollamaUrl = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
  const ollamaModel = process.env.OLLAMA_MODEL || "qwen3:4b";

  switch (target) {
    case "ollama-gpu":
      return {
        name: `Local Ollama GPU (${ollamaModel})`,
        kind: "ollama",
        baseUrl: ollamaUrl,
        model: ollamaModel,
        disableThinking: true,
      };
    case "ollama-cpu":
      return {
        name: `Local Ollama CPU-only (${ollamaModel})`,
        kind: "ollama",
        baseUrl: ollamaUrl,
        model: ollamaModel,
        disableThinking: true,
        ollamaNumGpu: 0,
      };
    case "deepseek": {
      const apiKey = process.env.DEEPSEEK_API_KEY;
      if (!apiKey) {
        throw new Error("缺少环境变量 DEEPSEEK_API_KEY，例如: DEEPSEEK_API_KEY=sk-xxx node benchmark/run.ts deepseek");
      }
      return {
        name: `DeepSeek API (${process.env.DEEPSEEK_MODEL || "deepseek-chat"})`,
        kind: "openai-compatible",
        baseUrl: process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com/v1",
        model: process.env.DEEPSEEK_MODEL || "deepseek-chat",
        apiKey,
      };
    }
    default:
      throw new Error(`未知目标 "${target}"。可选目标: ollama-gpu, ollama-cpu, deepseek`);
  }
}

async function runTarget(provider: ProviderConfig, data: CaseFile) {
  console.log(`\n============================================================`);
  console.log(`▶ 测试模型: ${provider.name}`);
  console.log(`============================================================`);

  // Warmup for local Ollama so model load time doesn't skew A1 latency
  if (provider.kind === "ollama") {
    const warmStart = performance.now();
    await analyzeNotice(provider, "预热测试：今天天气不错", data.referenceDate, data.courses);
    console.log(`(模型冷启动加载耗时: ${Math.round(performance.now() - warmStart)} ms — 不计入单条推理均值)\n`);
  }

  const records: CaseRunRecord[] = [];
  for (const tc of data.cases) {
    let graded: { pass: boolean; reasons: string[]; summary: string };
    let latencyMs = 0;
    let jsonValid = false;

    if (tc.kind === "notice") {
      const out = await analyzeNotice(provider, tc.input!, data.referenceDate, data.courses);
      latencyMs = out.latency_ms;
      jsonValid = out.json_valid;
      graded = gradeNotice(tc, out);
    } else {
      const out = await analyzeFile(provider, tc.filename!, tc.snippet!, data.courses);
      latencyMs = out.latency_ms;
      jsonValid = out.json_valid;
      graded = gradeFile(tc, out);
    }

    records.push({
      id: tc.id,
      label: tc.label,
      pass: graded.pass,
      reasons: graded.reasons,
      latencyMs,
      jsonValid,
      summary: graded.summary,
    });

    const icon = graded.pass ? "✅" : "❌";
    console.log(`${icon} [${tc.id}] (${latencyMs}ms) ${tc.label}`);
    console.log(`   输出: ${graded.summary}`);
    if (!graded.pass) {
      console.log(`   差异: ${graded.reasons.join("; ")}`);
    }
  }

  const passed = records.filter((r) => r.pass).length;
  const modelLatencies = records.filter((r) => r.latencyMs > 0).map((r) => r.latencyMs);
  const avgLatency = modelLatencies.length
    ? Math.round(modelLatencies.reduce((a, b) => a + b, 0) / modelLatencies.length)
    : 0;
  const maxLatency = modelLatencies.length ? Math.max(...modelLatencies) : 0;

  console.log(`\n📊 汇总 [${provider.name}]: 通过 ${passed}/${records.length} (${Math.round((passed / records.length) * 100)}%) | 模型平均耗时 ${avgLatency}ms | 最慢 ${maxLatency}ms`);

  return { provider: provider.name, passed, total: records.length, avgLatency, maxLatency, records };
}

async function main() {
  const targets = process.argv.slice(2);
  if (targets.length === 0) {
    console.log("用法: node benchmark/run.ts <target1> [target2 ...]");
    console.log("可选 target: ollama-gpu | ollama-cpu | deepseek");
    console.log("示例:");
    console.log("  node benchmark/run.ts ollama-gpu ollama-cpu");
    console.log("  DEEPSEEK_API_KEY=sk-xxx node benchmark/run.ts ollama-gpu deepseek");
    process.exit(0);
  }

  const data = JSON.parse(readFileSync(resolve(__dirname, "cases.json"), "utf-8")) as CaseFile;
  const summaries = [];

  for (const t of targets) {
    const provider = buildProvider(t);
    summaries.push(await runTarget(provider, data));
  }

  // Save markdown report
  const outDir = resolve(__dirname, "results");
  mkdirSync(outDir, { recursive: true });
  const mdLines = [
    `# BayDesk 模型对比评测报告`,
    ``,
    `- 测试基准日期：\`${data.referenceDate}\``,
    `- 生成时间：${new Date().toLocaleString("zh-CN")}`,
    ``,
    `## 总体对比`,
    ``,
    `| 模型 | 通过率 | 模型调用平均耗时 | 最慢单次耗时 |`,
    `|---|---:|---:|---:|`,
    ...summaries.map(
      (s) =>
        `| ${s.provider} | ${s.passed}/${s.total} (${Math.round((s.passed / s.total) * 100)}%) | ${s.avgLatency} ms | ${s.maxLatency} ms |`
    ),
    ``,
    `## 逐题明细`,
    ``,
  ];

  for (const s of summaries) {
    mdLines.push(`### ${s.provider}`, ``, `| ID | 场景 | 结果 | 耗时 | 输出摘要 |`, `|---|---|---|---:|---|`);
    for (const r of s.records) {
      mdLines.push(
        `| ${r.id} | ${r.label} | ${r.pass ? "✅ PASS" : `❌ FAIL (${r.reasons.join("; ")})`} | ${r.latencyMs} ms | ${r.summary.replace(/\|/g, "\\|")} |`
      );
    }
    mdLines.push(``);
  }

  const reportPath = resolve(outDir, "latest_report.md");
  writeFileSync(reportPath, mdLines.join("\n"), "utf-8");
  console.log(`\n📝 报告已写入: ${reportPath}`);
}

main().catch((err) => {
  console.error("运行失败:", err);
  process.exit(1);
});
