// 文件作用：
// 协议层：请求归一化、节点树、骨架 payload。
// 负责生成企业食堂场景的 A2UI 结构，不承担工具调用与编排决策。

// 函数作用：标准化前端输入，防止脏数据影响编排结果。
export function normalizeDiningRequest(input = {}) {
  return {
    taste: (input.taste ?? "辣").trim() || "辣",
    mealTime: (input.mealTime ?? "12:10").trim() || "12:10",
    people: Number(input.people ?? 2) > 0 ? String(input.people) : "2",
    budget: Number(input.budget ?? 30) > 0 ? String(input.budget) : "30",
    intent: input.intent === "reserve" ? "reserve" : "search",
  };
}


// 函数作用：定义前端可渲染的 A2UI 组件树（可信组件结构）。
function buildNodes() {
  return [
    { id: "canteen-page", type: "Page", props: { title: "企业食堂订餐助手", subtitle: "后端基于输入进行智能编排，并通过 SSE 推送 A2UI 增量更新。" }, children: ["canteen-hero", "canteen-grid"] },
    { id: "canteen-hero", type: "Hero", props: { eyebrow: "午餐时段", title: "今日食堂推荐与预定", body: "你输入口味和就餐时间后，后端会返回 snapshot + patch，前端只做可信渲染。" } },
    { id: "canteen-grid", type: "Grid", props: { columns: 2 }, children: ["canteen-menu-card", "canteen-reserve-card"] },
    { id: "canteen-menu-card", type: "Card", props: { title: "推荐菜品", badge: "实时库存" }, children: ["canteen-metrics", "canteen-menu-list"] },
    {
      id: "canteen-metrics",
      type: "MetricStrip",
      props: {
        items: [
          { label: "候选菜", value: "{{data.metrics.menuCount}}" },
          { label: "均价", value: "{{data.metrics.avgPrice}}" },
          { label: "排队", value: "{{data.metrics.queue}}" },
          { label: "可预定", value: "{{data.metrics.reservable}}" },
        ],
      },
    },
    { id: "canteen-menu-list", type: "ResultList", props: { items: "{{data.menu}}" } },
    { id: "canteen-reserve-card", type: "Card", props: { title: "预定状态", badge: "{{data.reservation.status}}" }, children: ["canteen-reserve-text", "canteen-timeline"] },
    { id: "canteen-reserve-text", type: "Text", props: { text: "{{data.reservation.message}} 当前首选：{{data.reservation.selectedDish}}，取餐时段：{{data.reservation.slot}}，取餐码：{{data.reservation.pickupCode}}" } },
    { id: "canteen-timeline", type: "Timeline", props: { items: "{{data.timeline}}" } },
  ];
}

// 函数作用：生成首屏骨架数据（init 模式下的 snapshot）。
function createSkeletonData(request) {
  return {
    request,
    metrics: {
      menuCount: 0,
      avgPrice: "--",
      queue: "计算中",
      reservable: "0 / 0",
    },
    menu: [],
    reservation: {
      selectedDish: "等待推荐",
      slot: `${request.mealTime}-待确认`,
      status: "生成中",
      pickupCode: "--",
      message: "后端正在检索菜品与库存，请稍候。",
    },
    timeline: [{ time: "11:45", label: "输入受理", details: "请求已进入编排队列。" }],
  };
}

// 函数作用：构造完整 A2UI payload（节点 + 数据）。
// 说明：若不传 data，使用骨架数据（等待 agent/工具层补全）。
export function createCanteenPayload(input = {}, options = {}) {
  const request = normalizeDiningRequest(input);
  const data = options.data ?? createSkeletonData(request);

  return {
    version: "0.8-demo",
    catalogId: "a2ui-react-demo",
    rootId: "canteen-page",
    data,
    nodes: buildNodes(),
  };
}
