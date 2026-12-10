import type {
  LlmToolCall,
  LlmToolDefinition,
} from "../llm/types.js";

export type ResearchToolCategory =
  | "search"
  | "retrieval"
  | "analysis"
  | "report";

export interface ToolExecutionContext {
  readonly signal?: AbortSignal;
}

export interface ToolGuardDecision {
  readonly allow: boolean;
  readonly errorType?: string;
  readonly message?: string;
  readonly stop?: boolean;
}

export interface ToolProgressDecision {
  readonly stop?: boolean;
  readonly reason?: string;
}

export interface AgentToolGuard {
  readonly beforeCall?: (
    call: LlmToolCall,
  ) => ToolGuardDecision;
  readonly afterCall?: (
    call: LlmToolCall,
    output: unknown,
  ) => ToolProgressDecision;
}

export interface AgentTool extends LlmToolDefinition {
  readonly category: ResearchToolCategory;
  readonly execute: (
    input: Readonly<Record<string, unknown>>,
    context?: ToolExecutionContext,
  ) => Promise<unknown>;
}
