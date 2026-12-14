import { LlmConfigurationError } from "../../core/llm/error.js";
import type { LlmProvider } from "../../core/llm/types.js";
import {
  createChatCompletionsProvider,
  normalizeChatCompletionsBaseUrl,
  type FetchLike,
} from "./chat-completions.js";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_DEEPSEEK_MODEL = "deepseek-flash";
const DEFAULT_TIMEOUT_MS = 60_000;

export interface DeepSeekProviderOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  readonly onImageFallback?: (status: number, message: string) => void;
}

export interface DeepSeekProvider extends LlmProvider {
  readonly id: "deepseek";
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

function resolveApiKey(options: DeepSeekProviderOptions): string {
  const value =
    options.apiKey ??
    process.env.DEEPSEEK_API_KEY ??
    process.env.LLM_API_KEY;
  const normalized = value?.trim();

  if (normalized === undefined || normalized.length === 0) {
    throw new LlmConfigurationError(
      "缺少 DEEPSEEK_API_KEY，也可以使用通用的 LLM_API_KEY。",
    );
  }

  return normalized;
}

export function createDeepSeekProvider(
  options: DeepSeekProviderOptions = {},
  fetchImpl?: FetchLike,
): DeepSeekProvider {
  const baseUrl = normalizeChatCompletionsBaseUrl(
    options.baseUrl?.trim() ||
      process.env.DEEPSEEK_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
    "DEEPSEEK_BASE_URL",
  );
  const timeoutMs = positiveInteger(
    options.timeoutMs,
    positiveInteger(
      Number(process.env.DEEPSEEK_TIMEOUT_MS),
      DEFAULT_TIMEOUT_MS,
    ),
  );

  return createChatCompletionsProvider({
    id: "deepseek",
    label: "DeepSeek",
    apiKey: resolveApiKey(options),
    baseUrl,
    model:
      options.model?.trim() ||
      process.env.DEEPSEEK_MODEL?.trim() ||
      DEFAULT_DEEPSEEK_MODEL,
    timeoutMs,
    ...(fetchImpl === undefined ? {} : { fetchImpl }),
    ...(options.onImageFallback === undefined
      ? {}
      : { onImageFallback: options.onImageFallback }),
  });
}
