import { WebSearchInputError } from "../../../shared/errors.js";
import { compileSearchQuery } from "../../../shared/query.js";
import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../../types.js";
import type { FirecrawlSearchClient } from "./client.js";
import { mapFirecrawlSearchResponse } from "./mapper.js";

const CAPABILITIES: SearchCapabilities = {
  searchTypes: ["web", "news"],
  supportsContent: false,
  supportsDateFilter: false,
  supportsSiteFilter: false,
  supportsLanguageFilter: false,
  minLimit: 1,
  maxLimit: 20,
};

export interface FirecrawlSearchProvider extends SearchProvider {
  readonly id: "firecrawl";
}

export function createFirecrawlSearchProvider(
  client: FirecrawlSearchClient,
): FirecrawlSearchProvider {
  return {
    id: "firecrawl",
    label: "Firecrawl",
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
          "Firecrawl 首版仅支持 web 和 news 搜索。",
        );
      }

      if (request.limit < CAPABILITIES.minLimit || request.limit > 20) {
        throw new WebSearchInputError(
          "Firecrawl 搜索条数必须在 1 到 20 之间。",
        );
      }

      const response = await client.search(
        {
          query: compileSearchQuery(request),
          limit: request.limit,
          sources: [{ type: request.searchType }],
        },
        signal,
      );
      const results = mapFirecrawlSearchResponse(
        response,
        request.searchType,
      );
      return {
        providerId: "firecrawl",
        query: request.query,
        results,
        billable: results.length > 0,
      };
    },
  };
}
