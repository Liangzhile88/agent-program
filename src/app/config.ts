import type { AppConfigFile } from "./config-file.js";
import { DEFAULT_SYSTEM_PROMPT } from "./prompt.js";

export type ProviderName = "deepseek" | "seed";

export interface AppConfig {
  readonly mode: "help" | "interactive" | "once";
  readonly prompt?: string;
  readonly provider: ProviderName;
  readonly model?: string;
  readonly systemPrompt: string;
  readonly temperature: number;
  readonly maxOutputTokens?: number;
  readonly color: boolean;
  readonly webSearch: boolean;
  readonly webFetch: boolean;
  readonly webSearchProvider: string;
  readonly webSearchFallbackProviders: readonly string[];
  readonly webSearchDefaultLimit: number;
  readonly webSearchMaxLimit: number;
  readonly webFetchProvider: string;
  readonly webFetchFallbackProviders: readonly string[];
  readonly webFetchMaxChars: number;
  readonly allowedDomains: readonly string[];
  readonly blockedDomains: readonly string[];
  readonly maxSources: number;
  readonly maxCandidateUrls: number;
  readonly maxToolCalls: number;
  readonly maxSteps: number;
  readonly maxTokens: number;
  readonly finalizationReserveTokens: number;
}
export interface ProviderRuntimeConfig {
  readonly provider: ProviderName;
  readonly model?: string;
}

function validateTemperature(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 2) {
    throw new Error("temperature 必须是 0 到 2 之间的数字。");
  }

  return value;
}

function validateMaxOutputTokens(value: number): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("maxOutputTokens 必须是正整数。");
  }

  return value;
}

export const CLI_HELP = `dsh 终端研究助手

用法：
  dsh
  dsh prompt "任务内容"
  dsh prompt "整理官方公告" > report.md
  dsh --help
  dsh --config /path/config.json

开发期等价入口：
  npm run dsh -- prompt "任务内容"

参数：
  --provider <deepseek|seed>  选择模型提供方，默认 deepseek
  --model <name>              覆盖模型名称或推理接入点
  --system <prompt>           覆盖系统提示词
  --temperature <0-2>         采样温度，默认 0.4
  --max-tokens <number>       限制最大输出 token
  --web-search                启用 web-search 工具
  --no-web-search             禁用 web-search 工具
  --web-fetch                 启用 web-fetch 工具
  --no-web-fetch              禁用 web-fetch 工具
  --config <path>             指定 JSON 配置文件
  --interactive               即使提供文本也进入交互模式
  --no-color                  禁用 ANSI 颜色
  --help                      显示帮助

交互命令：
  /help  /clear  /provider  /model  /system  /web-search  /web-fetch  /status  /quit

配置命令：
  dsh config path
  dsh config validate
  dsh config show
  dsh config show --sources`;

function takeValue(args: readonly string[], index: number, flag: string): string {
  const value = args[index + 1];

  if (value === undefined || value.startsWith("--")) {
    throw new Error(`${flag} 缺少参数值。`);
  }

  return value;
}

function parseProvider(value: string): ProviderName {
  const normalized = value.trim().toLowerCase();

  if (normalized === "deepseek" || normalized === "seed") {
    return normalized;
  }

  throw new Error(`未知 provider：${value}，可选 deepseek 或 seed。`);
}

function parseTemperature(value: string): number {
  return validateTemperature(Number(value));
}

