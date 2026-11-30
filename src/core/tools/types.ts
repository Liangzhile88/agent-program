import type { LlmToolDefinition } from "../llm/types.js";

export type ResearchToolCategory =
  | "search"
  | "retrieval"
  | "analysis"
  | "report";

export interface ToolExecutionContext {
  readonly signal?: AbortSignal;
}

export interface AgentTool extends LlmToolDefinition {
  readonly category: ResearchToolCategory;
  readonly execute: (
    input: Readonly<Record<string, unknown>>,
    context?: ToolExecutionContext,
  ) => Promise<unknown>;
}
