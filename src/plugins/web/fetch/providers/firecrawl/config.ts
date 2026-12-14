import { WebFetchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://api.firecrawl.dev";
const DEFAULT_TIMEOUT_MS = 30_000;

export interface FirecrawlFetchConfig {
  readonly apiKey: string;
  readonly scrapeEndpoint: string;
  readonly timeoutMs: number;
}

export interface FirecrawlFetchConfigOptions {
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
      `Firecrawl Fetch Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebFetchConfigurationError(
      `Firecrawl Fetch Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function scrapeEndpoint(baseUrl: string): string {
  if (baseUrl.endsWith("/scrape")) {
    return baseUrl;
  }

  if (baseUrl.endsWith("/v2")) {
    return `${baseUrl}/scrape`;
  }

  return `${baseUrl}/v2/scrape`;
}

export function loadFirecrawlFetchConfig(
  options: FirecrawlFetchConfigOptions = {},
): FirecrawlFetchConfig {
  const apiKey = (
    options.apiKey ?? process.env.FIRECRAWL_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebFetchConfigurationError("缺少 FIRECRAWL_API_KEY。");
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.FIRECRAWL_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey,
    scrapeEndpoint: scrapeEndpoint(baseUrl),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.FIRECRAWL_FETCH_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