function parsePositiveInteger(value: string, flag: string): number {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} 必须是正整数。`);
  }

  return parsed;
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

  throw new Error("WEB_SEARCH_ENABLED 必须是 true、false、1 或 0。");
}

function parseDomainList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain.length > 0);
}

const SEARCH_BACKENDS = [
  "deepseek",
  "serper",
  "tavily",
  "firecrawl",
  "duckduckgo",
  "360",
] as const;
const SEARCH_PROVIDER_NAMES = [...SEARCH_BACKENDS, "auto"] as const;
const FETCH_BACKENDS = [
  "deepseek",
  "tavily",
  "firecrawl",
  "jina",
  "direct",
] as const;
const FETCH_PROVIDER_NAMES = [...FETCH_BACKENDS, "auto"] as const;

function parseConfiguredProvider(
  value: string,
  field: string,
  allowed: readonly string[],
): string {
  const normalized = value.trim().toLowerCase();

  if (!allowed.includes(normalized)) {
    throw new Error(
      `${field} 必须是 ${allowed.join("、")} 之一。`,
    );
  }

  return normalized;
}

function parseFallbackProviders(
  values: readonly string[] | undefined,
  field: string,
  allowed: readonly string[],
  primary: string,
): string[] {
  if (values === undefined) {
    return [];
  }

  if (primary === "auto" && values.length > 0) {
    throw new Error(
      `${field} 不能在 provider 为 auto 时配置。`,
    );
  }

  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const name = parseConfiguredProvider(value, field, allowed);

    if (name === primary || seen.has(name)) {
      continue;
    }

    seen.add(name);
    result.push(name);
  }

  return result;
}

export function parseAppConfig(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
  colorSupported = process.stdout.isTTY === true,
  fileConfig: AppConfigFile = {},
): AppConfig {
  let provider = parseProvider(
    fileConfig.provider ?? env.CHAT_PROVIDER?.trim() ?? "deepseek",
  );
  let model = fileConfig.model?.trim() || undefined;
  let systemPrompt =
    fileConfig.systemPrompt?.trim() ||
    env.CHAT_SYSTEM_PROMPT?.trim() ||
    DEFAULT_SYSTEM_PROMPT;
  let temperature = validateTemperature(fileConfig.temperature ?? 0.4);
  let maxOutputTokens =
    fileConfig.maxOutputTokens === undefined
      ? undefined
      : validateMaxOutputTokens(fileConfig.maxOutputTokens);
  let webSearch =
    fileConfig.webSearch ??
    parseBoolean(env.WEB_SEARCH_ENABLED) ??
    Boolean(
      env.DEEPSEEK_SEARCH_API_KEY?.trim() ||
        env.DEEPSEEK_API_KEY?.trim(),
    );
  let webFetch =
    fileConfig.webFetch ?? parseBoolean(env.WEB_FETCH_ENABLED);
  const webSearchProvider = parseConfiguredProvider(
    fileConfig.webSearchProvider?.trim() || "deepseek",
    "webSearch.provider",
    SEARCH_PROVIDER_NAMES,
  );
  const webSearchFallbackProviders = parseFallbackProviders(
    fileConfig.webSearchFallbackProviders,
    "webSearch.fallbackProviders",
    SEARCH_BACKENDS,
    webSearchProvider,
  );
  const webFetchProvider = parseConfiguredProvider(
    fileConfig.webFetchProvider?.trim() || "deepseek",
    "webFetch.provider",
    FETCH_PROVIDER_NAMES,
  );
  const webFetchFallbackProviders = parseFallbackProviders(
    fileConfig.webFetchFallbackProviders,
    "webFetch.fallbackProviders",
    FETCH_BACKENDS,
    webFetchProvider,
  );
  const webSearchDefaultLimit = validateMaxOutputTokens(
    fileConfig.webSearchDefaultLimit ?? 5,
  );
  const webSearchMaxLimit = validateMaxOutputTokens(
    fileConfig.webSearchMaxLimit ?? 50,
  );
  const webFetchMaxChars = validateMaxOutputTokens(
    fileConfig.webFetchMaxChars ?? 12_000,
  );
  const maxSources = validateMaxOutputTokens(fileConfig.maxSources ?? 20);
  const maxCandidateUrls = validateMaxOutputTokens(
    fileConfig.maxCandidateUrls ?? 80,
  );
  const maxToolCalls = validateMaxOutputTokens(
    fileConfig.maxToolCalls ?? 40,
  );
  const maxSteps = validateMaxOutputTokens(fileConfig.maxSteps ?? 14);
  const maxTokens = validateMaxOutputTokens(fileConfig.maxTokens ?? 500_000);
  const finalizationReserveTokens = validateMaxOutputTokens(
    fileConfig.finalizationReserveTokens ?? 50_000,
  );

  if (webSearchDefaultLimit > webSearchMaxLimit) {
    throw new Error(
      "webSearch.defaultLimit 不能大于 webSearch.maxLimit。",
    );
  }

  if (webFetchMaxChars > 50_000) {
    throw new Error("webFetch.maxChars 不能超过 50000。");
  }

  if (finalizationReserveTokens >= maxTokens) {
    throw new Error("finalizationReserveTokens 必须小于 maxTokens。");
  }
  let forceInteractive = false;
  let noColor = false;
  let help = false;
  const promptParts: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === undefined) {
      continue;
    }

    if (argument === "--") {
      promptParts.push(...argv.slice(index + 1));
      break;
    }

    if (argument === "--help" || argument === "-h") {
      help = true;
      continue;
    }

    if (argument === "--interactive") {
      forceInteractive = true;
      continue;
    }

    if (argument === "--no-color") {
      noColor = true;
      continue;
    }

    if (argument === "--web-search") {
      webSearch = true;
      continue;
    }

    if (argument === "--no-web-search") {
      webSearch = false;
      continue;
    }

    if (argument === "--web-fetch") {
      webFetch = true;
      continue;
    }

    if (argument === "--no-web-fetch") {
      webFetch = false;
      continue;
    }

    if (argument === "--provider") {
      provider = parseProvider(takeValue(argv, index, argument));
      index += 1;
      continue;
    }

    if (argument === "--model") {
      model = takeValue(argv, index, argument);
      index += 1;
      continue;
    }

    if (argument === "--system") {
      systemPrompt = takeValue(argv, index, argument);
      index += 1;
      continue;
    }

    if (argument === "--temperature") {
      temperature = parseTemperature(takeValue(argv, index, argument));
      index += 1;
      continue;
    }

    if (argument === "--max-tokens") {
      maxOutputTokens = parsePositiveInteger(
        takeValue(argv, index, argument),
        argument,
      );
      index += 1;
      continue;
    }

    if (argument.startsWith("-")) {
      throw new Error(`未知参数：${argument}`);
    }

    promptParts.push(argument);
  }

  const [command, ...commandPromptParts] = promptParts;
  let prompt =
    command === "prompt"
      ? commandPromptParts.join(" ").trim() || undefined
      : promptParts.join(" ").trim() || undefined;
  let commandInteractive = false;

  if (command === "chat") {
    prompt = undefined;
    commandInteractive = true;
  } else if (command === "prompt" && prompt === undefined) {
    throw new Error('prompt 命令需要任务内容，例如：dsh prompt "整理官方公告"');
  }

  const mode = help
    ? "help"
    : prompt !== undefined && !forceInteractive && !commandInteractive
      ? "once"
      : "interactive";
  const color =
    !noColor &&
    (fileConfig.color ?? true) &&
    colorSupported &&
    env.NO_COLOR === undefined &&
    env.CLICOLOR !== "0" &&
    env.TERM !== "dumb";
  webFetch ??= webSearch;

  return {
    mode,
    provider,
    systemPrompt,
    temperature,
    color,
    webSearch,
    webFetch,
    webSearchProvider,
    webSearchFallbackProviders,
    webSearchDefaultLimit,
    webSearchMaxLimit,
    webFetchProvider,
    webFetchFallbackProviders,
    webFetchMaxChars,
    allowedDomains:
      fileConfig.allowedDomains ??
      parseDomainList(env.WEB_SEARCH_ALLOWED_DOMAINS),
    blockedDomains:
      fileConfig.blockedDomains ??
      parseDomainList(env.WEB_SEARCH_BLOCKED_DOMAINS),
    maxSources,
    maxCandidateUrls,
    maxToolCalls,
    maxSteps,
    maxTokens,
    finalizationReserveTokens,
    ...(prompt === undefined ? {} : { prompt }),
    ...(model === undefined ? {} : { model }),
    ...(maxOutputTokens === undefined ? {} : { maxOutputTokens }),
  };
}
