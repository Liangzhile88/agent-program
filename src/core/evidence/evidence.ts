export type EvidenceKind =
  | "direct"
  | "context"
  | "contradiction";

export interface EvidenceRecord {
  readonly id: string;
  readonly sourceId: string;
  readonly quote: string;
  readonly locator: string | null;
  readonly kind: EvidenceKind;
  readonly confidence: number;
}

export function createEvidenceRecord(
  evidence: EvidenceRecord,
): EvidenceRecord {
  if (evidence.quote.trim().length === 0) {
    throw new Error("证据引用不能为空。");
  }

  if (evidence.confidence < 0 || evidence.confidence > 1) {
    throw new Error("证据置信度必须在 0 到 1 之间。");
  }

  return evidence;
}
