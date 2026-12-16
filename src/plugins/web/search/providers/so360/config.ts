import { WebSearchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://www.so.com";
const DEFAULT_TIMEOUT_MS = 20_000;

export interface So360SearchConfig {
  readonly searchUrl: string;
  readonly timeoutMs: number;
}

export interface So360SearchConfigOptions {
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
      `360 搜索 Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebSearchConfigurationError(
      `360 搜索 Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

function searchUrl(baseUrl: string): string {
  const parsed = new URL(baseUrl);

  if (parsed.pathname === "/s" || parsed.pathname === "/s/") {
    return parsed.pathname === "/s/" ? `${parsed.origin}/s` : baseUrl;
  }

  return `${baseUrl}/s`;
}

export function loadSo360SearchConfig(
  options: So360SearchConfigOptions = {},
): So360SearchConfig {
  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.SO360_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    searchUrl: searchUrl(baseUrl),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.SO360_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
