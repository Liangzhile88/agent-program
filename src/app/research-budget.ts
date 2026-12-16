import type { QuestionKind } from "../core/runtime/index.js";

export interface ResearchBudget {
  readonly initialSearchCalls: number;
  readonly maxSearchCalls: number;
  readonly progressSearchBonus: number;
  readonly maxBlockedCalls: number;
  readonly maxConsecutiveNoProgress: number;
  readonly maxCandidateUrls: number;
}

const DEFAULT_RESEARCH_BUDGET: ResearchBudget = {
  initialSearchCalls: 4,
  maxSearchCalls: 8,
  progressSearchBonus: 1,
  maxBlockedCalls: 4,
  maxConsecutiveNoProgress: 2,
  maxCandidateUrls: 80,
};

const DEEP_RESEARCH_BUDGET: ResearchBudget = {
  initialSearchCalls: 5,
  maxSearchCalls: 10,
  progressSearchBonus: 1,
  maxBlockedCalls: 6,
  maxConsecutiveNoProgress: 2,
  maxCandidateUrls: 160,
};

const COUNT_INITIAL_SEARCH_CALLS = 5;
const COUNT_SEARCH_CALL_LIMIT = 10;
const COUNT_NO_PROGRESS_LIMIT = 5;
const COUNT_CANDIDATE_URL_LIMIT = 160;

export interface ResearchBudgetOptions {
  readonly countQuestion?: boolean;
  readonly datedQuestion?: boolean;
}

export function researchBudgetFor(
  kind: QuestionKind,
  options: ResearchBudgetOptions = {},
): ResearchBudget {
  const base =
    kind === "meme" || kind === "research"
      ? DEEP_RESEARCH_BUDGET
      : DEFAULT_RESEARCH_BUDGET;

  if (options.countQuestion !== true) {
    if (options.datedQuestion !== true) {
      return base;
    }

    return {
      initialSearchCalls: Math.max(base.initialSearchCalls, 5),
      maxSearchCalls: Math.max(base.maxSearchCalls, COUNT_SEARCH_CALL_LIMIT),
      progressSearchBonus: base.progressSearchBonus,
      maxBlockedCalls: base.maxBlockedCalls,
      maxConsecutiveNoProgress: Math.max(
        base.maxConsecutiveNoProgress,
        4,
      ),
      maxCandidateUrls: Math.max(
        base.maxCandidateUrls,
        COUNT_CANDIDATE_URL_LIMIT,
      ),
    };
  }

  return {
    initialSearchCalls: Math.max(
      base.initialSearchCalls,
      COUNT_INITIAL_SEARCH_CALLS,
    ),
    maxSearchCalls: Math.max(base.maxSearchCalls, COUNT_SEARCH_CALL_LIMIT),
    progressSearchBonus: base.progressSearchBonus,
    maxBlockedCalls: base.maxBlockedCalls,
    maxConsecutiveNoProgress: Math.max(
      base.maxConsecutiveNoProgress,
      COUNT_NO_PROGRESS_LIMIT,
    ),
    maxCandidateUrls: Math.max(
      base.maxCandidateUrls,
      COUNT_CANDIDATE_URL_LIMIT,
    ),
  };
}
