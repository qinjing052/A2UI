import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { demoCatalog, mergePayload, normalizePayload } from "../src/a2ui.js";
import { createCanteenPayload, normalizeDiningRequest } from "./canteenFlow.mjs";
import { buildAgentRun } from "./agentOrchestrator.mjs";
import { getLlmRuntimeConfig } from "./llmAdapter.mjs";

// 文件作用：
// HTTP/SSE 服务入口，路由分发与事件推流。
// 负责对外提供 API、建立流式连接并按步骤发送 snapshot/patch/log/done。

const HOST = process.env.A2UI_HOST ?? "0.0.0.0";
const PORT = Number(process.env.A2UI_PORT ?? 3000);

// 函数作用：统一写入 CORS 头，便于本地前后端分端口联调。
function writeCors(req, res) {
  const origin = req.headers.origin;
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Origin", origin ?? "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept");
  res.setHeader("Access-Control-Expose-Headers", "X-Run-Id");
  if (origin) {
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }
}

function sendJson(req, res, statusCode, body) {
  writeCors(req, res);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function sendText(req, res, statusCode, body) {
  writeCors(req, res);
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.end(body);
}

// 函数作用：输出 SSE 事件。
function sendEvent(res, event, data) {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function buildScenarioMeta() {
  return [
    {
      id: "canteen",
      title: "企业食堂订餐",
      description: "输入口味和就餐时间后，后端流式返回推荐与预定状态。",
    },
  ];
}

// 函数作用：从 URL query 解析并标准化用户输入。
function parseRequestFromQuery(url) {
  return normalizeDiningRequest({
    taste: url.searchParams.get("taste") ?? undefined,
    mealTime: url.searchParams.get("mealTime") ?? undefined,
    people: url.searchParams.get("people") ?? undefined,
    budget: url.searchParams.get("budget") ?? undefined,
    intent: url.searchParams.get("intent") ?? undefined,
  });
}

// 函数作用：创建一次“运行元信息”（不阻塞）。
function createRunMeta(url, requestedRunId) {
  const request = parseRequestFromQuery(url);
  const mode = url.searchParams.get("mode") === "patch" ? "patch" : "init";

  return {
    runId: requestedRunId || randomUUID(),
    scenarioId: "canteen",
    request,
    mode,
  };
}

// 函数作用：按步骤推送 status/snapshot/patch/log/done 事件，实现流式输出。
async function streamRun(req, res, url) {
  const runMeta = createRunMeta(url, url.searchParams.get("runId"));

  writeCors(req, res);
  res.setHeader("X-Run-Id", runMeta.runId);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  res.write(`retry: 1000\n\n`);

  sendEvent(res, "status", {
    state: "connected",
    scenarioId: runMeta.scenarioId,
    runId: runMeta.runId,
    detail: runMeta.mode === "patch" ? "连接成功，准备生成增量补丁。" : "连接成功，先返回首屏骨架。",
  });
  sendEvent(res, "log", {
    scenarioId: runMeta.scenarioId,
    runId: runMeta.runId,
    title: "编排器",
    detail: "正在调用智能体与业务工具，请稍候。",
  });

  // 首次 init：优先下发骨架 snapshot，避免前端长时间空白。
  const initialPayload = normalizePayload(createCanteenPayload(runMeta.request));
  if (runMeta.mode !== "patch") {
    sendEvent(res, "snapshot", {
      scenarioId: runMeta.scenarioId,
      runId: runMeta.runId,
      payload: initialPayload,
    });
  }

  let run = null;
  try {
    const agentRun = await buildAgentRun({ request: runMeta.request, mode: runMeta.mode });
    run = {
      ...runMeta,
      request: agentRun.request,
      payload: runMeta.mode !== "patch" ? initialPayload : agentRun.payload,
      steps: agentRun.steps,
      agentSource: agentRun.agentSource,
      agentReason: agentRun.reason,
    };
  } catch (error) {
    sendEvent(res, "log", {
      scenarioId: runMeta.scenarioId,
      runId: runMeta.runId,
      title: "编排异常",
      detail: error instanceof Error ? error.message : "编排失败",
    });
    sendEvent(res, "done", {
      scenarioId: runMeta.scenarioId,
      runId: runMeta.runId,
      title: "流已结束",
      detail: "编排失败，请稍后重试。",
      payload: initialPayload,
    });
    res.end();
    return;
  }

  sendEvent(res, "status", {
    state: "planning",
    scenarioId: run.scenarioId,
    runId: run.runId,
    detail:
      (run.mode === "patch" ? "后端正在生成增量补丁。" : "后端正在生成初始结果。") +
      ` 编排源=${run.agentSource}。`,
  });
  sendEvent(res, "log", {
    scenarioId: run.scenarioId,
    runId: run.runId,
    title: "编排源",
    detail: run.agentReason,
  });

  let index = 0;
  let current = run.payload;
  let timer = null;
  let closed = false;

  const pump = () => {
    if (index >= run.steps.length) {
      sendEvent(res, "done", {
        scenarioId: run.scenarioId,
        runId: run.runId,
        title: "流已结束",
        detail: `后端编排流程完成（${run.agentSource}）。`,
        payload: current,
      });
      res.end();
      return;
    }

    const step = run.steps[index];
    timer = setTimeout(() => {
      if (closed) return;

      if (step.type === "patch") {
        current = step.data.patch ? mergePayload(current, step.data.patch) : current;
        sendEvent(res, "log", {
          scenarioId: run.scenarioId,
          runId: run.runId,
          title: step.data.message ?? "补丁已应用",
          detail: "后端已推送增量更新。",
        });
        sendEvent(res, "patch", {
          ...step.data,
          scenarioId: run.scenarioId,
          runId: run.runId,
        });
      } else {
        sendEvent(res, step.type, {
          scenarioId: run.scenarioId,
          runId: run.runId,
          ...step.data,
          payload: current,
        });
      }

      index += 1;
      pump();
    }, step.delay);
  };

  req.on("close", () => {
    closed = true;
    if (timer) clearTimeout(timer);
  });

  pump();
}

const server = createServer((req, res) => {
  if (!req.url) {
    sendText(req, res, 400, "Missing URL");
    return;
  }

  writeCors(req, res);
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url, "http://localhost");

  if (req.method === "GET" && url.pathname === "/healthz") {
    sendText(req, res, 200, "ok");
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/catalog") {
    sendJson(req, res, 200, { catalogId: "a2ui-react-demo", components: demoCatalog });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/scenarios") {
    sendJson(req, res, 200, { scenarios: buildScenarioMeta() });
    return;
  }

  const scenarioMatch = url.pathname.match(/^\/api\/scenarios\/([^/]+)$/);
  if (req.method === "GET" && scenarioMatch) {
    const scenarioId = scenarioMatch[1];
    if (scenarioId !== "canteen") {
      sendJson(req, res, 404, { error: "Scenario not found" });
      return;
    }

    const request = parseRequestFromQuery(url);
    sendJson(req, res, 200, {
      scenarioId,
      scenario: buildScenarioMeta()[0],
      payload: normalizePayload(createCanteenPayload(request)),
    });
    return;
  }

  const streamMatch = url.pathname.match(/^\/api\/stream\/([^/]+)$/);
  if (req.method === "GET" && streamMatch) {
    const scenarioId = streamMatch[1];
    if (scenarioId !== "canteen") {
      sendText(req, res, 404, "Scenario not found");
      return;
    }

    streamRun(req, res, url).catch((error) => {
      sendText(req, res, 500, error instanceof Error ? error.message : "stream failed");
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/runtime") {
    sendJson(req, res, 200, {
      llm: getLlmRuntimeConfig(),
      orchestrator: {
        agent: "server/agentOrchestrator.mjs",
        tools: "server/businessTools.mjs",
        protocol: "server/canteenFlow.mjs",
      },
    });
    return;
  }

  sendText(req, res, 404, "Not found");
});

server.listen(PORT, HOST, () => {
  const llm = getLlmRuntimeConfig();
  console.log(`A2UI orchestrator listening on http://${HOST}:${PORT}`);
  console.log(
    `LLM runtime: enabled=${llm.enabled}, provider=${llm.provider}, model=${llm.model}, proxyMode=${llm.proxyMode}, proxyConfigured=${llm.proxyConfigured}`,
  );
});
