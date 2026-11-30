import { LlmConfigurationError } from "./error.js";

declare const llmBrand: unique symbol;

export type Branded<T, Name extends string> = T & {
  readonly [llmBrand]: Name;
};

export type LlmProviderId = Branded<string, "LlmProviderId">;
export type LlmModelId = Branded<string, "LlmModelId">;

function requireIdentifier(value: string, label: string): string {
  const normalized = value.trim();

  if (normalized.length === 0) {
    throw new LlmConfigurationError(`${label}不能为空。`);
  }

  return normalized;
}

export function asLlmProviderId(value: string): LlmProviderId {
  return requireIdentifier(value, "LLM Provider ID") as LlmProviderId;
}

export function asLlmModelId(value: string): LlmModelId {
  return requireIdentifier(value, "LLM 模型名称") as LlmModelId;
}
