import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// 文件作用：
// LLM 调用适配与失败回退（含代理 / curl 方案）。
// 仅生成“编排文案计划”，不直接产出可执行组件树，最终 patch 由后端代码安全拼装。

const PROVIDER = (process.env.A2UI_LLM_PROVIDER ?? "openai").toLowerCase();
const BASE_URL = (process.env.A2UI_LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
const API_KEY = process.env.A2UI_LLM_API_KEY ?? "";
const MODEL = process.env.A2UI_LLM_MODEL ?? "gpt-4.1-mini";
const TIMEOUT_MS = Number(process.env.A2UI_LLM_TIMEOUT_MS ?? 12000);
const PROXY_URL =
  process.env.A2UI_LLM_PROXY_URL ??
  process.env.HTTPS_PROXY ??
  process.env.HTTP_PROXY ??
  "";
const USE_CURL_PROXY = String(process.env.A2UI_LLM_USE_CURL_PROXY ?? "true").toLowerCase() === "true";
const CURL_PATH = process.env.A2UI_LLM_CURL_PATH ?? "curl";
const PROXY_INSECURE = String(process.env.A2UI_LLM_PROXY_INSECURE ?? "false").toLowerCase() === "true";

// 函数作用：判断当前是否可用真实 LLM。
export function getLlmRuntimeConfig() {
  return {
    provider: PROVIDER,
    baseUrl: BASE_URL,
    model: MODEL,
    enabled: PROVIDER === "openai" && Boolean(API_KEY),
    timeoutMs: TIMEOUT_MS,
    proxyConfigured: Boolean(PROXY_URL),
    proxyMode: PROXY_URL && USE_CURL_PROXY ? "curl" : "direct",
  };
}

function extractTextFromResponsesApi(payload) {
  if (!payload || typeof payload !== "object") return "";

  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const output = Array.isArray(payload.output) ? payload.output : [];
  const parts = [];
  for (const item of output) {
    const content = Array.isArray(item?.content) ? item.content : [];
    for (const block of content) {
      if (typeof block?.text === "string") parts.push(block.text);
      if (typeof block?.output_text === "string") parts.push(block.output_text);
    }
  }
  return parts.join("\n").trim();
}

function tryParseJson(text) {
  if (!text) return null;

  const cleaned = text
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function toSafePlan(raw) {
  const plan = raw && typeof raw === "object" ? raw : {};
  return {
    initLog: String(plan.initLog ?? "开始检索食堂库存与排队信息。"),
    firstPatchMessage: String(plan.firstPatchMessage ?? "已加载首批菜品"),
    finalPatchMessage: String(plan.finalPatchMessage ?? "完整推荐已就绪"),
    searchPatchMessage: String(plan.searchPatchMessage ?? "推荐排序已更新"),
    reserveLockMessage: String(plan.reserveLockMessage ?? "已锁定首选菜品，正在生成取餐码。"),
    reserveSuccessMessage: String(plan.reserveSuccessMessage ?? "预定成功，请在取餐时段内凭取餐码到窗口领取。"),
    doneDetail: String(plan.doneDetail ?? "后端编排流程完成。"),
    firstBatchSize: Math.min(4, Math.max(1, Number(plan.firstBatchSize ?? 2) || 2)),
  };
}

function buildResponsesRequestBody(system, user) {
  return {
    model: MODEL,
    temperature: 0.2,
    max_output_tokens: 800,
    input: [
      { role: "system", content: [{ type: "input_text", text: system }] },
      { role: "user", content: [{ type: "input_text", text: user }] },
    ],
  };
}

function sanitizeSecret(text) {
  if (!text) return "";
  return String(text)
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/g, "Bearer ***")
    .replace(/sk-[A-Za-z0-9._\-]+/g, "sk-***");
}

function formatLlmError(error) {
  if (!error) return "unknown error";
  // execFile 失败时通常包含 stderr，优先返回 stderr，避免 message 里拼接了完整命令行。
  const stderr = typeof error.stderr === "string" ? error.stderr.trim() : "";
  const message = error instanceof Error ? error.message : String(error);
  const raw = stderr || message;
  return sanitizeSecret(raw).slice(0, 500);
}

async function callResponsesByCurl({ system, user, timeoutMs }) {
  const body = JSON.stringify(buildResponsesRequestBody(system, user));
  const args = [
    "-sS",
    "--connect-timeout",
    String(Math.max(3, Math.floor(timeoutMs / 1000))),
    "--max-time",
    String(Math.max(8, Math.ceil(timeoutMs / 1000) + 8)),
    "-X",
    "POST",
    `${BASE_URL}/responses`,
    "-H",
    "Content-Type: application/json",
    "-H",
    `Authorization: Bearer ${API_KEY}`,
    "-d",
    body,
  ];

  if (PROXY_URL) {
    args.unshift(PROXY_URL);
    args.unshift("--proxy");
  }
  if (PROXY_INSECURE) {
    args.unshift("--proxy-insecure");
  }

  const { stdout } = await execFileAsync(CURL_PATH, args, {
    maxBuffer: 4 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

// 函数作用：向 LLM 询问“编排文案计划”，用于增强日志与补丁文案的真实感。
export async function generateCanteenNarrativePlan({ request, mode, finalData }) {
  const config = getLlmRuntimeConfig();
  if (!config.enabled) {
    return {
      source: "rule",
      plan: toSafePlan(null),
      reason: "未配置 A2UI_LLM_API_KEY，使用规则编排。",
    };
  }

  try {
    const topNames = (finalData?.menu ?? []).map((item) => item.name).join("、") || "暂无";

    const system = [
      "你是企业食堂订餐智能体的后端编排助手。",
      "请只输出 JSON，不要输出 markdown。",
      "你只负责给出文案计划，不要输出组件树，也不要输出可执行代码。",
    ].join("\n");

    const user = JSON.stringify(
      {
        task: "根据请求返回编排文案计划",
        scenario: "enterprise-canteen-order",
        mode,
        request,
        topCandidates: topNames,
        outputSchema: {
          initLog: "string",
          firstPatchMessage: "string",
          finalPatchMessage: "string",
          searchPatchMessage: "string",
          reserveLockMessage: "string",
          reserveSuccessMessage: "string",
          doneDetail: "string",
          firstBatchSize: "number(1-4)",
        },
      },
      null,
      2,
    );

    let payload = null;
    if (PROXY_URL && USE_CURL_PROXY) {
      payload = await callResponsesByCurl({ system, user, timeoutMs: config.timeoutMs });
    } else {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      try {
        const response = await fetch(`${config.baseUrl}/responses`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${API_KEY}`,
          },
          body: JSON.stringify(buildResponsesRequestBody(system, user)),
          signal: controller.signal,
        });

        if (!response.ok) {
          const detail = await response.text().catch(() => "");
          return {
            source: "rule",
            plan: toSafePlan(null),
            reason: `LLM 请求失败 (${response.status}) ${detail.slice(0, 200)}`,
          };
        }
        payload = await response.json();
      } finally {
        clearTimeout(timeout);
      }
    }

    const text = extractTextFromResponsesApi(payload);
    const parsed = tryParseJson(text);

    return {
      source: "llm",
      plan: toSafePlan(parsed),
      reason: "LLM 编排成功。",
    };
  } catch (error) {
    const msg = formatLlmError(error);
    return {
      source: "rule",
      plan: toSafePlan(null),
      reason: `LLM 异常：${msg}`,
    };
  }
}
