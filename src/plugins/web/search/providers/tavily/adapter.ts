import { WebSearchInputError } from "../../../shared/errors.js";
import { compileSearchQuery } from "../../../shared/query.js";
import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../../types.js";
import type { TavilySearchClient } from "./client.js";
import type { TavilySearchDepth } from "./config.js";
import { mapTavilySearchResponse } from "./mapper.js";

const CAPABILITIES: SearchCapabilities = {
  searchTypes: ["web", "news"],
  supportsContent: true,
  supportsDateFilter: true,
  supportsSiteFilter: true,
  supportsLanguageFilter: false,
  minLimit: 1,
  maxLimit: 20,
};

export interface TavilySearchProvider extends SearchProvider {
  readonly id: "tavily";
}

export function createTavilySearchProvider(
  client: TavilySearchClient,
  searchDepth: TavilySearchDepth,
): TavilySearchProvider {
  return {
    id: "tavily",
    label: "Tavily",
    capabilities: CAPABILITIES,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      if (
        request.searchType !== "web" &&
        request.searchType !== "news"
      ) {
        throw new WebSearchInputError(
          "Tavily 首版仅支持 web 和 news 搜索。",
        );
      }

      if (request.limit < 1 || request.limit > CAPABILITIES.maxLimit) {
        throw new WebSearchInputError("Tavily 搜索条数必须在 1 到 20 之间。");
      }

      if ((request.filters?.languages ?? []).length > 0) {
        throw new WebSearchInputError("Tavily 首版不支持语言过滤。");
      }

      const response = await client.search(
        {
          query: compileSearchQuery(request, {
            omitSiteFilters: true,
            omitLanguageFilters: true,
            omitDateFilters: true,
          }),
          search_depth: searchDepth,
          max_results: request.limit,
          topic: request.searchType === "news" ? "news" : "general",
          include_raw_content: request.needContent ? "markdown" : false,
          include_published_date: true,
          ...(request.filters?.includeDomains === undefined
            ? {}
            : { include_domains: request.filters.includeDomains }),
          ...(request.filters?.excludeDomains === undefined
            ? {}
            : { exclude_domains: request.filters.excludeDomains }),
          ...(request.filters?.publishedAfter === undefined
            ? {}
            : { start_date: request.filters.publishedAfter }),
          ...(request.filters?.publishedBefore === undefined
            ? {}
            : { end_date: request.filters.publishedBefore }),
        },
        signal,
      );
      const results = mapTavilySearchResponse(response);
      return {
        providerId: "tavily",
        query: request.query,
        results,
        billable: results.length > 0,
      };
    },
  };
}
