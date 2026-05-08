// 文件作用：
// 路由元信息与路径映射。
// 保留自定义渲染版与 SDK 渲染版两套页面用于对照。

export const defaultScenarioId = "canteen";

export const appRoutes = [
  {
    path: "/",
    scenarioId: "canteen",
    label: "企业食堂订餐（自定义渲染）",
    title: "企业食堂订餐（自定义渲染）",
    description: "输入口味和就餐时间，实时获取菜品推荐并可预定。",
  },
  {
    path: "/enterprise/canteen-order",
    scenarioId: "canteen",
    label: "企业食堂订餐（自定义渲染）",
    title: "企业食堂订餐（自定义渲染）",
    description: "输入口味和就餐时间，实时获取菜品推荐并可预定。",
  },
  {
    path: "/enterprise/canteen-sdk",
    scenarioId: "canteenSdk",
    label: "企业食堂订餐（SDK 渲染）",
    title: "企业食堂订餐（SDK 渲染）",
    description: "同一后端编排逻辑，前端改为 @a2ui-sdk/react。",
  },
];

export const routeOrder = appRoutes.map((route) => route.scenarioId);

export function normalizeRoutePath(pathname = "/") {
  const normalized = pathname.replace(/\/+$/, "");
  return normalized === "" ? "/" : normalized;
}

export function getScenarioIdByPath(pathname = "/") {
  const normalized = normalizeRoutePath(pathname);
  return appRoutes.find((route) => route.path === normalized)?.scenarioId;
}

export function getPathByScenarioId(scenarioId) {
  return appRoutes.find((route) => route.scenarioId === scenarioId)?.path ?? "/enterprise/canteen-order";
}

export function getRouteByScenarioId(scenarioId) {
  return appRoutes.find((route) => route.scenarioId === scenarioId);
}
