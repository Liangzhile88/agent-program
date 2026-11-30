import type { AgentTool } from "../core/tools/index.js";
import { createResearchScope } from "../core/scope/index.js";
import {
  createAdaptiveSearchProvider,
  createAdaptiveFetchProvider,
  createDefaultDeepSeekFetchProvider,
  createDefaultDeepSeekSearchProvider,
  createDefaultSerperSearchProvider,
  createDefaultTavilyFetchProvider,
  createDefaultTavilySearchProvider,
  createSerperImageProvider,
  createTavilyImageProvider,
  createWebAssetsTool,
  createWebImageSearchTool,
  createWebFetchTool,
  createWebSearchTool,
  FetchProviderRegistry,
  SearchProviderRegistry,
  type FetchProvider,
  type ImageSearchProvider,
  type SearchProvider,
} from "../plugins/web/index.js";
import type { AppConfig } from "./config.js";

export function createConfiguredTools(config: AppConfig): AgentTool[] {
  if (!config.webSearch && !config.webFetch) {
    return [];
  }

  const scope = createResearchScope({
    allowedDomains: config.allowedDomains,
    blockedDomains: config.blockedDomains,
  });
  const tools: AgentTool[] = [];

  if (config.webSearch) {
    const available: SearchProvider[] = [];
    const providerName = config.webSearchProvider;

    if (
      providerName === "deepseek" ||
      (providerName === "auto" &&
        Boolean(
          process.env.DEEPSEEK_SEARCH_API_KEY ||
            process.env.DEEPSEEK_API_KEY ||
            process.env.LLM_API_KEY,
        ))
    ) {
      available.push(createDefaultDeepSeekSearchProvider());
    }

    if (
      providerName === "serper" ||
      (providerName === "auto" && Boolean(process.env.SERPER_API_KEY))
    ) {
      available.push(createDefaultSerperSearchProvider());
    }

    if (
      providerName === "tavily" ||
      (providerName === "auto" && Boolean(process.env.TAVILY_API_KEY))
    ) {
      available.push(createDefaultTavilySearchProvider());
    }

    if (available.length === 0) {
      throw new Error(
        `没有可用的 web-search Provider：${providerName}`,
      );
    }

    const searchProvider =
      providerName === "auto"
        ? createAdaptiveSearchProvider({ providers: available })
        : available[0];

    if (searchProvider === undefined) {
      throw new Error("web-search Provider 初始化失败。");
    }

    const registry = new SearchProviderRegistry([
      searchProvider,
    ]);
    tools.push(
      createWebSearchTool({
        registry,
        scope,
        defaultLimit: config.webSearchDefaultLimit,
        maxLimit: config.webSearchMaxLimit,
      }),
    );

    const imageProviders: ImageSearchProvider[] = [];
    if (process.env.SERPER_API_KEY) {
      imageProviders.push(createSerperImageProvider());
    }
    if (process.env.TAVILY_API_KEY) {
      imageProviders.push(createTavilyImageProvider());
    }
    if (imageProviders.length > 0) {
      tools.push(createWebImageSearchTool(imageProviders));
    }
  }

  if (config.webFetch) {
    const available: FetchProvider[] = [];
    const providerName = config.webFetchProvider;

    if (
      providerName === "deepseek" ||
      (providerName === "auto" &&
        Boolean(
          process.env.DEEPSEEK_FETCH_API_KEY ||
            process.env.DEEPSEEK_SEARCH_API_KEY ||
            process.env.DEEPSEEK_API_KEY ||
            process.env.LLM_API_KEY,
        ))
    ) {
      available.push(createDefaultDeepSeekFetchProvider());
    }

    if (
      providerName === "tavily" ||
      (providerName === "auto" && Boolean(process.env.TAVILY_API_KEY))
    ) {
      available.push(createDefaultTavilyFetchProvider());
    }

    if (available.length === 0) {
      throw new Error(`没有可用的 web-fetch Provider：${providerName}`);
    }

    const fetchProvider =
      providerName === "auto"
        ? createAdaptiveFetchProvider({ providers: available })
        : available[0];

    if (fetchProvider === undefined) {
      throw new Error("web-fetch Provider 初始化失败。");
    }

    const registry = new FetchProviderRegistry([fetchProvider]);
    tools.push(
      createWebFetchTool({
        registry,
        scope,
        defaultMaxChars: config.webFetchMaxChars,
      }),
    );
  }

  if (config.webSearch || config.webFetch) {
    tools.push(
      createWebAssetsTool({
        scope,
      }),
    );
  }

  return tools;
}
