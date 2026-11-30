import { WebSearchInputError } from "../../../shared/errors.js";
import { compileSearchQuery } from "../../../shared/query.js";
import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../../types.js";
import type { SerperSearchClient } from "./client.js";
import { mapSerperSearchResponse } from "./mapper.js";

const CAPABILITIES: SearchCapabilities = {
  searchTypes: ["web"],
  supportsContent: false,
  supportsDateFilter: true,
  supportsSiteFilter: true,
  supportsLanguageFilter: true,
  minLimit: 1,
  maxLimit: 100,
};

export interface SerperSearchProvider extends SearchProvider {
  readonly id: "serper";
}

export function createSerperSearchProvider(
  client: SerperSearchClient,
  locale: { readonly country: string; readonly language: string },
): SerperSearchProvider {
  return {
    id: "serper",
    label: "Serper",
    capabilities: CAPABILITIES,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      if (request.searchType !== "web") {
        throw new WebSearchInputError("Serper 首版仅支持 web 搜索。");
      }

      if (request.limit < CAPABILITIES.minLimit || request.limit > 100) {
        throw new WebSearchInputError("Serper 搜索条数必须在 1 到 100 之间。");
      }

      const response = await client.search(
        {
          q: compileSearchQuery(request),
          num: request.limit,
          gl: locale.country,
          hl: locale.language,
        },
        signal,
      );
      const results = mapSerperSearchResponse(response);
      return {
        providerId: "serper",
        query: request.query,
        results,
        billable: results.length > 0,
      };
    },
  };
}
