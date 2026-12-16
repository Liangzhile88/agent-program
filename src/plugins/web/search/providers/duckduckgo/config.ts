import { WebSearchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://html.duckduckgo.com";
const DEFAULT_TIMEOUT_MS = 20_000;

export interface DuckDuckGoSearchConfig {
  readonly searchUrl: string;
  readonly timeoutMs: number;
}

export interface DuckDuckGoSearchConfigOptions {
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
      `DuckDuckGo Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebSearchConfigurationError(
      `DuckDuckGo Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function searchUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);

  if (
    parsed.pathname === "/html" ||
    parsed.pathname === "/html/" ||
    parsed.pathname === "/lite" ||
    parsed.pathname === "/lite/"
  ) {
    return baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  }

  return `${baseUrl}/html/`;
}

export function loadDuckDuckGoSearchConfig(
  options: DuckDuckGoSearchConfigOptions = {},
): DuckDuckGoSearchConfig {
  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.DUCKDUCKGO_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    searchUrl: searchUrl(baseUrl),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.DUCKDUCKGO_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
