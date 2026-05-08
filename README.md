# A2UI 企业食堂订餐 Demo（双渲染版本对照）

这个项目用于验证一条完整链路是否打通：

1. 前端采集用户输入（口味、时间、人数、预算、意图）。
2. 后端智能体编排层调用业务工具（检索、锁库存、确认预定）。
3. 后端通过 SSE 推送 `snapshot / patch / log / done`。
4. 前端流式消费事件并渲染。

项目同时保留两套前端，方便你对照：

- 自定义渲染版（手写组件映射）
- SDK 标准渲染版（`@a2ui-sdk/react` + standardCatalog）

---

## 1. 当前实现状态（准确版）

- 已实现本地“后端智能体编排层”与“业务工具层”。
- 已实现 `mode=init` 首次快照 + 后续 `mode=patch` 增量更新。
- 已实现 SSE 事件流：`status / snapshot / patch / log / done`。
- 已接入 OpenAI 作为可选 LLM 编排文案来源（失败自动回退规则编排）。
- 已保留两个前端路由用于对照。
- SDK 路由已改为 Tailwind 原生样式链路，不再依赖临时兼容 CSS。

---

## 2. 路由与访问地址

前端默认端口：`5174`  
后端编排服务默认端口：`3000`

- 自定义渲染版：`http://localhost:5174/enterprise/canteen-order`
- SDK 标准渲染版：`http://localhost:5174/enterprise/canteen-sdk`
- 根路径 `/` 当前默认进入自定义渲染版

---

## 3. 启动方式

```bash
npm install
cp .env.example .env
```

可选：如果你要启用真实 LLM，在 `.env` 填好：

```bash
A2UI_LLM_PROVIDER=openai
A2UI_LLM_API_KEY=你的key
```

分别启动：

```bash
npm run dev:orchestrator
npm run dev
```

---

## 4. 环境变量说明（已按当前代码校正）

### 前端（Vite）

- `VITE_A2UI_TRANSPORT_MODE`
  - `live` 或 `mock`
  - 当前代码默认值是 `live`
- `VITE_A2UI_API_BASE`
  - 为空时走同源 `/api`（由 Vite 代理到 `http://127.0.0.1:3000`）
- `VITE_A2UI_AUTH_HEADER` / `VITE_A2UI_AUTH_SCHEME` / `VITE_A2UI_AUTH_TOKEN`
  - 普通 fetch 请求鉴权头
- `VITE_A2UI_STREAM_TOKEN_QUERY_KEY`
  - SSE 不能带 header 时，把 token 作为 query 参数传递
- `VITE_A2UI_SSE_WITH_CREDENTIALS`
  - 是否让 SSE 带 cookie
- `VITE_A2UI_LOCAL_FALLBACK`
  - 后端不可达时是否允许前端本地兜底 catalog/scene 元信息

### 后端（Orchestrator）

- `A2UI_HOST`（默认 `0.0.0.0`）
- `A2UI_PORT`（默认 `3000`）

### LLM 适配层

- `A2UI_LLM_PROVIDER`（当前实现支持 `openai`）
- `A2UI_LLM_BASE_URL`（默认 `https://api.openai.com/v1`）
- `A2UI_LLM_MODEL`（默认 `gpt-4.1-mini`）
- `A2UI_LLM_API_KEY`
- `A2UI_LLM_TIMEOUT_MS`（默认 `12000`）
- `A2UI_LLM_PROXY_URL`
- `A2UI_LLM_USE_CURL_PROXY`（默认 `true`，有代理时优先 `curl --proxy`）
- `A2UI_LLM_PROXY_INSECURE`（自签代理证书场景兜底）

---

## 5. API 列表

- `GET /healthz`
- `GET /api/catalog`
- `GET /api/scenarios`
- `GET /api/scenarios/:id`
- `GET /api/runtime`
- `GET /api/stream/:id`
  - query:
    - `taste`
    - `mealTime`
    - `people`
    - `budget`
    - `intent=search|reserve`
    - `mode=init|patch`

---

## 6. 前后端职责边界

### 前端职责

- 输入采集
- JSON 展示
- SSE 事件接收
- A2UI 渲染（自定义版 / SDK 版）

### 后端职责

- 智能体编排（步骤、节奏、补丁内容）
- 工具调用（检索、锁库存、确认预定）
- SSE 推流

---

## 7. 文件结构与作用（你当前最关心）

### 前端 `src/`

- `bootstrap.jsx`
  - 按 URL 路径选择渲染入口（自定义版 or SDK 版）
- `main.jsx`
  - 自定义渲染版入口（手写组件映射）
- `sdkMain.jsx`
  - SDK 渲染版入口（`@a2ui-sdk/react/0.9`）
- `a2uiSdkBridge.js`
  - 把当前后端 payload 转成 SDK 可消费的 A2UI v0.9 消息（`createSurface/updateComponents/updateDataModel/deleteSurface`）
- `a2ui.js`
  - payload 标准化、patch 合并、绑定解析等通用协议工具
- `transport.js`
  - 请求与 SSE 传输适配（不做业务编排）
- `routes.js`
  - 路由元信息与路径映射
- `styles.css`
  - 全局样式 + Tailwind 指令 + SDK token 配置
- `samplePayloads.js`
  - 样例 payload

### 后端 `server/`

- `orchestrator.mjs`
  - HTTP/SSE 服务入口，路由分发与事件推流
- `agentOrchestrator.mjs`
  - 编排层：组织工具结果、生成步骤、构建 patch 序列
- `businessTools.mjs`
  - 业务工具层：菜单检索/库存锁定/预定确认（本地模拟）
- `canteenFlow.mjs`
  - 协议层：请求归一化、节点树、骨架 payload
- `llmAdapter.mjs`
  - LLM 调用适配与失败回退（含代理/curl 方案）

---

## 8. 事件流时序（实际行为）

1. 前端首次点击“应用并查询” => `mode=init`
2. 后端先发 `snapshot`（避免输出区长时间空白）
3. 后端按步骤发 `patch/log`
4. 结束发 `done`
5. 后续查询/预定 => `mode=patch`，只走增量

---

## 9. 常见问题（已结合你这次踩坑）

### Q1: SDK 页面看起来像纯文本

原因：SDK 标准组件依赖 utility class 与语义 token。  
当前版本已接入 Tailwind + token，不再走临时兼容 CSS。

### Q2: 为什么数据有时看起来相似

工具层是“动态模拟”，会受时间桶、runCounter、输入参数影响；短时间重复请求可能接近，但不是固定死值。

### Q3: LLM 已配置但仍异常

优先检查：

1. `GET /api/runtime` 中 `llm.enabled` 是否为 `true`
2. 代理端口是否可连通（如 `127.0.0.1:7890`）
3. key 是否有可用额度与模型权限

---

## 10. 版本对照建议

如果你要继续做“公司真实接入评审”，建议固定对照方式：

1. 同一输入分别走 `/enterprise/canteen-order` 与 `/enterprise/canteen-sdk`
2. 对比维度：首屏时间、patch 频率、交互动作一致性、可维护性
3. 真实接入时优先替换 `server/businessTools.mjs`，保留编排层和协议层不动
