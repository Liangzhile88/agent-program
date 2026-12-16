import { WebSearchInputError } from "../../../shared/errors.js";
import { compileSearchQuery } from "../../../shared/query.js";
import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../../types.js";
import type { DuckDuckGoSearchClient } from "./client.js";
import {
  mapDuckDuckGoSearchResults,
  parseDuckDuckGoHtml,
} from "./mapper.js";

const CAPABILITIES: SearchCapabilities = {
  searchTypes: ["web"],
  supportsContent: false,
  supportsDateFilter: false,
  supportsSiteFilter: true,
  supportsLanguageFilter: false,
  minLimit: 1,
  maxLimit: 20,
};

export interface DuckDuckGoSearchProvider extends SearchProvider {
  readonly id: "duckduckgo";
}

export function createDuckDuckGoSearchProvider(
  client: DuckDuckGoSearchClient,
  searchUrl: string,
): DuckDuckGoSearchProvider {
  return {
    id: "duckduckgo",
    label: "DuckDuckGo",
    capabilities: CAPABILITIES,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      if (request.searchType !== "web") {
        throw new WebSearchInputError("DuckDuckGo 仅支持 web 搜索。");
      }

      if (
        request.limit < CAPABILITIES.minLimit ||
        request.limit > CAPABILITIES.maxLimit
      ) {
        throw new WebSearchInputError(
          `DuckDuckGo 搜索条数必须在 1 到 ${CAPABILITIES.maxLimit} 之间。`,
        );
      }

      const html = await client.search(
        { q: compileSearchQuery(request) },
        signal,
      );
      const parsed = parseDuckDuckGoHtml(html, searchUrl);
      const results = mapDuckDuckGoSearchResults(parsed, request.limit);

      return {
        providerId: "duckduckgo",
        query: request.query,
        results,
        billable: false,
      };
    },
  };
}
