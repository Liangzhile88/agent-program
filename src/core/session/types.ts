import type { LlmMessage } from "../llm/types.js";
import type { ResearchScope } from "../scope/index.js";

export type ResearchSessionStatus =
  | "idle"
  | "planning"
  | "collecting"
  | "analyzing"
  | "reporting"
  | "completed"
  | "failed";

export interface ResearchSession {
  readonly id: string;
  readonly scope: ResearchScope;
  readonly messages: readonly LlmMessage[];
  readonly status: ResearchSessionStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}
