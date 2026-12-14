export type SearchEngineId =
  | "deepseek"
  | "serper"
  | "tavily"
  | "firecrawl";

export interface WebRuntimeConfig {
  readonly webSearch: boolean;
  readonly webFetch: boolean;
  readonly webSearchProvider: string;
  readonly webFetchProvider: string;
}

export interface SearchEngineStatus {
  readonly id: SearchEngineId;
  readonly label: string;
  readonly configured: boolean;
  readonly capabilities: readonly string[];
}

export interface WebRuntimeStatus {
  readonly searchEnabled: boolean;
  readonly fetchEnabled: boolean;
  readonly searchMode: string;
  readonly fetchMode: string;
  readonly engines: readonly SearchEngineStatus[];
  readonly configuredEngineCount: number;
  readonly tools: readonly string[];
}

function hasValue(value: string | undefined): boolean {
  return value !== undefined && value.trim().length > 0;
}

export function inspectWebRuntime(
  config: WebRuntimeConfig,
  env: NodeJS.ProcessEnv = process.env,
): WebRuntimeStatus {
  const deepSeekConfigured = [
    env.DEEPSEEK_SEARCH_API_KEY,
    env.DEEPSEEK_API_KEY,
    env.LLM_API_KEY,
  ].some(hasValue);
  const serperConfigured = hasValue(env.SERPER_API_KEY);
  const tavilyConfigured = hasValue(env.TAVILY_API_KEY);
  const firecrawlConfigured = hasValue(env.FIRECRAWL_API_KEY);
  const engines: SearchEngineStatus[] = [
    {
      id: "deepseek",
      label: "DeepSeek",
      configured: deepSeekConfigured,
      capabilities: ["SEARCH", "FETCH"],
    },
    {
      id: "serper",
      label: "Serper",
      configured: serperConfigured,
      capabilities: ["SEARCH", "IMAGES"],
    },
    {
      id: "tavily",
      label: "Tavily",
      configured: tavilyConfigured,
      capabilities: ["SEARCH", "FETCH", "IMAGES"],
    },
    {
      id: "firecrawl",
      label: "Firecrawl",
      configured: firecrawlConfigured,
      capabilities: ["SEARCH", "FETCH"],
    },
  ];
  const imageSearchEnabled =
    config.webSearch && (serperConfigured || tavilyConfigured);
  const tools = [
    ...(config.webSearch ? ["web-search"] : []),
    ...(config.webFetch ? ["web-fetch"] : []),
    ...(config.webSearch || config.webFetch ? ["web-assets"] : []),
    ...(imageSearchEnabled ? ["web-image-search"] : []),
  ];

  return {
    searchEnabled: config.webSearch,
    fetchEnabled: config.webFetch,
    searchMode: config.webSearchProvider.trim().toUpperCase(),
    fetchMode: config.webFetchProvider.trim().toUpperCase(),
    engines,
    configuredEngineCount: engines.filter((engine) => engine.configured).length,
    tools,
  };
}
