import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import type { AppConfigFile } from "../config-file.js";
import { mergeConfigLayer } from "./merge.js";
import type {
  ConfigFileInfo,
  ConfigSourceName,
  DshConfigDocument,
  LoadedLayeredConfig,
} from "./types.js";
import { normalizeConfigDocument } from "./validate.js";

export interface LoadConfigOptions {
  readonly cwd?: string;
  readonly home?: string;
  readonly env?: NodeJS.ProcessEnv;
}

function parseBoolean(value: string | undefined): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === "1" || value === "true") {
    return true;
  }

  if (value === "0" || value === "false") {
    return false;
  }

  throw new Error("布尔环境变量必须是 true、false、1 或 0。");
}

function parseDomainList(value: string | undefined): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }

  return value
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain.length > 0);
}

function extractExplicitConfig(argv: readonly string[]): {
  readonly args: readonly string[];
  readonly path: string | undefined;
} {
  const args: string[] = [];
  let path: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--config") {
      const value = argv[index + 1];

      if (value === undefined) {
        throw new Error("--config 缺少文件路径。");
      }

      path = value;
      index += 1;
      continue;
    }

    if (argument?.startsWith("--config=")) {
      path = argument.slice("--config=".length);

      if (path.length === 0) {
        throw new Error("--config 缺少文件路径。");
      }

      continue;
    }

    if (argument !== undefined) {
      args.push(argument);
    }
  }

  return { args, path };
}

function readConfig(path: string): DshConfigDocument {
  let parsed: unknown;

  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`无法读取或解析配置：${path}`, { cause: error });
  }

  return normalizeConfigDocument(parsed);
}

function environmentDocument(env: NodeJS.ProcessEnv): DshConfigDocument {
  const provider =
    env.CHAT_PROVIDER === "seed" || env.CHAT_PROVIDER === "deepseek"
      ? env.CHAT_PROVIDER
      : undefined;
  const model =
    provider === "seed"
      ? env.DOUBAO_MODEL
      : provider === "deepseek"
        ? env.DEEPSEEK_MODEL
        : undefined;
  const allowedDomains = parseDomainList(
    env.WEB_SEARCH_ALLOWED_DOMAINS,
  );
  const blockedDomains = parseDomainList(
    env.WEB_SEARCH_BLOCKED_DOMAINS,
  );

  return {
    version: 1,
    llm: {
      ...(provider === undefined ? {} : { provider }),
      ...(model === undefined ? {} : { model }),
      ...(env.CHAT_SYSTEM_PROMPT === undefined
        ? {}
        : { systemPrompt: env.CHAT_SYSTEM_PROMPT }),
    },
    webSearch: {
      ...(parseBoolean(env.WEB_SEARCH_ENABLED) === undefined
        ? {}
        : { enabled: Boolean(parseBoolean(env.WEB_SEARCH_ENABLED)) }),
    },
    webFetch: {
      ...(parseBoolean(env.WEB_FETCH_ENABLED) === undefined
        ? {}
        : { enabled: Boolean(parseBoolean(env.WEB_FETCH_ENABLED)) }),
    },
    scope: {
      ...(allowedDomains === undefined ? {} : { allowedDomains }),
      ...(blockedDomains === undefined ? {} : { blockedDomains }),
    },
  };
}

