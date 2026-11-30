import { WebFetchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://api.deepseek.com";
const DEFAULT_TIMEOUT_MS = 30_000;

export interface DeepSeekFetchConfig {
  readonly apiKey: string;
  readonly fetchEndpoint: string;
  readonly timeoutMs: number;
}

export interface DeepSeekFetchConfigOptions {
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
    throw new WebFetchConfigurationError(
      `DeepSeek Fetch Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebFetchConfigurationError(
      `DeepSeek Fetch Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function resolveEndpoint(baseUrl: string): string {
  if (baseUrl.endsWith("/v1/tools/fetch")) {
    return baseUrl;
  }

  return baseUrl.endsWith("/v1")
    ? `${baseUrl}/tools/fetch`
    : `${baseUrl}/v1/tools/fetch`;
}

export function loadDeepSeekFetchConfig(
  options: DeepSeekFetchConfigOptions = {},
): DeepSeekFetchConfig {
  const apiKey = (
    options.apiKey ??
    process.env.DEEPSEEK_FETCH_API_KEY ??
    process.env.DEEPSEEK_SEARCH_API_KEY ??
    process.env.DEEPSEEK_API_KEY ??
    process.env.LLM_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebFetchConfigurationError(
      "缺少 DEEPSEEK_FETCH_API_KEY，也可以使用 DEEPSEEK_SEARCH_API_KEY、DEEPSEEK_API_KEY 或 LLM_API_KEY。",
    );
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.DEEPSEEK_FETCH_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey,
    fetchEndpoint: resolveEndpoint(baseUrl),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.DEEPSEEK_FETCH_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
