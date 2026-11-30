import { WebFetchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://api.tavily.com";
const DEFAULT_TIMEOUT_MS = 30_000;

export type TavilyExtractDepth = "basic" | "advanced";

export interface TavilyFetchConfig {
  readonly apiKey: string;
  readonly extractEndpoint: string;
  readonly timeoutMs: number;
  readonly extractDepth: TavilyExtractDepth;
}

export interface TavilyFetchConfigOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly extractDepth?: TavilyExtractDepth;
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
      `Tavily Fetch Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebFetchConfigurationError(
      `Tavily Fetch Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

export function loadTavilyFetchConfig(
  options: TavilyFetchConfigOptions = {},
): TavilyFetchConfig {
  const apiKey = (
    options.apiKey ?? process.env.TAVILY_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebFetchConfigurationError("缺少 TAVILY_API_KEY。");
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.TAVILY_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );
  const depth =
    options.extractDepth ??
    (process.env.TAVILY_EXTRACT_DEPTH === "advanced"
      ? "advanced"
      : "basic");

  return {
    apiKey,
    extractEndpoint: baseUrl.endsWith("/extract")
      ? baseUrl
      : `${baseUrl}/extract`,
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.TAVILY_FETCH_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
    extractDepth: depth,
  };
}
