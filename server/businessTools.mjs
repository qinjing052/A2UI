// 文件作用：
// 业务工具层：菜单检索 / 库存锁定 / 预定确认（本地模拟实现）。
// 维护进程内库存与动态数据，后续接公司真实系统时优先替换本文件实现。

const dishPool = [
  { name: "川味水煮牛肉", flavor: "重辣", window: "A1 热菜档", cuisine: "川菜", price: 28, stock: 26, tags: ["高蛋白", "可预定"] },
  { name: "番茄炖牛腩", flavor: "酸甜", window: "A2 炖菜档", cuisine: "家常菜", price: 24, stock: 18, tags: ["低油", "可预定"] },
  { name: "清蒸鲈鱼", flavor: "清淡", window: "B1 蒸菜档", cuisine: "粤菜", price: 32, stock: 12, tags: ["低脂", "现蒸"] },
  { name: "黑椒鸡腿饭", flavor: "咸香", window: "B2 盖饭档", cuisine: "快餐", price: 22, stock: 36, tags: ["出餐快", "可预定"] },
  { name: "菌菇豆腐煲", flavor: "清淡", window: "C1 素食档", cuisine: "素食", price: 19, stock: 20, tags: ["素食", "低卡"] },
  { name: "香辣小龙虾拌面", flavor: "辣", window: "C2 面食档", cuisine: "面食", price: 26, stock: 15, tags: ["限量", "可预定"] },
];

// 进程级内存库存：模拟真实系统中的库存实时变化。
const inventoryStore = new Map(dishPool.map((dish) => [dish.name, dish.stock]));
let runCounter = 0;

function parseBudget(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 30;
}

function parsePeople(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 1) return 2;
  return Math.floor(numeric);
}

