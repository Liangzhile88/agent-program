import type { AgentTool } from "../tools/types.js";

export interface AgentDefinition {
  readonly id: string;
  readonly model: string;
  readonly systemPrompt: string;
  readonly tools: readonly AgentTool[];
}

export type { AgentTool };
