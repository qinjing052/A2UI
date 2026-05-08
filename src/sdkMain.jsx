import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  A2UIProvider,
  A2UIRenderer,
  standardCatalog,
  useA2UIMessageHandler,
} from "@a2ui-sdk/react/0.9";
import { mergePayload, normalizePayload } from "./a2ui";
import { getTransportConfig, openScenarioStream } from "./transport";
import { defaultScenarioId, getPathByScenarioId, getRouteByScenarioId, getScenarioIdByPath } from "./routes";
import { buildSdkMessagesFromPayload } from "./a2uiSdkBridge";
import { createId } from "./id";
import "./styles.css";

// 文件作用：
// SDK 渲染版入口（@a2ui-sdk/react/0.9 + standardCatalog）。
// 负责输入采集、JSON 展示、SSE 事件接收与 SDK 标准组件渲染。

const transportLabels = {
  idle: "空闲",
  streaming: "流式中",
  offline: "离线",
};

function normalizeRequestInput(input = {}) {
  return {
    taste: (input.taste ?? "辣").trim() || "辣",
    mealTime: (input.mealTime ?? "12:10").trim() || "12:10",
    people: Number(input.people ?? 2) > 0 ? String(input.people) : "2",
    budget: Number(input.budget ?? 30) > 0 ? String(input.budget) : "30",
    intent: input.intent === "reserve" ? "reserve" : "search",
  };
}

function MessageBridge({ onReady }) {
  const { processMessage, clear } = useA2UIMessageHandler();

  useEffect(() => {
    onReady({ processMessage, clear });
  }, [onReady, processMessage, clear]);

  return null;
}

