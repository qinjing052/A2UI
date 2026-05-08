import { normalizePayload } from "../src/a2ui.js";
import { createCanteenPayload, normalizeDiningRequest } from "./canteenFlow.mjs";
import { generateCanteenNarrativePlan } from "./llmAdapter.mjs";
import { runCanteenBusinessFlow } from "./businessTools.mjs";

// 文件作用：
// 编排层：组织工具结果、生成步骤、构建 patch 序列。
// 汇总请求上下文后调用业务工具与 LLM（可选），最终产出标准 SSE steps。

function buildInitSteps({ request, finalData, plan }) {
  const firstBatchSize = Math.min(plan.firstBatchSize, finalData.menu.length || 1);
  return [
    { delay: 1100, type: "log", data: { title: "编排器", detail: plan.initLog } },
    {
      delay: 1500,
      type: "patch",
      data: {
        message: plan.firstPatchMessage,
        patch: {
          data: {
            metrics: {
              menuCount: firstBatchSize,
              avgPrice: finalData.metrics.avgPrice,
              queue: "计算中",
              reservable: `${Math.min(1, firstBatchSize)} / ${firstBatchSize}`,
            },
            menu: finalData.menu.slice(0, firstBatchSize),
            reservation: {
              status: "生成中",
              message: "已加载首批结果，正在补全完整推荐。",
            },
            timeline: [
              { time: "11:45", label: "输入受理", details: `收到口味“${request.taste}”、就餐时间 ${request.mealTime}。` },
              { time: "11:46", label: "库存检索", details: "已返回首批候选菜品。" },
            ],
          },
        },
      },
    },
    {
      delay: 1700,
      type: "patch",
      data: {
        message: plan.finalPatchMessage,
        patch: {
          data: {
            ...finalData,
            reservation: {
              ...finalData.reservation,
              message: finalData.request.intent === "reserve" ? "已提交预定请求，等待后端确认。" : finalData.reservation.message,
            },
          },
        },
      },
    },
    { delay: 1200, type: "done", data: { title: "流已结束", detail: plan.doneDetail } },
  ];
}

function buildSearchPatchSteps({ request, finalData, plan }) {
  return [
    { delay: 1000, type: "log", data: { title: "编排器", detail: "已完成菜品检索，正在计算排序。" } },
    {
      delay: 1500,
      type: "patch",
      data: {
        message: plan.searchPatchMessage,
        patch: {
          data: {
            request: finalData.request,
            metrics: finalData.metrics,
            menu: finalData.menu,
            reservation: {
              ...finalData.reservation,
              status: "可预定",
              message: "推荐结果已更新，可点击“预定首选”触发下单流程。",
            },
            timeline: finalData.timeline,
          },
        },
      },
    },
    { delay: 1000, type: "done", data: { title: "流已结束", detail: plan.doneDetail } },
  ];
}

function buildStepsFromPlan({ request, mode, finalData, plan }) {
  if (mode === "init") return buildInitSteps({ request, finalData, plan });
  if (request.intent === "reserve") return buildSearchPatchSteps({ request, finalData, plan });
  return buildSearchPatchSteps({ request, finalData, plan });
}

function buildReservePatchStepsFromBusiness({ business, plan }) {
  const lock = business.reserveResult.lock;
  const confirm = business.reserveResult.confirm;
  const isLocked = lock.status === "已锁定";
  const isReserved = confirm.status === "已预定";

  return [
    { delay: 1000, type: "log", data: { title: "编排器", detail: "已进入预定模式，正在锁定库存。" } },
    {
      delay: 1600,
      type: "patch",
      data: {
        message: isLocked ? "库存已锁定" : "库存锁定失败",
        patch: {
          data: {
            reservation: {
              status: lock.status,
              message: isLocked ? plan.reserveLockMessage : lock.message,
            },
            timeline: business.reserveResult.timeline,
          },
        },
      },
    },
    {
      delay: 1400,
      type: "patch",
      data: {
        message: isReserved ? "预定成功" : "预定失败",
        patch: {
          data: {
            reservation: {
              status: confirm.status,
              pickupCode: confirm.pickupCode,
              message: isReserved ? plan.reserveSuccessMessage : confirm.message,
            },
          },
        },
      },
    },
    { delay: 1000, type: "done", data: { title: "流已结束", detail: plan.doneDetail } },
  ];
}

