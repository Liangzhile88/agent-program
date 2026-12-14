import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { ProviderName } from "./config.js";

export interface AppConfigFile {
  readonly provider?: ProviderName;
  readonly model?: string;
  readonly systemPrompt?: string;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
  readonly webSearch?: boolean;
  readonly webFetch?: boolean;
  readonly color?: boolean;
  readonly allowedDomains?: readonly string[];
  readonly blockedDomains?: readonly string[];
  readonly webSearchProvider?: string;
  readonly webSearchFallbackProviders?: readonly string[];
  readonly webSearchDefaultLimit?: number;
  readonly webSearchMaxLimit?: number;
  readonly webFetchProvider?: string;
  readonly webFetchFallbackProviders?: readonly string[];
  readonly webFetchMaxChars?: number;
  readonly maxSources?: number;
  readonly maxCandidateUrls?: number;
  readonly maxToolCalls?: number;
  readonly maxSteps?: number;
  readonly maxTokens?: number;
  readonly finalizationReserveTokens?: number;
}

export interface LoadedAppConfig {
  readonly args: readonly string[];
  readonly config: AppConfigFile;
}

function asProvider(value: unknown): ProviderName | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === "deepseek" || value === "seed") {
    return value;
  }

  throw new Error("配置文件中的 provider 必须是 deepseek 或 seed。");
}

function asString(value: unknown, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`配置文件中的 ${field} 必须是字符串。`);
  }

  return value;
}

function asNumber(value: unknown, field: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`配置文件中的 ${field} 必须是数字。`);
  }

  return value;
}

function parseConfigFile(path: string): AppConfigFile {
  let parsed: unknown;

  try {
    parsed = JSON.parse(readFileSync(resolve(path), "utf8"));
  } catch (error) {
    throw new Error(`无法读取配置文件：${path}`, { cause: error });
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("配置文件根节点必须是 JSON 对象。");
  }

  const value = parsed as Record<string, unknown>;
  const provider = asProvider(value.provider);
  const model = asString(value.model, "model");
  const systemPrompt = asString(value.systemPrompt, "systemPrompt");
  const temperature = asNumber(value.temperature, "temperature");
  const maxOutputTokens = asNumber(
    value.maxOutputTokens,
    "maxOutputTokens",
  );

  if (
    value.webSearch !== undefined &&
    typeof value.webSearch !== "boolean"
  ) {
    throw new Error("配置文件中的 webSearch 必须是布尔值。");
  }

  if (
    value.webFetch !== undefined &&
    typeof value.webFetch !== "boolean"
  ) {
    throw new Error("配置文件中的 webFetch 必须是布尔值。");
  }

  return {
    ...(provider === undefined ? {} : { provider }),
    ...(model === undefined ? {} : { model }),
    ...(systemPrompt === undefined ? {} : { systemPrompt }),
    ...(temperature === undefined ? {} : { temperature }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
    ...(value.webSearch === undefined ? {} : { webSearch: value.webSearch }),
    ...(value.webFetch === undefined ? {} : { webFetch: value.webFetch }),
  };
}

export function loadAppConfigFile(argv: readonly string[]): LoadedAppConfig {
  const args: string[] = [];
  let configPath: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === undefined) {
      continue;
    }

    if (argument === "--config") {
      const value = argv[index + 1];

      if (value === undefined) {
        throw new Error("--config 缺少文件路径。");
      }

      configPath = value;
      index += 1;
      continue;
    }

    if (argument.startsWith("--config=")) {
      configPath = argument.slice("--config=".length);

      if (configPath.length === 0) {
        throw new Error("--config 缺少文件路径。");
      }

      continue;
    }

    args.push(argument);
  }

  return {
    args,
    config:
      configPath === undefined ? {} : parseConfigFile(configPath),
  };
}
