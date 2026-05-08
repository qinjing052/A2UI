import { demoCatalog } from "./a2ui.js";

// 文件作用：
// 请求与 SSE 传输适配（不做业务编排）。
// 负责读取环境变量、组装 HTTP/SSE 请求并把后端事件转发给页面。

const runtimeEnv = typeof import.meta !== "undefined" && import.meta.env ? import.meta.env : {};
const transportMode = (runtimeEnv.VITE_A2UI_TRANSPORT_MODE ?? "live").toLowerCase() === "live" ? "live" : "mock";
const apiBase = (runtimeEnv.VITE_A2UI_API_BASE ?? "").replace(/\/+$/, "");
const authToken = runtimeEnv.VITE_A2UI_AUTH_TOKEN ?? "";
const authHeader = runtimeEnv.VITE_A2UI_AUTH_HEADER ?? "Authorization";
const authScheme = runtimeEnv.VITE_A2UI_AUTH_SCHEME ?? "Bearer";
const streamTokenQueryKey = runtimeEnv.VITE_A2UI_STREAM_TOKEN_QUERY_KEY ?? "";
const streamWithCredentials = String(runtimeEnv.VITE_A2UI_SSE_WITH_CREDENTIALS ?? "false").toLowerCase() === "true";
const allowLocalFallback =
  String(runtimeEnv.VITE_A2UI_LOCAL_FALLBACK ?? "false").toLowerCase() === "true";

function parseJson(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function apiUrl(path) {
  return apiBase ? `${apiBase}${path}` : path;
}

// 函数作用：标准化请求参数，确保 query 参数稳定。
function normalizeRequestInput(input = {}) {
  return {
    taste: (input.taste ?? "辣").trim() || "辣",
    mealTime: (input.mealTime ?? "12:10").trim() || "12:10",
    people: Number(input.people ?? 2) > 0 ? String(input.people) : "2",
    budget: Number(input.budget ?? 30) > 0 ? String(input.budget) : "30",
    intent: input.intent === "reserve" ? "reserve" : "search",
  };
}

function buildHeaders(extra = {}) {
  if (!authToken) return extra;
  const tokenValue = authScheme ? `${authScheme} ${authToken}` : authToken;
  return {
    ...extra,
    [authHeader]: tokenValue,
  };
}

// 函数作用：把页面输入转换为 SSE URL query。
function streamUrl(scenarioId, request, options = {}) {
  const base = apiUrl(`/api/stream/${scenarioId}`);
  const params = new URLSearchParams();

  if (authToken && streamTokenQueryKey) {
    params.set(streamTokenQueryKey, authToken);
  }

  if (request?.taste) params.set("taste", request.taste);
  if (request?.mealTime) params.set("mealTime", request.mealTime);
  if (request?.people) params.set("people", String(request.people));
  if (request?.budget) params.set("budget", String(request.budget));
  if (request?.intent) params.set("intent", request.intent);
  if (options?.mode) params.set("mode", options.mode);

  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

// 函数作用：获取组件 catalog（可选兜底）。
export async function fetchCatalog() {
  try {
    const response = await fetch(apiUrl("/api/catalog"), { headers: buildHeaders() });
    if (!response.ok) throw new Error(`目录请求失败: ${response.status}`);
    return response.json();
  } catch {
    if (!allowLocalFallback) throw new Error("目录请求失败：请检查后端地址、鉴权或 CORS 配置。");
    return { catalogId: "a2ui-react-demo", components: demoCatalog };
  }
}

// 函数作用：读取场景列表（可选兜底）。
export async function fetchScenarioIndex() {
  try {
    const response = await fetch(apiUrl("/api/scenarios"), { headers: buildHeaders() });
    if (!response.ok) throw new Error(`场景索引请求失败: ${response.status}`);
    return response.json();
  } catch {
    if (!allowLocalFallback) throw new Error("场景索引请求失败：请检查后端地址、鉴权或 CORS 配置。");
    return {
      scenarios: [
        {
          id: "canteen",
          title: "企业食堂订餐",
          description: "输入口味和就餐时间后，后端流式返回推荐与预定状态。",
        },
      ],
    };
  }
}

// 函数作用：打开 SSE 连接，把后端事件转发到页面 handlers。
export function openScenarioStream(scenarioId, request, options = {}, handlers = {}) {
  const normalizedRequest = normalizeRequestInput(request);
  const hasEventSource = typeof window !== "undefined" && typeof window.EventSource === "function";
  const url = streamUrl(scenarioId, normalizedRequest, options);

  if (!hasEventSource) {
    handlers.onError?.(new Error("当前浏览器不支持 EventSource（SSE）。"));
    return { close() {} };
  }

  const source = new EventSource(url, {
    withCredentials: streamWithCredentials,
  });
  let receivedServerEvent = false;
  let closedByClient = false;

  const read = (eventName, handler) => {
    source.addEventListener(eventName, (event) => {
      receivedServerEvent = true;
      const payload = parseJson(event.data);
      if (payload) handler(payload);
    });
  };

  read("status", (payload) => handlers.onStatus?.(payload));
  read("snapshot", (payload) => handlers.onSnapshot?.(payload));
  read("patch", (payload) => handlers.onPatch?.(payload));
  read("log", (payload) => handlers.onLog?.(payload));
  read("done", (payload) => {
    // 服务端 done 后主动关闭，避免 EventSource 自动重连导致重复刷流。
    closedByClient = true;
    source.close();
    handlers.onDone?.(payload);
  });

  source.onerror = () => {
    if (closedByClient) return;
    if (!receivedServerEvent) {
      handlers.onError?.(
        new Error(`SSE 连接失败：${url}。请先启动后端编排服务（npm run dev:orchestrator）。`),
      );
      return;
    }
    handlers.onError?.(new Error("智能体流已断开，请重试。"));
  };

  return {
    close() {
      closedByClient = true;
      source.close();
    },
  };
}

// 函数作用：暴露运行时配置，供 UI 展示当前模式。
export function getTransportConfig() {
  return {
    mode: transportMode,
    apiBase,
    hasAuthToken: Boolean(authToken),
    streamWithCredentials,
    allowLocalFallback,
  };
}
