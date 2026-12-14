import { normalizeMessageContent } from "./content.js";
import type { LlmMessage, LlmMessageRole } from "./types.js";

interface MessageMetadata {
  readonly name?: string;
  readonly toolCallId?: string;
}

function message(
  role: LlmMessageRole,
  content: string,
  metadata: MessageMetadata = {},
): LlmMessage {
  const normalized = normalizeMessageContent(content);
  return { role, content: normalized, ...metadata };
}

export function systemMessage(content: string): LlmMessage {
  return message("system", content);
}

export function userMessage(
  content: string,
  images: readonly string[] = [],
): LlmMessage {
  const base = message("user", content);
  return images.length === 0
    ? base
    : { ...base, images: [...images] };
}

export function assistantMessage(content: string): LlmMessage {
  return message("assistant", content);
}

export function toolMessage(
  content: string,
  options: { readonly name?: string; readonly toolCallId?: string } = {},
): LlmMessage {
  return message("tool", content, options);
}
