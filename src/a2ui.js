// 文件作用：
// payload 标准化、patch 合并、绑定解析等通用协议工具。
// 该文件不渲染页面，只提供协议层数据处理能力。
const clone = globalThis.structuredClone
  ? (value) => structuredClone(value)
  : (value) => JSON.parse(JSON.stringify(value));

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const demoCatalog = [
  { type: "Page", description: "完整 A2UI 界面的页面外壳。" },
  { type: "Hero", description: "带标题、正文和操作按钮的首屏区块。" },
  { type: "Card", description: "可复用的卡片容器，支持标题和子内容。" },
  { type: "Grid", description: "用于卡片和表单的响应式网格。" },
  { type: "Stack", description: "用于嵌套内容的纵向间距容器。" },
  { type: "Heading", description: "独立标题文本。" },
  { type: "Text", description: "支持绑定数据的段落文本。" },
  { type: "Badge", description: "小型状态标签。" },
  { type: "ButtonRow", description: "会触发模拟智能体事件的一组按钮。" },
  { type: "Button", description: "单个操作按钮。" },
  { type: "Input", description: "绑定到数据路径的受控文本输入框。" },
  { type: "Select", description: "绑定到数据路径的受控下拉框。" },
  { type: "Textarea", description: "受控多行输入框。" },
  { type: "MetricStrip", description: "KPI 指标卡片组。" },
  { type: "ResultList", description: "从数组数据渲染出的结果卡片。" },
  { type: "Timeline", description: "紧凑事件时间线。" },
  { type: "CodeBlock", description: "用于展示 JSON 或载荷预览的等宽代码块。" },
  { type: "Divider", description: "水平分割线。" },
];

// 按 `a.b.c` 这种路径读取嵌套对象字段。
export function getByPath(source, path) {
  if (!path) return undefined;
  return path.split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), source);
}

// 按 `a.b.c` 这种路径写入嵌套对象字段，并返回新对象。
export function setByPath(source, path, value) {
  const target = clone(source ?? {});
  const keys = path.split(".");
  let cursor = target;

  for (let index = 0; index < keys.length - 1; index += 1) {
    const key = keys[index];
    if (!isObject(cursor[key])) {
      cursor[key] = {};
    }
    cursor = cursor[key];
  }

  cursor[keys[keys.length - 1]] = value;
  return target;
}

// 深合并补丁，保证智能体只发局部更新时，前端仍能保留其他字段。
export function deepMerge(base, patch) {
  if (Array.isArray(base) && Array.isArray(patch)) {
    return clone(patch);
  }

  if (isObject(base) && isObject(patch)) {
    const next = clone(base);
    for (const [key, value] of Object.entries(patch)) {
      if (key in next) {
        next[key] = deepMerge(next[key], value);
      } else {
        next[key] = clone(value);
      }
    }
    return next;
  }

  if (patch === undefined) return clone(base);
  return clone(patch);
}

// 把 `{{}}` 占位符解析成当前 payload 或上下文里的真实值。
export function resolveBindings(value, data, context = {}) {
  if (typeof value === "string") {
    const wholeToken = value.match(/^{{\s*([^}]+)\s*}}$/);
    if (wholeToken) {
      const resolved = resolveExpression(wholeToken[1], data, context);
      return resolved === undefined ? "" : resolved;
    }

    return value.replace(/{{\s*([^}]+)\s*}}/g, (_, expression) => {
      const resolved = resolveExpression(expression, data, context);
      if (resolved == null) return "";
      return typeof resolved === "object" ? JSON.stringify(resolved) : String(resolved);
    });
  }

  if (Array.isArray(value)) {
    return value.map((item) => resolveBindings(item, data, context));
  }

  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, resolveBindings(item, data, context)]),
    );
  }

  return value;
}

// 解析单个绑定表达式，优先读 data，再读上下文。
function resolveExpression(expression, data, context) {
  const trimmed = expression.trim();

  if (trimmed.startsWith("data.")) {
    return getByPath(data, trimmed.slice(5));
  }

  if (trimmed === "data") {
    return data;
  }

  if (trimmed in context) {
    return context[trimmed];
  }

  const fromData = getByPath(data, trimmed);
  if (fromData !== undefined) return fromData;

  return getByPath(context, trimmed);
}

// 合并 A2UI payload 的增量更新，节点和 data 都按补丁语义处理。
export function mergePayload(base, patch) {
  const next = clone(base);

  if (patch.version) next.version = patch.version;
  if (patch.catalogId) next.catalogId = patch.catalogId;
  if (patch.rootId) next.rootId = patch.rootId;
  if (patch.data) {
    next.data = deepMerge(next.data ?? {}, patch.data);
  }

  if (Array.isArray(patch.nodes)) {
    const byId = new Map((next.nodes ?? []).map((node) => [node.id, node]));
    for (const node of patch.nodes) {
      const existing = byId.get(node.id);
      byId.set(node.id, existing ? deepMerge(existing, node) : clone(node));
    }
    next.nodes = [...byId.values()];
  }

  return next;
}

export function updatePayloadField(payload, path, value) {
  return {
    ...payload,
    data: setByPath(payload.data ?? {}, path, value),
  };
}

// 把不完整 payload 补齐成可渲染的标准结构，避免 demo 因字段缺失崩掉。
export function normalizePayload(payload) {
  return {
    version: payload.version ?? "0.8-demo",
    catalogId: payload.catalogId ?? "a2ui-react-demo",
    rootId: payload.rootId ?? payload.nodes?.[0]?.id ?? "root",
    data: payload.data ?? {},
    nodes: payload.nodes ?? [],
  };
}
