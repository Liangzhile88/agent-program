import { WebSearchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://api.tavily.com";
const DEFAULT_TIMEOUT_MS = 20_000;

export type TavilySearchDepth =
  | "advanced"
  | "basic"
  | "fast"
  | "ultra-fast";

export interface TavilySearchConfig {
  readonly apiKey: string;
  readonly searchEndpoint: string;
  readonly timeoutMs: number;
  readonly searchDepth: TavilySearchDepth;
}

export interface TavilySearchConfigOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly searchDepth?: TavilySearchDepth;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

function parseDepth(value: string | undefined): TavilySearchDepth {
  if (
    value === "advanced" ||
    value === "basic" ||
    value === "fast" ||
    value === "ultra-fast"
  ) {
    return value;
  }

  return "basic";
}

function normalizeBaseUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch (error) {
    throw new WebSearchConfigurationError(
      `Tavily Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebSearchConfigurationError(
      `Tavily Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

export function loadTavilySearchConfig(
  options: TavilySearchConfigOptions = {},
): TavilySearchConfig {
  const apiKey = (
    options.apiKey ?? process.env.TAVILY_API_KEY
  )?.trim();

  if (apiKey === undefined || apiKey.length === 0) {
    throw new WebSearchConfigurationError("缺少 TAVILY_API_KEY。");
  }

  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.TAVILY_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey,
    searchEndpoint: baseUrl.endsWith("/search")
      ? baseUrl
      : `${baseUrl}/search`,
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(Number(process.env.TAVILY_TIMEOUT_MS), DEFAULT_TIMEOUT_MS),
    ),
    searchDepth:
      options.searchDepth ?? parseDepth(process.env.TAVILY_SEARCH_DEPTH),
  };
}
