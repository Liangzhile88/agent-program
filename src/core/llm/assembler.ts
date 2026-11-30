import { systemMessage, userMessage } from "./message.js";
import type {
  LlmMessage,
  LlmRequest,
  LlmToolDefinition,
} from "./types.js";

export interface AssembleLlmRequestOptions {
  readonly model: string;
  readonly systemPrompt?: string;
  readonly history?: readonly LlmMessage[];
  readonly input: string;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly tools?: readonly LlmToolDefinition[];
}

export function assembleLlmRequest(
  options: AssembleLlmRequestOptions,
): LlmRequest {
  const messages: LlmMessage[] = [
    ...(options.systemPrompt === undefined
      ? []
      : [systemMessage(options.systemPrompt)]),
    ...(options.history ?? []),
    userMessage(options.input),
  ];

  return {
    model: options.model,
    messages,
    ...(options.temperature === undefined
      ? {}
      : { temperature: options.temperature }),
    ...(options.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: options.maxOutputTokens }),
    ...(options.tools === undefined ? {} : { tools: options.tools }),
  };
}