function simpleHash(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

function getTenMinuteBucket() {
  return Math.floor(Date.now() / (10 * 60 * 1000));
}

function getRushFactor() {
  const hour = new Date().getHours();
  if (hour >= 11 && hour <= 13) return 4;
  if (hour >= 17 && hour <= 19) return 3;
  return 1;
}

function getCurrentStock(name, fallback) {
  if (!inventoryStore.has(name)) inventoryStore.set(name, fallback);
  return inventoryStore.get(name) ?? fallback;
}

function formatMenuItem(dish, mealTime, stock) {
  const finalTags = stock > 0 ? dish.tags : [...dish.tags.filter((tag) => tag !== "可预定"), "售罄预警"];
  return {
    name: dish.name,
    district: dish.window,
    cuisine: dish.cuisine,
    price: `¥${dish.price}`,
    score: `余量 ${stock}`,
    note: `${dish.flavor}，建议在 ${mealTime} 前后取餐。`,
    tags: finalTags,
  };
}

// 函数作用：模拟“菜单检索工具”（动态库存 + 动态排序）。
async function searchMenuTool(request) {
  runCounter += 1;
  const budget = parseBudget(request.budget);
  const people = parsePeople(request.people);
  const taste = request.taste;
  const bucket = getTenMinuteBucket();

  const scored = dishPool.map((dish) => {
    const baseStock = getCurrentStock(dish.name, dish.stock);
    const jitterSeed = simpleHash(`${dish.name}|${taste}|${bucket}|${runCounter}`);
    const stockJitter = (jitterSeed % 7) - 3; // [-3, 3]
    const demandDrop = Math.max(0, Math.floor((people - 1) / 2));
    const dynamicStock = Math.max(0, baseStock + stockJitter - demandDrop);

    let score = 0;
    if (dish.flavor.includes(taste) || taste.includes(dish.flavor) || dish.cuisine.includes(taste)) score += 3;
    if (dish.price <= budget) score += 2;
    else score -= 1;
    if (dynamicStock >= 15) score += 1;
    if (dynamicStock === 0) score -= 3;

    return {
      ...dish,
      dynamicStock,
      score,
      rankNoise: jitterSeed % 3,
    };
  });

  const selected = scored
    .sort((a, b) => b.score - a.score || b.dynamicStock - a.dynamicStock || a.rankNoise - b.rankNoise)
    .slice(0, 4)
    .map((dish) => formatMenuItem(dish, request.mealTime, dish.dynamicStock));

  const queueJitter = (simpleHash(`${request.mealTime}|${bucket}|${runCounter}`) % 7) - 3;
  const queueMinutes = Math.max(2, people * 2 + getRushFactor() + queueJitter);

  return {
    menu: selected,
    metrics: {
      menuCount: selected.length,
      avgPrice: `¥${Math.round(selected.reduce((sum, item) => sum + Number(item.price.replace("¥", "")), 0) / Math.max(selected.length, 1))}`,
      queue: `${queueMinutes} 分钟`,
      reservable: `${selected.filter((item) => item.tags.includes("可预定")).length} / ${selected.length}`,
    },
    timelineBase: [
      { time: "11:45", label: "输入受理", details: `收到口味“${request.taste}”、就餐时间 ${request.mealTime}。` },
      { time: "11:46", label: "库存检索", details: "已查询食堂窗口库存和档口排队情况。" },
    ],
  };
}

// 函数作用：模拟“库存锁定工具”。
async function lockInventoryTool({ selectedDish, people }) {
  if (!selectedDish) {
    return {
      status: "锁定失败",
      message: "无可用首选菜品，暂无法锁定。",
      timelineItem: { time: "11:47", label: "库存锁定失败", details: "未找到可锁定菜品。" },
    };
  }

  const reserveUnits = Math.max(1, parsePeople(people));
  const current = getCurrentStock(selectedDish, 0);

  if (current <= 0) {
    return {
      status: "锁定失败",
      message: `菜品「${selectedDish}」当前余量不足，建议切换候选。`,
      timelineItem: { time: "11:47", label: "库存锁定失败", details: "库存不足，锁定未成功。" },
    };
  }

  const next = Math.max(0, current - reserveUnits);
  inventoryStore.set(selectedDish, next);

  return {
    status: "已锁定",
    message: `已锁定首选菜品「${selectedDish}」，余量更新为 ${next}。`,
    timelineItem: { time: "11:47", label: "库存锁定", details: `已锁定 ${reserveUnits} 份，余量 ${next}。` },
  };
}

// 函数作用：模拟“预定确认工具”。
async function confirmReservationTool({ lockStatus }) {
  if (lockStatus !== "已锁定") {
    return {
      status: "预定失败",
      pickupCode: "--",
      message: "库存未锁定，预定未提交。",
    };
  }

  return {
    status: "已预定",
    pickupCode: `D${Math.floor(Math.random() * 900 + 100)}`,
    message: "预定成功，请在取餐时段内凭取餐码到窗口领取。",
  };
}

function buildSlot(mealTime) {
  return `${mealTime}-${String(Number(mealTime.split(":")[0]) + 1).padStart(2, "0")}:00`;
}

function buildSearchData(request, search) {
  const top = search.menu[0];
  return {
    request,
    metrics: search.metrics,
    menu: search.menu,
    reservation: {
      selectedDish: top?.name ?? "暂未推荐",
      slot: buildSlot(request.mealTime),
      status: "未预定",
      pickupCode: "--",
      message: "可点击“预定首选”触发后端下单流。",
    },
    timeline: [...search.timelineBase, { time: "11:47", label: "推荐完成", details: "已按预算和口味生成可预定菜品列表。" }],
  };
}

function buildReserveBaselineData(request, search) {
  const top = search.menu[0];
  return {
    request,
    metrics: search.metrics,
    menu: search.menu,
    reservation: {
      selectedDish: top?.name ?? "暂未推荐",
      slot: buildSlot(request.mealTime),
      status: "处理中",
      pickupCode: "--",
      message: "已提交预定请求，等待后端确认。",
    },
    timeline: [...search.timelineBase, { time: "11:47", label: "预定处理中", details: "正在为你锁定首选菜品和取餐时段。" }],
  };
}

// 函数作用：执行业务工具编排，输出“查询态/预定态”数据与日志。
export async function runCanteenBusinessFlow(request) {
  const logs = [];
  const usedTools = [];

  usedTools.push("menu.search");
  logs.push({ title: "工具调用", detail: "menu.search 已调用。" });
  const search = await searchMenuTool(request);

  const searchData = buildSearchData(request, search);
  const reserveBaselineData = buildReserveBaselineData(request, search);

  const selectedDish = search.menu[0]?.name ?? "暂未推荐";

  let lock = {
    status: "未调用",
    message: "当前为查询模式。",
    timelineItem: { time: "11:47", label: "未触发锁定", details: "仅查询，不触发预定锁定。" },
  };
  let confirm = {
    status: "未调用",
    pickupCode: "--",
    message: "当前为查询模式。",
  };

  if (request.intent === "reserve") {
    usedTools.push("reservation.lock");
    logs.push({ title: "工具调用", detail: "reservation.lock 已调用。" });
    lock = await lockInventoryTool({ selectedDish, people: request.people });

    usedTools.push("reservation.confirm");
    logs.push({ title: "工具调用", detail: "reservation.confirm 已调用。" });
    confirm = await confirmReservationTool({ lockStatus: lock.status });
  }

  return {
    searchData,
    reserveBaselineData,
    reserveResult: {
      selectedDish,
      lock,
      confirm,
      timeline: [...search.timelineBase, lock.timelineItem],
    },
    logs,
    usedTools,
  };
}
