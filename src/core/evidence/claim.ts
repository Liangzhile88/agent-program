export type ClaimClassification =
  | "fact"
  | "correlation"
  | "causal_hypothesis"
  | "unknown";

export interface Claim {
  readonly id: string;
  readonly text: string;
  readonly classification: ClaimClassification;
  readonly confidence: number;
  readonly evidenceIds: readonly string[];
}

export function createClaim(claim: Claim): Claim {
  if (claim.text.trim().length === 0) {
    throw new Error("结论内容不能为空。");
  }

  if (claim.confidence < 0 || claim.confidence > 1) {
    throw new Error("结论置信度必须在 0 到 1 之间。");
  }

  return claim;
}
