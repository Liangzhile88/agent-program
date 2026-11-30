import { LlmConfigurationError } from "./error.js";

export function normalizeMessageContent(
  value: string,
  label = "LLM 消息内容",
): string {
  const normalized = value.trim();

  if (normalized.length === 0) {
    throw new LlmConfigurationError(`${label}不能为空。`);
  }

  return normalized;
}

export function appendTextContent(current: string, delta: string): string {
  return current + delta;
}
