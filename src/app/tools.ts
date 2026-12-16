import type { AgentTool } from "../core/tools/index.js";
import { createResearchScope } from "../core/scope/index.js";
import {
  createAdaptiveSearchProvider,
  createAdaptiveFetchProvider,
  createDefaultDeepSeekFetchProvider,
  createDefaultDeepSeekSearchProvider,
  createDefaultDuckDuckGoSearchProvider,
  createDefaultFirecrawlFetchProvider,
  createDefaultDirectFetchProvider,
  createDefaultJinaFetchProvider,
  createDefaultFirecrawlSearchProvider,
  createDefaultSerperSearchProvider,
  createDefaultSo360SearchProvider,
  createDefaultTavilyFetchProvider,
  createDefaultTavilySearchProvider,
  createOrderedFetchProvider,
  createOrderedSearchProvider,
  createSerperImageProvider,
  createTavilyImageProvider,
  createWebAssetsTool,
  createWebImageSearchTool,
  createWebFetchTool,
  createWebSearchTool,
  FetchProviderRegistry,
  ocrImageBytes,
  SearchProviderRegistry,
  withFetchProviderDiagnostics,
  withSearchProviderDiagnostics,
  type FetchProvider,
  type ImageSearchProvider,
  type SearchProvider,
  type WebDiagnosticHandler,
} from "../plugins/web/index.js";
import type { AppConfig } from "./config.js";

function hasEnvValue(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

function hasSearchProviderKey(name: string): boolean {
  switch (name) {
    case "deepseek":
      return (
        hasEnvValue("DEEPSEEK_SEARCH_API_KEY") ||
        hasEnvValue("DEEPSEEK_API_KEY") ||
        hasEnvValue("LLM_API_KEY")
      );
    case "serper":
      return hasEnvValue("SERPER_API_KEY");
    case "tavily":
      return hasEnvValue("TAVILY_API_KEY");
    case "firecrawl":
      return hasEnvValue("FIRECRAWL_API_KEY");
    case "duckduckgo":
    case "360":
      return true;
    default:
      return false;
  }
}

function hasFetchProviderKey(name: string): boolean {
  switch (name) {
    case "deepseek":
      return (
        hasEnvValue("DEEPSEEK_FETCH_API_KEY") ||
        hasEnvValue("DEEPSEEK_SEARCH_API_KEY") ||
        hasEnvValue("DEEPSEEK_API_KEY") ||
        hasEnvValue("LLM_API_KEY")
      );
    case "tavily":
      return hasEnvValue("TAVILY_API_KEY");
    case "firecrawl":
      return hasEnvValue("FIRECRAWL_API_KEY");
    case "jina":
    case "direct":
      return true;
    default:
      return false;
  }
}

function createSearchProvider(name: string): SearchProvider {
  switch (name) {
    case "deepseek":
      return createDefaultDeepSeekSearchProvider();
    case "serper":
      return createDefaultSerperSearchProvider();
    case "tavily":
      return createDefaultTavilySearchProvider();
    case "firecrawl":
      return createDefaultFirecrawlSearchProvider();
    case "duckduckgo":
      return createDefaultDuckDuckGoSearchProvider();
    case "360":
      return createDefaultSo360SearchProvider();
    default:
      throw new Error(`未知的 web-search Provider：${name}`);
  }
}

function createFetchProvider(name: string): FetchProvider {
  switch (name) {
    case "deepseek":
      return createDefaultDeepSeekFetchProvider();
    case "tavily":
      return createDefaultTavilyFetchProvider();
    case "firecrawl":
      return createDefaultFirecrawlFetchProvider();
    case "jina":
      return createDefaultJinaFetchProvider();
    case "direct":
      return createDefaultDirectFetchProvider();
    default:
      throw new Error(`未知的 web-fetch Provider：${name}`);
  }
}

export interface CreateConfiguredToolsOptions {
  readonly onDiagnostic?: WebDiagnosticHandler;
}

export function createConfiguredTools(
  config: AppConfig,
  options: CreateConfiguredToolsOptions = {},
): AgentTool[] {
  if (!config.webSearch && !config.webFetch) {
    return [];
  }

  const onDiagnostic = options.onDiagnostic;

  const scope = createResearchScope({
    allowedDomains: config.allowedDomains,
    blockedDomains: config.blockedDomains,
  });
  const tools: AgentTool[] = [];

  if (config.webSearch) {
    const providerName = config.webSearchProvider;
    let searchProvider: SearchProvider;

    if (providerName === "auto") {
      const available: SearchProvider[] = [];

      if (hasSearchProviderKey("deepseek")) {
        available.push(createSearchProvider("deepseek"));
      }
      if (hasSearchProviderKey("serper")) {
        available.push(createSearchProvider("serper"));
      }
      if (hasSearchProviderKey("tavily")) {
        available.push(createSearchProvider("tavily"));
      }
      if (available.length === 0) {
        throw new Error(
          `没有可用的 web-search Provider：${providerName}`,
        );
      }

      searchProvider = createAdaptiveSearchProvider({
        providers: available,
        ...(onDiagnostic === undefined ? {} : { onDiagnostic }),
      });
    } else {
      const primary = createSearchProvider(providerName);
      const fallbacks = config.webSearchFallbackProviders
        .filter((name) => hasSearchProviderKey(name))
        .map((name) => createSearchProvider(name));

      const providers = [primary, ...fallbacks];

      searchProvider =
        fallbacks.length === 0
          ? withSearchProviderDiagnostics(primary, onDiagnostic)
          : createOrderedSearchProvider({
              providers,
              maxProvidersPerCall: providers.length,
              ...(onDiagnostic === undefined ? {} : { onDiagnostic }),
            });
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
    const providerName = config.webFetchProvider;
    let fetchProvider: FetchProvider;

    if (providerName === "auto") {
      const available: FetchProvider[] = [];

      if (hasFetchProviderKey("deepseek")) {
        available.push(createFetchProvider("deepseek"));
      }
      if (hasFetchProviderKey("tavily")) {
        available.push(createFetchProvider("tavily"));
      }
      if (available.length === 0) {
        throw new Error(
          `没有可用的 web-fetch Provider：${providerName}`,
        );
      }

      fetchProvider = createAdaptiveFetchProvider({
        providers: available,
        ...(onDiagnostic === undefined ? {} : { onDiagnostic }),
      });
    } else {
      const primary = createFetchProvider(providerName);
      const fallbacks = config.webFetchFallbackProviders
        .filter((name) => hasFetchProviderKey(name))
        .map((name) => createFetchProvider(name));
      const providers = [primary, ...fallbacks];

      fetchProvider =
        fallbacks.length === 0
          ? withFetchProviderDiagnostics(primary, onDiagnostic)
          : createOrderedFetchProvider({
              providers,
              maxProvidersPerCall: providers.length,
              ...(onDiagnostic === undefined ? {} : { onDiagnostic }),
            });
    }

    const registry = new FetchProviderRegistry([fetchProvider]);
    tools.push(
      createWebFetchTool({
        registry,
        scope,
        defaultMaxChars: config.webFetchMaxChars,
        ...(onDiagnostic === undefined ? {} : { onDiagnostic }),
      }),
    );
  }

  if (config.webSearch || config.webFetch) {
    tools.push(
      createWebAssetsTool({
        scope,
        recognizeImageText: ocrImageBytes,
      }),
    );
  }

  return tools;
}
