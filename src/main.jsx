import React, { useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { mergePayload, normalizePayload, resolveBindings, updatePayloadField } from "./a2ui";
import { getTransportConfig, openScenarioStream } from "./transport";
import { defaultScenarioId, getPathByScenarioId, getRouteByScenarioId, getScenarioIdByPath } from "./routes";
import { createId } from "./id";
import "./styles.css";

// 文件作用：
// 自定义渲染版入口（手写组件映射）。
// 负责输入采集、JSON 展示、SSE 事件接收与自定义 A2UI 组件渲染。

const transportLabels = {
  idle: "空闲",
  streaming: "流式中",
  offline: "离线",
};

// 函数作用：前端输入清洗（仅做字段兜底），不包含业务编排逻辑。
function normalizeRequestInput(input = {}) {
  return {
    taste: (input.taste ?? "辣").trim() || "辣",
    mealTime: (input.mealTime ?? "12:10").trim() || "12:10",
    people: Number(input.people ?? 2) > 0 ? String(input.people) : "2",
    budget: Number(input.budget ?? 30) > 0 ? String(input.budget) : "30",
    intent: input.intent === "reserve" ? "reserve" : "search",
  };
}

const EMPTY_PAYLOAD = normalizePayload({
  version: "0.8-demo",
  catalogId: "a2ui-react-demo",
  rootId: "empty-root",
  data: {},
  nodes: [],
});

function App() {
  const initialScenarioId = getScenarioIdByPath(window.location.pathname) ?? defaultScenarioId;
  const [scenarioId, setScenarioId] = useState(initialScenarioId);
  const [payload, setPayload] = useState(EMPTY_PAYLOAD);
  const [transportState, setTransportState] = useState("idle");
  const [transportError, setTransportError] = useState("");
  const [hasHydrated, setHasHydrated] = useState(false);
  const [eventLog, setEventLog] = useState([
    {
      id: createId(),
      title: "初始化",
      detail: "输出区当前为空，请先输入条件并点击“应用并查询”。",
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

  const streamRef = useRef(null);
  const transportConfig = getTransportConfig();
  const activeRoute = getRouteByScenarioId(scenarioId) ?? getRouteByScenarioId(defaultScenarioId);
  const transportText = transportLabels[transportState] ?? transportState;

  const payloadWithPreview = useMemo(() => {
    const snapshot = JSON.stringify(payload, null, 2);
    return {
      ...payload,
      data: {
        ...payload.data,
        preview: snapshot,
      },
    };
  }, [payload]);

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
    const nextPath = getPathByScenarioId("canteen");
    window.history.replaceState({ scenarioId: "canteen" }, "", nextPath);
    setScenarioId("canteen");
  };

  const runFlow = (nextRequest, intent = "search") => {
    stopStream();
    setTransportState("streaming");
    setTransportError("");
    setEditorError("");
    pushRoute();

    const requestWithIntent = normalizeRequestInput({ ...nextRequest, intent });
    const streamMode = hasHydrated ? "patch" : "init";

    logEvent("请求发送", `mode=${streamMode}，口味=${requestWithIntent.taste}，时间=${requestWithIntent.mealTime}。`);

    streamRef.current = openScenarioStream("canteen", requestWithIntent, { mode: streamMode }, {
      onStatus: (status) => {
        setTransportState(status.state ?? "streaming");
        logEvent("传输状态", status.detail ?? status.state ?? "已连接");
      },
      onSnapshot: (snapshot) => {
        setPayload(normalizePayload(snapshot.payload));
        setHasHydrated(true);
        setRequest((current) => normalizeRequestInput({ ...current, ...snapshot.payload?.data?.request }));
        setEditorValue(JSON.stringify(snapshot.payload, null, 2));
        logEvent("收到快照", "首次渲染已建立，后续将走增量 patch。",
        );
      },
      onPatch: (message) => {
        if (message.patch) {
          setPayload((current) => mergePayload(current, message.patch));
          setEditorValue((current) => {
            try {
              const parsed = JSON.parse(current);
              const next = mergePayload(normalizePayload(parsed), message.patch);
              return JSON.stringify(next, null, 2);
            } catch {
              return current;
            }
          });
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

  const updateField = (path, value) => {
    setPayload((current) => updatePayloadField(current, path, value));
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

  const renderNode = (node, nodesById, trail = new Set()) => {
    if (!node) return null;
    if (trail.has(node.id)) {
      return <div className="a2ui-warning">检测到循环引用：{node.id}</div>;
    }

    const nextTrail = new Set(trail);
    nextTrail.add(node.id);
    const resolvedProps = resolveBindings(node.props ?? {}, payloadWithPreview.data, { payload: payloadWithPreview });
    const props = { ...node.props, ...resolvedProps };
    const renderChild = (childId) => renderNode(nodesById.get(childId), nodesById, nextTrail);
    const renderChildren = () => (node.children ?? []).map((childId) => renderChild(childId));
    const common = {
      node,
      props,
      payload: payloadWithPreview,
      renderChild,
      renderChildren,
      onFieldChange: updateField,
    };

    const renderer = renderers[node.type] ?? renderers.Unknown;
    return renderer(common);
  };

  const nodesById = useMemo(() => new Map(payloadWithPreview.nodes.map((node) => [node.id, node])), [payloadWithPreview]);
  const surface = hasHydrated ? renderNode(nodesById.get(payloadWithPreview.rootId), nodesById) : null;
  const isStreaming = transportState === "streaming";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">A2UI + Canteen</p>
          <h1>企业食堂订餐系统</h1>
          <p className="topbar-subtitle">首次应用后建立流式界面，后续查询和预定只走 patch 增量更新。</p>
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
            {editorError ? <p className="error-text">{editorError}</p> : <p className="hint-text">第一次点击“应用并查询”后，右侧开始流式渲染。</p>}
          </section>
        </aside>

        <section className="surface-panel">
          <div className="surface-header">
            <div>
              <p className="section-label">前端流式渲染模块</p>
              <h2>订餐结果输出</h2>
            </div>
            <p className="surface-description">后端通过 SSE 推送 snapshot / patch，前端按协议渲染可信组件。</p>
          </div>

          <div className="surface-frame">
            {surface ? surface : (
              <div className="a2ui-warning">
                {isStreaming ? "后端连接中，正在返回首屏骨架与推荐结果..." : "输出区为空，等待首次“应用并查询”。"}
              </div>
            )}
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

const renderers = {
  Page: ({ props, renderChildren }) => (
    <div className="a2ui-page">
      <div className="a2ui-page__header">
        <div>
          <p className="a2ui-eyebrow">{props.title}</p>
          <p className="a2ui-subtitle">{props.subtitle}</p>
        </div>
        <div className="a2ui-page__mark">A2UI</div>
      </div>
      <div className="a2ui-flow">{renderChildren()}</div>
    </div>
  ),
  Hero: ({ props }) => (
    <section className="a2ui-hero">
      <p className="a2ui-hero__eyebrow">{props.eyebrow}</p>
      <h3>{props.title}</h3>
      <p>{props.body}</p>
    </section>
  ),
  Card: ({ props, renderChildren }) => (
    <section className="a2ui-card">
      <div className="a2ui-card__header">
        <div>
          <h4>{props.title}</h4>
        </div>
        {props.badge ? <span className="pill">{props.badge}</span> : null}
      </div>
      <div className="a2ui-card__body">{renderChildren()}</div>
    </section>
  ),
  Grid: ({ props, renderChildren }) => (
    <div className="a2ui-grid" style={{ gridTemplateColumns: `repeat(${props.columns ?? 2}, minmax(0, 1fr))` }}>
      {renderChildren()}
    </div>
  ),
  Text: ({ props }) => <p className="a2ui-text">{props.text}</p>,
  MetricStrip: ({ props }) => (
    <div className="metric-strip">
      {(props.items ?? []).map((item) => (
        <article key={item.label} className="metric">
          <span>{item.label}</span>
          <strong>{item.value}</strong>
        </article>
      ))}
    </div>
  ),
  ResultList: ({ props }) => (
    <div className="result-list">
      {(props.items ?? []).map((item) => (
        <article key={item.name} className="result-card">
          <div className="result-card__header">
            <div>
              <h5>{item.name}</h5>
              <p>
                {item.cuisine} · {item.district} · {item.price}
              </p>
            </div>
            <span className="score">{item.score}</span>
          </div>
          <p className="result-note">{item.note}</p>
          <div className="tag-row">
            {(item.tags ?? []).map((tag) => (
              <span key={tag} className="tag">
                {tag}
              </span>
            ))}
          </div>
        </article>
      ))}
    </div>
  ),
  Timeline: ({ props }) => (
    <div className="timeline">
      {(props.items ?? []).map((item) => (
        <article key={`${item.time}-${item.label}`} className="timeline-item">
          <span className="timeline-time">{item.time ?? ""}</span>
          <div>
            <strong>{item.label ?? item.state}</strong>
            {item.details ? <p>{item.details}</p> : null}
          </div>
        </article>
      ))}
    </div>
  ),
  Unknown: ({ node }) => <div className="a2ui-warning">不支持的组件：{node.type}</div>,
};

export function renderCustomApp() {
  createRoot(document.getElementById("root")).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
