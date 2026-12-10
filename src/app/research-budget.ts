import type { QuestionKind } from "../core/runtime/index.js";

export interface ResearchBudget {
  readonly maxSearchCalls: number;
  readonly maxBlockedCalls: number;
}

const RESEARCH_BUDGET: ResearchBudget = {
  maxSearchCalls: 8,
  maxBlockedCalls: 4,
};

export function researchBudgetFor(_kind: QuestionKind): ResearchBudget {
  return RESEARCH_BUDGET;
}