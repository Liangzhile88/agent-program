import { WebSearchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://google.serper.dev";
const DEFAULT_TIMEOUT_MS = 15_000;

export interface SerperSearchConfig {
  readonly apiKey: string;
  readonly searchEndpoint: string;
  readonly timeoutMs: number;
  readonly country: string;
  readonly language: string;
}

export interface SerperSearchConfigOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly country?: string;
  readonly language?: string;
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
      `Serper Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebSearchConfigurationError(
      `Serper Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

export function loadSerperSearchConfig(
  options: SerperSearchConfigOptions = {},
): SerperSearchConfig {
  const apiKey = (
    options.apiKey ?? process.env.SERPER_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebSearchConfigurationError("缺少 SERPER_API_KEY。");
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.SERPER_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey,
    searchEndpoint: baseUrl.endsWith("/search")
      ? baseUrl
      : `${baseUrl}/search`,
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(Number(process.env.SERPER_TIMEOUT_MS), DEFAULT_TIMEOUT_MS),
    ),
    country: options.country?.trim() || process.env.SERPER_GL?.trim() || "cn",
    language:
      options.language?.trim() || process.env.SERPER_HL?.trim() || "zh-cn",
  };
}
