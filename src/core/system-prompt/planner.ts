import type { ResearchScope } from "../scope/index.js";

export function buildPlannerPrompt(scope: ResearchScope): string {
  return `你是深度研究任务规划器。
把用户的模糊问题拆成可执行的信息采集、核验、分析和报告任务。
只使用允许来源，遵守时间范围和预算。
允许来源：${scope.allowedDomains.join(", ") || "未限制"}
禁止来源：${scope.blockedDomains.join(", ") || "无"}
预算：最多 ${scope.budget.maxSources} 个来源、${scope.budget.maxToolCalls} 次工具调用、${scope.budget.maxSteps} 个执行步骤。
输出应明确未知项、信息来源要求和交付物。`;
}
