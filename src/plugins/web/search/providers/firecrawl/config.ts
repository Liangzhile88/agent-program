import { WebSearchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://api.firecrawl.dev";
const DEFAULT_TIMEOUT_MS = 20_000;

export interface FirecrawlSearchConfig {
  readonly apiKey: string;
  readonly searchEndpoint: string;
  readonly timeoutMs: number;
}

export interface FirecrawlSearchConfigOptions {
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
      `Firecrawl Search Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebSearchConfigurationError(
      `Firecrawl Search Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function searchEndpoint(baseUrl: string): string {
  if (baseUrl.endsWith("/search")) {
    return baseUrl;
  }

  if (baseUrl.endsWith("/v2")) {
    return `${baseUrl}/search`;
  }

  return `${baseUrl}/v2/search`;
}

export function loadFirecrawlSearchConfig(
  options: FirecrawlSearchConfigOptions = {},
): FirecrawlSearchConfig {
  const apiKey = (
    options.apiKey ?? process.env.FIRECRAWL_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebSearchConfigurationError("缺少 FIRECRAWL_API_KEY。");
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.FIRECRAWL_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey,
    searchEndpoint: searchEndpoint(baseUrl),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.FIRECRAWL_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
