import type { AppConfigFile } from "../config-file.js";

export interface DshLlmConfig {
  readonly provider?: "deepseek" | "seed";
  readonly model?: string;
  readonly systemPrompt?: string;
  readonly temperature?: number;
  readonly maxOutputTokens?: number;
}

export interface DshWebSearchConfig {
  readonly enabled?: boolean;
  readonly provider?: string;
  readonly fallbackProviders?: readonly string[];
  readonly defaultLimit?: number;
  readonly maxLimit?: number;
}

export interface DshWebFetchConfig {
  readonly enabled?: boolean;
  readonly provider?: string;
  readonly fallbackProviders?: readonly string[];
  readonly maxChars?: number;
}

export interface DshScopeConfig {
  readonly allowedDomains?: readonly string[];
  readonly blockedDomains?: readonly string[];
  readonly maxSources?: number;
  readonly maxCandidateUrls?: number;
  readonly maxToolCalls?: number;
  readonly maxSteps?: number;
  readonly maxTokens?: number;
  readonly finalizationReserveTokens?: number;
}

export interface DshOutputConfig {
  readonly color?: boolean;
}

export interface DshConfigDocument {
  readonly version?: number;
  readonly llm?: DshLlmConfig;
  readonly webSearch?: DshWebSearchConfig;
  readonly webFetch?: DshWebFetchConfig;
  readonly scope?: DshScopeConfig;
  readonly output?: DshOutputConfig;
}

export type ConfigSourceName =
  | "default"
  | "user"
  | "environment"
  | "legacy"
  | "project"
  | "explicit"
  | "cli";

export interface ConfigFileInfo {
  readonly source: ConfigSourceName;
  readonly path: string;
  readonly exists: boolean;
}

export interface LoadedLayeredConfig {
  readonly args: readonly string[];
  readonly fileConfig: AppConfigFile;
  readonly sources: Readonly<Record<string, ConfigSourceName>>;
  readonly files: readonly ConfigFileInfo[];
}
