import { WebFetchConfigurationError } from "../../../shared/errors.js";

const DEFAULT_BASE_URL = "https://r.jina.ai";
const DEFAULT_TIMEOUT_MS = 30_000;

export interface JinaFetchConfig {
  readonly apiKey: string | undefined;
  readonly baseUrl: string;
  readonly timeoutMs: number;
}

export interface JinaFetchConfigOptions {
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
      `Jina Reader Base URL 无效：${value}`,
      { cause: error },
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new WebFetchConfigurationError(
      `Jina Reader Base URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/+$/u, "");
}

export function loadJinaFetchConfig(
  options: JinaFetchConfigOptions = {},
): JinaFetchConfig {
  const rawKey = (options.apiKey ?? process.env.JINA_API_KEY)?.trim();
  const baseUrl = normalizeBaseUrl(
    options.baseUrl?.trim() ||
      process.env.JINA_BASE_URL?.trim() ||
      DEFAULT_BASE_URL,
  );

  return {
    apiKey: rawKey === undefined || rawKey.length === 0 ? undefined : rawKey,
    baseUrl,
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(
        Number(process.env.JINA_TIMEOUT_MS),
        DEFAULT_TIMEOUT_MS,
      ),
    ),
  };
}
