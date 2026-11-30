import { parseAppConfig, type AppConfig } from "../config.js";
import { loadLayeredConfig, type LoadConfigOptions } from "./loader.js";
import type {
  ConfigFileInfo,
  ConfigSourceName,
} from "./types.js";

export interface ResolvedAppConfig {
  readonly config: AppConfig;
  readonly sources: Readonly<Record<string, ConfigSourceName>>;
  readonly files: readonly ConfigFileInfo[];
}

function markCliSources(
  args: readonly string[],
  sources: Record<string, ConfigSourceName>,
): void {
  for (const argument of args) {
    if (argument === "--provider") sources["llm.provider"] = "cli";
    if (argument === "--model") sources["llm.model"] = "cli";
    if (argument === "--system") sources["llm.systemPrompt"] = "cli";
    if (argument === "--temperature") sources["llm.temperature"] = "cli";
    if (argument === "--max-tokens") sources["llm.maxOutputTokens"] = "cli";
    if (argument === "--web-search" || argument === "--no-web-search") {
      sources["webSearch.enabled"] = "cli";
    }
    if (argument === "--web-fetch" || argument === "--no-web-fetch") {
      sources["webFetch.enabled"] = "cli";
    }
  }
}

export function resolveAppConfig(
  argv: readonly string[],
  options: LoadConfigOptions & {
    readonly colorSupported?: boolean;
  } = {},
): ResolvedAppConfig {
  const loaded = loadLayeredConfig(argv, options);
  const sources = { ...loaded.sources };
  markCliSources(loaded.args, sources);
  return {
    config: parseAppConfig(
      loaded.args,
      options.env ?? process.env,
      options.colorSupported ?? process.stdout.isTTY === true,
      loaded.fileConfig,
    ),
    sources,
    files: loaded.files,
  };
}
