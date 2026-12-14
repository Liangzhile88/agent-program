import { LlmConfigurationError } from "../../core/llm/error.js";
import type { LlmProvider } from "../../core/llm/types.js";
import {
  createChatCompletionsProvider,
  normalizeChatCompletionsBaseUrl,
  type FetchLike,
} from "./chat-completions.js";

const DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";
const DEFAULT_TIMEOUT_MS = 60_000;

export interface SeedProviderOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
  readonly onImageFallback?: (status: number, message: string) => void;
}

export interface SeedProvider extends LlmProvider {
  readonly id: "seed";
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

function resolveApiKey(options: SeedProviderOptions): string {
  const value =
    options.apiKey ??
    process.env.DOUBAO_API_KEY ??
    process.env.LLM_API_KEY;
  const normalized = value?.trim();

  if (normalized === undefined || normalized.length === 0) {
    throw new LlmConfigurationError(
      "缺少 DOUBAO_API_KEY，也可以使用通用的 LLM_API_KEY。",
    );
  }

  return normalized;
}

export function createSeedProvider(
  options: SeedProviderOptions = {},
  fetchImpl?: FetchLike,
): SeedProvider {
  const model = options.model?.trim() || process.env.DOUBAO_MODEL?.trim();

  if (model === undefined || model.length === 0) {
    throw new LlmConfigurationError(
      "缺少豆包模型名称，请设置请求 model 或 DOUBAO_MODEL。",
    );
  }

  const baseUrl = normalizeChatCompletionsBaseUrl(
    options.baseUrl?.trim() ||
      process.env.DOUBAO_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
    "DOUBAO_BASE_URL",
  );
  const timeoutMs = positiveInteger(
    options.timeoutMs,
    positiveInteger(Number(process.env.DOUBAO_TIMEOUT_MS), DEFAULT_TIMEOUT_MS),
  );

  return createChatCompletionsProvider({
    id: "seed",
    label: "豆包 Seed",
    apiKey: resolveApiKey(options),
    baseUrl,
    model,
    timeoutMs,
    ...(fetchImpl === undefined ? {} : { fetchImpl }),
    ...(options.onImageFallback === undefined
      ? {}
      : { onImageFallback: options.onImageFallback }),
  });
}
