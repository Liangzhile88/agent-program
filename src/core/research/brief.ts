export type ResearchDeliverable =
  | "timeline"
  | "evidence_table"
  | "data_asset"
  | "report";

export interface ResearchBrief {
  readonly id: string;
  readonly question: string;
  readonly objective: string;
  readonly deliverables: readonly ResearchDeliverable[];
  readonly constraints: readonly string[];
  readonly unknowns: readonly string[];
}

export interface CreateResearchBriefOptions {
  readonly id: string;
  readonly question: string;
  readonly objective?: string;
  readonly deliverables?: readonly ResearchDeliverable[];
  readonly constraints?: readonly string[];
  readonly unknowns?: readonly string[];
}

export function createResearchBrief(
  options: CreateResearchBriefOptions,
): ResearchBrief {
  const question = options.question.trim();

  if (question.length === 0) {
    throw new Error("研究问题不能为空。");
  }

  return {
    id: options.id.trim(),
    question,
    objective: options.objective?.trim() || "形成可核验的研究结论",
    deliverables:
      options.deliverables ?? ["timeline", "evidence_table", "report"],
    constraints: [...(options.constraints ?? [])],
    unknowns: [...(options.unknowns ?? [])],
  };
}