function flattenConfig(document: DshConfigDocument): AppConfigFile {
  return {
    ...(document.llm?.provider === undefined
      ? {}
      : { provider: document.llm.provider }),
    ...(document.llm?.model === undefined
      ? {}
      : { model: document.llm.model }),
    ...(document.llm?.systemPrompt === undefined
      ? {}
      : { systemPrompt: document.llm.systemPrompt }),
    ...(document.llm?.temperature === undefined
      ? {}
      : { temperature: document.llm.temperature }),
    ...(document.llm?.maxOutputTokens === undefined
      ? {}
      : { maxOutputTokens: document.llm.maxOutputTokens }),
    ...(document.webSearch?.enabled === undefined
      ? {}
      : { webSearch: document.webSearch.enabled }),
    ...(document.webSearch?.provider === undefined
      ? {}
      : { webSearchProvider: document.webSearch.provider }),
    ...(document.webSearch?.fallbackProviders === undefined
      ? {}
      : {
          webSearchFallbackProviders:
            document.webSearch.fallbackProviders,
        }),
    ...(document.webSearch?.defaultLimit === undefined
      ? {}
      : { webSearchDefaultLimit: document.webSearch.defaultLimit }),
    ...(document.webSearch?.maxLimit === undefined
      ? {}
      : { webSearchMaxLimit: document.webSearch.maxLimit }),
    ...(document.webFetch?.enabled === undefined
      ? {}
      : { webFetch: document.webFetch.enabled }),
    ...(document.webFetch?.provider === undefined
      ? {}
      : { webFetchProvider: document.webFetch.provider }),
    ...(document.webFetch?.fallbackProviders === undefined
      ? {}
      : {
          webFetchFallbackProviders:
            document.webFetch.fallbackProviders,
        }),
    ...(document.webFetch?.maxChars === undefined
      ? {}
      : { webFetchMaxChars: document.webFetch.maxChars }),
    ...(document.scope?.allowedDomains === undefined
      ? {}
      : { allowedDomains: document.scope.allowedDomains }),
    ...(document.scope?.blockedDomains === undefined
      ? {}
      : { blockedDomains: document.scope.blockedDomains }),
    ...(document.scope?.maxSources === undefined
      ? {}
      : { maxSources: document.scope.maxSources }),
    ...(document.scope?.maxCandidateUrls === undefined
      ? {}
      : { maxCandidateUrls: document.scope.maxCandidateUrls }),
    ...(document.scope?.maxToolCalls === undefined
      ? {}
      : { maxToolCalls: document.scope.maxToolCalls }),
    ...(document.scope?.maxSteps === undefined
      ? {}
      : { maxSteps: document.scope.maxSteps }),
    ...(document.scope?.maxTokens === undefined
      ? {}
      : { maxTokens: document.scope.maxTokens }),
    ...(document.scope?.finalizationReserveTokens === undefined
      ? {}
      : {
          finalizationReserveTokens:
            document.scope.finalizationReserveTokens,
        }),
    ...(document.output?.color === undefined
      ? {}
      : { color: document.output.color }),
  };
}

function applyFile(
  target: DshConfigDocument,
  path: string,
  source: ConfigSourceName,
  sources: Record<string, ConfigSourceName>,
): DshConfigDocument {
  return existsSync(path)
    ? mergeConfigLayer(target, readConfig(path), source, sources)
    : target;
}

export function discoverConfigFiles(
  options: LoadConfigOptions = {},
): ConfigFileInfo[] {
  const cwd = resolve(options.cwd ?? process.cwd());
  const home = resolve(options.home ?? homedir());
  const userPath = join(home, ".dsh", "config.json");
  const projectPath = join(cwd, ".dsh", "config.json");
  const legacyPath = join(cwd, "dsh.config.json");

  return [
    { source: "user", path: userPath, exists: existsSync(userPath) },
    {
      source: "project",
      path: projectPath,
      exists: existsSync(projectPath),
    },
    {
      source: "legacy",
      path: legacyPath,
      exists: existsSync(legacyPath),
    },
  ];
}

export function loadLayeredConfig(
  argv: readonly string[],
  options: LoadConfigOptions = {},
): LoadedLayeredConfig {
  const cwd = resolve(options.cwd ?? process.cwd());
  const home = resolve(options.home ?? homedir());
  const env = options.env ?? process.env;
  const explicit = extractExplicitConfig(argv);
  const userPath = join(home, ".dsh", "config.json");
  const projectPath = join(cwd, ".dsh", "config.json");
  const legacyPath = join(cwd, "dsh.config.json");
  const explicitPath =
    explicit.path === undefined ? undefined : resolve(cwd, explicit.path);
  const sources: Record<string, ConfigSourceName> = {};
  let document: DshConfigDocument = {};

  document = applyFile(document, userPath, "user", sources);
  document = mergeConfigLayer(
    document,
    environmentDocument(env),
    "environment",
    sources,
  );
  document = applyFile(document, legacyPath, "legacy", sources);
  document = applyFile(document, projectPath, "project", sources);

  if (explicitPath !== undefined) {
    document = applyFile(document, explicitPath, "explicit", sources);

    if (!existsSync(explicitPath)) {
      throw new Error(`--config 文件不存在：${explicitPath}`);
    }
  }

  const files: ConfigFileInfo[] = [
    { source: "user", path: userPath, exists: existsSync(userPath) },
    {
      source: "project",
      path: projectPath,
      exists: existsSync(projectPath),
    },
    {
      source: "legacy",
      path: legacyPath,
      exists: existsSync(legacyPath),
    },
    ...(explicitPath === undefined
      ? []
      : [
          {
            source: "explicit" as const,
            path: explicitPath,
            exists: true,
          },
        ]),
  ];

  return {
    args: explicit.args,
    fileConfig: flattenConfig(document),
    sources,
    files,
  };
}
