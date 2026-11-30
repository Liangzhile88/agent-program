export interface ResearchTimeRange {
  readonly from?: string;
  readonly to?: string;
}

export interface ResearchBudget {
  readonly maxSources: number;
  readonly maxToolCalls: number;
  readonly maxSteps: number;
  readonly maxTokens: number;
}

export interface ResearchScope {
  readonly allowedDomains: readonly string[];
  readonly blockedDomains: readonly string[];
  readonly timeRange: ResearchTimeRange;
  readonly budget: ResearchBudget;
  readonly language: string;
}

export const DEFAULT_RESEARCH_BUDGET: ResearchBudget = {
  maxSources: 20,
  maxToolCalls: 30,
  maxSteps: 8,
  maxTokens: 60_000,
};
