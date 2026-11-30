import {
  DEFAULT_RESEARCH_BUDGET,
  type ResearchScope,
} from "./types.js";

export interface CreateResearchScopeOptions {
  readonly allowedDomains?: readonly string[];
  readonly blockedDomains?: readonly string[];
  readonly from?: string;
  readonly to?: string;
  readonly language?: string;
  readonly maxSources?: number;
  readonly maxToolCalls?: number;
  readonly maxSteps?: number;
  readonly maxTokens?: number;
}

function normalizeDomain(domain: string): string {
  return domain.trim().toLowerCase().replace(/^\.+/u, "");
}

export function createResearchScope(
  options: CreateResearchScopeOptions = {},
): ResearchScope {
  return {
    allowedDomains: (options.allowedDomains ?? []).map(normalizeDomain),
    blockedDomains: (options.blockedDomains ?? []).map(normalizeDomain),
    timeRange: {
      ...(options.from === undefined ? {} : { from: options.from }),
      ...(options.to === undefined ? {} : { to: options.to }),
    },
    budget: {
      maxSources:
        options.maxSources ?? DEFAULT_RESEARCH_BUDGET.maxSources,
      maxToolCalls:
        options.maxToolCalls ?? DEFAULT_RESEARCH_BUDGET.maxToolCalls,
      maxSteps: options.maxSteps ?? DEFAULT_RESEARCH_BUDGET.maxSteps,
      maxTokens: options.maxTokens ?? DEFAULT_RESEARCH_BUDGET.maxTokens,
    },
    language: options.language?.trim() || "zh-CN",
  };
}

export function isSourceUrlAllowed(
  scope: ResearchScope,
  url: string,
): boolean {
  let hostname: string;

  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }

  const matches = (domain: string): boolean =>
    hostname === domain || hostname.endsWith(`.${domain}`);

  if (scope.blockedDomains.some(matches)) {
    return false;
  }

  return (
    scope.allowedDomains.length === 0 ||
    scope.allowedDomains.some(matches)
  );
}

export {
  DEFAULT_RESEARCH_BUDGET,
  type ResearchBudget,
  type ResearchScope,
  type ResearchTimeRange,
} from "./types.js";
