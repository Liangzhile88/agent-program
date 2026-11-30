import { WebSearchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_TIMEOUT_MS = 15_000;

export interface DeepSeekSearchConfig {
  readonly apiKey: string;
  readonly searchEndpoint: string;
  readonly timeoutMs: number;
}

export interface DeepSeekSearchConfigOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

function normalizeBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch (error) {
    throw new WebSearchConfigurationError(
      `DeepSeek Search Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebSearchConfigurationError(
      `DeepSeek Search Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function resolveEndpoint(baseUrl: string): string {
  if (baseUrl.endsWith("/v1/tools/search")) {
    return baseUrl;
  }

  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/tools/search`
    : `${baseUrl}/v1/tools/search`;
}

export function loadDeepSeekSearchConfig(
  options: DeepSeekSearchConfigOptions = {},
): DeepSeekSearchConfig {
  const apiKey = (
    options.apiKey ??
    process.env.DEEPSEEK_SEARCH_API_KEY ??
    process.env.DEEPSEEK_API_KEY ??
    process.env.LLM_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebSearchConfigurationError(
      "缺少 DEEPSEEK_SEARCH_API_KEY，也可以使用 DEEPSEEK_API_KEY 或 LLM_API_KEY。",
    );
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.DEEPSEEK_SEARCH_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey,
    searchEndpoint: resolveEndpoint(baseUrl),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.DEEPSEEK_SEARCH_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
