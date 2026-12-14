export type LlmMessageRole = "system" | "user" | "assistant" | "tool";

export interface LlmToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
}

export interface LlmToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

export interface LlmMessage {
  readonly role: LlmMessageRole;
  readonly content: string;
  readonly images?: readonly string[];
  readonly name?: string;
  readonly toolCallId?: string;
  readonly toolCalls?: readonly LlmToolCall[];
}

export interface LlmRequest {
  readonly messages: readonly LlmMessage[];
  readonly model?: string;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly tools?: readonly LlmToolDefinition[];
}

export interface LlmUsage {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly totalTokens: number;
}

export interface LlmResult {
  readonly model: string;
  readonly content: string;
  readonly finishReason: string | null;
  readonly toolCalls?: readonly LlmToolCall[];
  readonly usage?: LlmUsage;
}

export type LlmStreamEvent =
  | {
      readonly type: "start";
      readonly model: string;
    }
  | {
      readonly type: "text-delta";
      readonly delta: string;
    }
  | {
      readonly type: "done";
      readonly finishReason: string | null;
    };

export interface LlmProvider {
  readonly complete: (
    request: LlmRequest,
    signal?: AbortSignal,
  ) => Promise<LlmResult>;
  readonly stream?: (
    request: LlmRequest,
    signal?: AbortSignal,
  ) => AsyncIterable<LlmStreamEvent>;
}
