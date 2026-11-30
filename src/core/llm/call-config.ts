import { resolveLlmApiKey } from "./api-key.js";
import { LlmConfigurationError } from "./error.js";

const DEFAULT_TIMEOUT_MS = 60_000;

export interface LlmCallConfig {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly timeoutMs: number;
}

export interface LoadLlmCallConfigOptions {
  readonly apiKey?: string;
  readonly baseUrl?: string;
  readonly model?: string;
  readonly timeoutMs?: number;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isInteger(value) && value > 0
    ? value
    : fallback;
}

function validUrl(value: string): string {
  let url: URL;

  try {
    url = new URL(value);
  } catch (error) {
    throw new LlmConfigurationError(`LLM_BASE_URL 无效：${value}`, {
      cause: error,
    });
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new LlmConfigurationError(
      `LLM_BASE_URL 必须使用 http 或 https：${value}`,
    );
  }

  return url.href.replace(/\/$/u, "");
}

function requiredSetting(
  value: string | undefined,
  name: string,
): string {
  const normalized = value?.trim();

  if (normalized === undefined || normalized.length === 0) {
    throw new LlmConfigurationError(`缺少 ${name}。`);
  }

  return normalized;
}

export function loadLlmCallConfig(
  options: LoadLlmCallConfigOptions = {},
): LlmCallConfig {
  return {
    apiKey: resolveLlmApiKey(options.apiKey),
    baseUrl: validUrl(
      requiredSetting(
        options.baseUrl ?? process.env.LLM_BASE_URL,
        "LLM_BASE_URL",
      ),
    ),
    model: requiredSetting(options.model ?? process.env.LLM_MODEL, "LLM_MODEL"),
    timeoutMs: positiveInteger(
      options.timeoutMs,
      positiveInteger(Number(process.env.LLM_TIMEOUT_MS), DEFAULT_TIMEOUT_MS),
    ),
  };
}