function buildRuleFallbackSteps({ request, mode, business }) {
  const finalData = request.intent === "reserve" ? business.reserveBaselineData : business.searchData;
  if (mode === "init") {
    return [
      { delay: 1100, type: "log", data: { title: "编排器", detail: "开始检索食堂库存与排队信息。" } },
      {
        delay: 1500,
        type: "patch",
        data: {
          message: "已加载首批菜品",
          patch: {
            data: {
              metrics: {
                menuCount: Math.min(2, finalData.menu.length),
                avgPrice: finalData.metrics.avgPrice,
                queue: "计算中",
                reservable: `1 / ${Math.min(2, finalData.menu.length || 1)}`,
              },
              menu: finalData.menu.slice(0, 2),
              reservation: {
                status: "生成中",
                message: "已加载首批结果，正在补全完整推荐。",
              },
              timeline: finalData.timeline.slice(0, 2),
            },
          },
        },
      },
      {
        delay: 1700,
        type: "patch",
        data: {
          message: "完整推荐已就绪",
          patch: { data: finalData },
        },
      },
      { delay: 1200, type: "done", data: { title: "流已结束", detail: "首次渲染完成。" } },
    ];
  }

  if (request.intent === "reserve") {
    return [
      { delay: 1000, type: "log", data: { title: "编排器", detail: "已进入预定模式，正在锁定库存。" } },
      {
        delay: 1600,
        type: "patch",
        data: {
          message: "库存已锁定",
          patch: {
            data: {
              reservation: {
                status: "已锁定",
                message: business.reserveResult.lock.message,
              },
              timeline: business.reserveResult.timeline,
            },
          },
        },
      },
      {
        delay: 1400,
        type: "patch",
        data: {
          message: "预定成功",
          patch: {
            data: {
              reservation: {
                status: business.reserveResult.confirm.status,
                pickupCode: business.reserveResult.confirm.pickupCode,
                message: business.reserveResult.confirm.message,
              },
            },
          },
        },
      },
      { delay: 1000, type: "done", data: { title: "流已结束", detail: "预定流程完成。" } },
    ];
  }

  return [
    { delay: 1000, type: "log", data: { title: "编排器", detail: "已完成菜品检索，正在计算排序。" } },
    {
      delay: 1500,
      type: "patch",
      data: {
        message: "推荐排序已更新",
        patch: {
          data: {
            request: finalData.request,
            metrics: finalData.metrics,
            menu: finalData.menu,
            reservation: {
              status: "可预定",
              message: "推荐结果已更新，可点击“预定首选”触发下单流程。",
            },
            timeline: finalData.timeline,
          },
        },
      },
    },
    { delay: 1000, type: "done", data: { title: "流已结束", detail: "推荐流程完成。" } },
  ];
}

// 函数作用：构建一次运行上下文（含 snapshot payload 和 patch steps）。
export async function buildAgentRun({ request: rawRequest, mode }) {
  const request = normalizeDiningRequest(rawRequest);
  const business = await runCanteenBusinessFlow(request);
  const finalData = request.intent === "reserve" ? business.reserveBaselineData : business.searchData;
  const payload = normalizePayload(createCanteenPayload(request, { data: mode !== "patch" ? undefined : finalData }));
  const finalPayload = normalizePayload(createCanteenPayload(request, { data: finalData }));

  const llmPlanResult = await generateCanteenNarrativePlan({
    request,
    mode,
    finalData: finalPayload.data,
  });

  if (llmPlanResult.source === "llm") {
    const llmSteps =
      request.intent === "reserve" && mode === "patch"
        ? buildReservePatchStepsFromBusiness({ business, plan: llmPlanResult.plan })
        : buildStepsFromPlan({ request, mode, finalData: finalPayload.data, plan: llmPlanResult.plan });
    return {
      request,
      payload,
      steps: llmSteps,
      agentSource: "llm",
      reason: `${llmPlanResult.reason}（工具层：${business.usedTools.join(" / ")}）`,
    };
  }

  // LLM 不可用时，回退到规则编排，确保链路稳定。
  return {
    request,
    payload,
    steps: buildRuleFallbackSteps({ request, mode, business }),
    agentSource: "rule",
    reason: `${llmPlanResult.reason}（工具层：${business.usedTools.join(" / ")}）`,
  };
}