function App() {
  const initialScenarioId = getScenarioIdByPath(window.location.pathname) ?? defaultScenarioId;
  const [scenarioId, setScenarioId] = useState(initialScenarioId);
  const [transportState, setTransportState] = useState("idle");
  const [transportError, setTransportError] = useState("");
  const [hasHydrated, setHasHydrated] = useState(false);
  const [eventLog, setEventLog] = useState([
    {
      id: createId(),
      title: "初始化",
      detail: "SDK 渲染区当前为空，请先输入条件并点击“应用并查询”。",
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);

  const [request, setRequest] = useState(() =>
    normalizeRequestInput({
      taste: "辣",
      mealTime: "12:10",
      people: "2",
      budget: "30",
      intent: "search",
    }),
  );

  const [editorValue, setEditorValue] = useState(() =>
    JSON.stringify(
      {
        data: {
          request: {
            taste: "辣",
            mealTime: "12:10",
            people: "2",
            budget: "30",
            intent: "search",
          },
        },
      },
      null,
      2,
    ),
  );
  const [editorError, setEditorError] = useState("");

  const sdkBridgeRef = useRef({ processMessage: null, clear: null });
  const streamRef = useRef(null);
  const payloadRef = useRef(null);

  const transportConfig = getTransportConfig();
  const activeRoute = getRouteByScenarioId(scenarioId) ?? getRouteByScenarioId(defaultScenarioId);
  const transportText = transportLabels[transportState] ?? transportState;

  const isStreaming = transportState === "streaming";

  const stopStream = () => {
    streamRef.current?.close?.();
    streamRef.current = null;
  };

  const logEvent = (title, detail) => {
    setEventLog((current) => [
      {
        id: createId(),
        title,
        detail,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
      ...current.slice(0, 8),
    ]);
  };

  const pushRoute = () => {
    const nextPath = getPathByScenarioId("canteenSdk");
    window.history.replaceState({ scenarioId: "canteenSdk" }, "", nextPath);
    setScenarioId("canteenSdk");
  };

  const feedMessages = (messages) => {
    const bridge = sdkBridgeRef.current;
    if (!bridge.processMessage) return;
    for (const message of messages) {
      bridge.processMessage(message);
    }
  };

  const resetSdkSurface = () => {
    const bridge = sdkBridgeRef.current;
    if (bridge.clear) bridge.clear();
  };

  const runFlow = (nextRequest, intent = "search") => {
    stopStream();
    setTransportState("streaming");
    setTransportError("");
    setEditorError("");
    pushRoute();

    const requestWithIntent = normalizeRequestInput({ ...nextRequest, intent });
    const streamMode = hasHydrated ? "patch" : "init";
    if (streamMode !== "patch") {
      payloadRef.current = null;
    }

    logEvent("请求发送", `mode=${streamMode}，口味=${requestWithIntent.taste}，时间=${requestWithIntent.mealTime}。`);

    streamRef.current = openScenarioStream("canteen", requestWithIntent, { mode: streamMode }, {
      onStatus: (status) => {
        setTransportState(status.state ?? "streaming");
        logEvent("传输状态", status.detail ?? status.state ?? "已连接");
      },
      onSnapshot: (snapshot) => {
        const normalizedPayload = normalizePayload(snapshot.payload);
        payloadRef.current = normalizedPayload;

        const sdkMessages = buildSdkMessagesFromPayload(normalizedPayload, {
          resetSurface: true,
          createSurface: true,
          includeComponents: true,
        });
        resetSdkSurface();
        feedMessages(sdkMessages);

        setHasHydrated(true);
        setRequest((current) => normalizeRequestInput({ ...current, ...normalizedPayload?.data?.request }));
        setEditorValue(JSON.stringify(normalizedPayload, null, 2));
        logEvent("收到快照", "SDK 已建立首屏渲染，后续将走增量 patch。");
      },
      onPatch: (message) => {
        if (message.patch) {
          const basePayload =
            payloadRef.current ??
            normalizePayload({
              version: "0.8-demo",
              catalogId: "a2ui-react-demo",
              rootId: "empty-root",
              data: {},
              nodes: [],
            });
          const mergedPayload = mergePayload(basePayload, message.patch);
          payloadRef.current = mergedPayload;

          const sdkMessages = buildSdkMessagesFromPayload(mergedPayload, {
            createSurface: false,
            includeComponents: false,
          });
          feedMessages(sdkMessages);
          setRequest((current) => normalizeRequestInput({ ...current, ...mergedPayload?.data?.request }));

          setEditorValue(JSON.stringify(mergedPayload, null, 2));
          setHasHydrated(true);
        }
        logEvent("收到补丁", message.message ?? "已应用增量更新。");
      },
      onLog: (message) => {
        logEvent(message.title ?? "传输日志", message.detail ?? "后端输出了一条编排日志。");
      },
      onDone: (message) => {
        setTransportState("idle");
        logEvent(message.title ?? "流结束", message.detail ?? "传输结束。");
      },
      onError: (error) => {
        setTransportState("offline");
        setTransportError(error.message);
        logEvent("传输错误", error.message);
      },
    });
  };

  const applyAndSearch = () => {
    try {
      const parsed = JSON.parse(editorValue);
      const nextRequest = normalizeRequestInput(parsed?.data?.request ?? request);
      setRequest(nextRequest);
      setEditorError("");
      runFlow(nextRequest, "search");
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : "无效 JSON");
    }
  };

  const onRequestChange = (key, value) => {
    const nextRequest = normalizeRequestInput({ ...request, [key]: value });
    setRequest(nextRequest);
    setEditorValue(
      JSON.stringify(
        {
          data: {
            request: nextRequest,
          },
        },
        null,
        2,
      ),
    );
  };

  const onAction = (action) => {
    const intent = action?.name === "reserve_top" ? "reserve" : "search";
    logEvent("SDK Action", `收到组件动作：${action?.name ?? "unknown"}，将触发 ${intent}。`);
    runFlow(request, intent);
  };

  const surfaceHint = useMemo(() => {
    if (hasHydrated) return "SDK 已接管渲染，后续更新走消息增量处理。";
    if (isStreaming) return "后端连接中，正在返回首屏骨架与推荐结果...";
    return "输出区为空，等待首次“应用并查询”。";
  }, [hasHydrated, isStreaming]);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">A2UI SDK v0.9</p>
          <h1>企业食堂订餐系统（SDK 渲染对照版）</h1>
          <p className="topbar-subtitle">保留同一后端编排逻辑，前端改为 @a2ui-sdk/react 标准渲染链路。</p>
        </div>
        <div className="topbar-badges">
          <span className="pill">路由：{activeRoute?.path}</span>
          <span className="pill">模式：{transportConfig.mode}</span>
          <span className="pill pill-accent">{transportText}</span>
        </div>
      </header>
      {transportError ? <p className="error-text" style={{ margin: "8px 24px 0" }}>{transportError}</p> : null}

      <main className="workspace workspace--canteen">
        <aside className="side-panel">
          <section className="panel-card">
            <div className="panel-title-row">
              <div>
                <p className="section-label">用户输入模块</p>
                <h3>订餐条件</h3>
              </div>
            </div>
            <div className="customer-inputs">
              <label className="field">
                <span>口味偏好</span>
                <input value={request.taste} onChange={(event) => onRequestChange("taste", event.target.value)} placeholder="例如：辣" />
              </label>
              <label className="field">
                <span>就餐时间</span>
                <input value={request.mealTime} onChange={(event) => onRequestChange("mealTime", event.target.value)} placeholder="例如：12:10" />
              </label>
              <label className="field">
                <span>人数</span>
                <input value={request.people} onChange={(event) => onRequestChange("people", event.target.value)} placeholder="2" />
              </label>
              <label className="field">
                <span>预算（元）</span>
                <input value={request.budget} onChange={(event) => onRequestChange("budget", event.target.value)} placeholder="30" />
              </label>
            </div>
            <div className="a2ui-button-row" style={{ marginTop: 12 }}>
              <button className="a2ui-button tone-primary" type="button" onClick={applyAndSearch}>应用并查询</button>
              <button className="a2ui-button" type="button" onClick={() => runFlow(request, "reserve")}>预定首选（Patch）</button>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-title-row">
              <div>
                <p className="section-label">JSON 模块</p>
                <h3>A2UI 请求体</h3>
              </div>
            </div>
            <textarea className="json-editor" value={editorValue} onChange={(event) => setEditorValue(event.target.value)} spellCheck="false" />
            {editorError ? <p className="error-text">{editorError}</p> : <p className="hint-text">该版本由 @a2ui-sdk/react 负责渲染，便于与自定义渲染版做对照。</p>}
          </section>
        </aside>

        <section className="surface-panel">
          <div className="surface-header">
            <div>
              <p className="section-label">前端流式渲染模块（SDK）</p>
              <h2>订餐结果输出</h2>
            </div>
            <p className="surface-description">后端 SSE 事件会被转换为 A2UI v0.9 消息，交给 SDK 增量处理。</p>
          </div>

          <div className="surface-frame a2ui-sdk-surface">
            <A2UIProvider catalog={standardCatalog}>
              <MessageBridge
                onReady={(bridge) => {
                  sdkBridgeRef.current = bridge;
                }}
              />
              {!hasHydrated ? <div className="a2ui-warning">{surfaceHint}</div> : null}
              <A2UIRenderer onAction={onAction} />
            </A2UIProvider>
          </div>

          <section className="panel-card" style={{ marginTop: 14 }}>
            <div className="panel-title-row">
              <div>
                <p className="section-label">后端 SSE 模块</p>
                <h3>流式事件日志</h3>
              </div>
            </div>
            <div className="event-list">
              {eventLog.map((item) => (
                <article key={item.id} className="event-item">
                  <div className="event-meta">
                    <strong>{item.title}</strong>
                    <span>{item.time}</span>
                  </div>
                  <p>{item.detail}</p>
                </article>
              ))}
            </div>
          </section>
        </section>
      </main>
    </div>
  );
}

export function renderSdkApp() {
  createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
