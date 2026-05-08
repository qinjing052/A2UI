// 文件作用：
// 把当前后端 payload 转成 SDK 可消费的 A2UI v0.9 消息
// （createSurface / updateComponents / updateDataModel / deleteSurface）。

export const SDK_SURFACE_ID = "canteen_sdk_surface";
export const SDK_CATALOG_ID = "https://a2ui.org/specification/v0_9/basic_catalog.json";

function makeStandardComponents() {
  return [
    {
      id: "root",
      component: "Column",
      children: ["hero_card", "actions_row", "main_row"],
      justify: "start",
      align: "stretch",
    },

    {
      id: "hero_card",
      component: "Card",
      child: "hero_col",
    },
    {
      id: "hero_col",
      component: "Column",
      children: ["hero_title", "hero_subtitle"],
    },
    {
      id: "hero_title",
      component: "Text",
      variant: "h3",
      text: "企业食堂订餐（A2UI SDK 标准协议版）",
    },
    {
      id: "hero_subtitle",
      component: "Text",
      variant: "caption",
      text: "后端智能体编排 + 工具层 + A2UI v0.9 标准组件渲染",
    },

    {
      id: "actions_row",
      component: "Row",
      children: ["btn_search", "btn_reserve"],
      justify: "start",
      align: "center",
    },
    {
      id: "btn_search",
      component: "Button",
      child: "btn_search_text",
      action: { name: "search_again", context: { intent: "search" } },
    },
    {
      id: "btn_search_text",
      component: "Text",
      text: "再次查询",
    },
    {
      id: "btn_reserve",
      component: "Button",
      primary: true,
      child: "btn_reserve_text",
      action: { name: "reserve_top", context: { intent: "reserve" } },
    },
    {
      id: "btn_reserve_text",
      component: "Text",
      text: "预定首选",
    },

    {
      id: "main_row",
      component: "Row",
      children: ["left_col", "right_col"],
      justify: "start",
      align: "start",
    },

    {
      id: "left_col",
      component: "Column",
      weight: 2,
      children: ["metrics_card", "menu_card"],
    },
    {
      id: "right_col",
      component: "Column",
      weight: 2,
      children: ["reserve_card", "timeline_card"],
    },

    {
      id: "metrics_card",
      component: "Card",
      child: "metrics_col",
    },
    {
      id: "metrics_col",
      component: "Column",
      children: ["metrics_title", "metrics_row_1", "metrics_row_2", "metrics_row_3"],
    },
    { id: "metrics_title", component: "Text", variant: "h5", text: "实时指标" },
    {
      id: "metrics_row_1",
      component: "Row",
      children: ["taste_label", "taste_value", "time_label", "time_value"],
      justify: "spaceBetween",
      align: "center",
    },
    { id: "taste_label", component: "Text", text: "口味" },
    { id: "taste_value", component: "Text", text: { path: "/request/taste" } },
    { id: "time_label", component: "Text", text: "就餐时间" },
    { id: "time_value", component: "Text", text: { path: "/request/mealTime" } },

    {
      id: "metrics_row_2",
      component: "Row",
      children: ["menu_count_label", "menu_count_value", "queue_label", "queue_value"],
      justify: "spaceBetween",
      align: "center",
    },
    { id: "menu_count_label", component: "Text", text: "候选菜" },
    { id: "menu_count_value", component: "Text", text: { path: "/metrics/menuCount" } },
    { id: "queue_label", component: "Text", text: "排队" },
    { id: "queue_value", component: "Text", text: { path: "/metrics/queue" } },

    {
      id: "metrics_row_3",
      component: "Row",
      children: ["reservable_label", "reservable_value", "avg_price_label", "avg_price_value"],
      justify: "spaceBetween",
      align: "center",
    },
    { id: "reservable_label", component: "Text", text: "可预定" },
    { id: "reservable_value", component: "Text", text: { path: "/metrics/reservable" } },
    { id: "avg_price_label", component: "Text", text: "均价" },
    { id: "avg_price_value", component: "Text", text: { path: "/metrics/avgPrice" } },

    {
      id: "menu_card",
      component: "Card",
      child: "menu_col",
    },
    {
      id: "menu_col",
      component: "Column",
      children: ["menu_title", "menu_list"],
    },
    { id: "menu_title", component: "Text", variant: "h5", text: "推荐菜品" },
    {
      id: "menu_list",
      component: "List",
      direction: "vertical",
      children: { componentId: "menu_item_card", path: "/menu" },
    },

    { id: "menu_item_card", component: "Card", child: "menu_item_col" },
    {
      id: "menu_item_col",
      component: "Column",
      children: ["menu_item_name", "menu_item_line_1", "menu_item_line_2"],
    },
    { id: "menu_item_name", component: "Text", variant: "h5", text: { path: "name" } },
    {
      id: "menu_item_line_1",
      component: "Text",
      text: { path: "note" },
    },
    {
      id: "menu_item_line_2",
      component: "Text",
      text: { path: "score" },
    },

    { id: "reserve_card", component: "Card", child: "reserve_col" },
    {
      id: "reserve_col",
      component: "Column",
      children: [
        "reserve_title",
        "reserve_status",
        "reserve_dish",
        "reserve_slot",
        "reserve_code",
        "reserve_message",
      ],
    },
    { id: "reserve_title", component: "Text", variant: "h5", text: "预定状态" },
    { id: "reserve_status", component: "Text", text: { path: "/reservation/status" } },
    { id: "reserve_dish", component: "Text", text: { path: "/reservation/selectedDish" } },
    { id: "reserve_slot", component: "Text", text: { path: "/reservation/slot" } },
    { id: "reserve_code", component: "Text", text: { path: "/reservation/pickupCode" } },
    { id: "reserve_message", component: "Text", text: { path: "/reservation/message" } },

    { id: "timeline_card", component: "Card", child: "timeline_col" },
    {
      id: "timeline_col",
      component: "Column",
      children: ["timeline_title", "timeline_list"],
    },
    { id: "timeline_title", component: "Text", variant: "h5", text: "处理时间线" },
    {
      id: "timeline_list",
      component: "List",
      direction: "vertical",
      children: { componentId: "timeline_item_card", path: "/timeline" },
    },
    { id: "timeline_item_card", component: "Card", child: "timeline_item_col" },
    {
      id: "timeline_item_col",
      component: "Column",
      children: ["timeline_item_time", "timeline_item_label", "timeline_item_detail"],
    },
    { id: "timeline_item_time", component: "Text", variant: "caption", text: { path: "time" } },
    { id: "timeline_item_label", component: "Text", variant: "h5", text: { path: "label" } },
    { id: "timeline_item_detail", component: "Text", text: { path: "details" } },
  ];
}

// 函数作用：根据完整 payload 生成 SDK 可消费的 A2UI v0.9 消息序列。
export function buildSdkMessagesFromPayload(payload, options = {}) {
  const data = payload?.data ?? {};
  const messages = [];

  if (options.resetSurface) {
    messages.push({ version: "v0.9", deleteSurface: { surfaceId: SDK_SURFACE_ID } });
  }

  if (options.createSurface) {
    messages.push({
      version: "v0.9",
      createSurface: {
        surfaceId: SDK_SURFACE_ID,
        catalogId: SDK_CATALOG_ID,
      },
    });
  }

  if (options.includeComponents) {
    messages.push({
      version: "v0.9",
      updateComponents: {
        surfaceId: SDK_SURFACE_ID,
        components: makeStandardComponents(),
      },
    });
  }

  messages.push({
    version: "v0.9",
    updateDataModel: {
      surfaceId: SDK_SURFACE_ID,
      path: "/",
      value: data,
    },
  });

  return messages;
}
