import { WebSearchInputError } from "../../../shared/errors.js";
import { compileSearchQuery } from "../../../shared/query.js";
import type {
  SearchCapabilities,
  SearchProvider,
  SearchRequest,
  SearchResponse,
} from "../../types.js";
import type { So360SearchClient } from "./client.js";
import {
  mapSo360SearchResults,
  parseSo360Html,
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

export interface So360SearchProvider extends SearchProvider {
  readonly id: "360";
}

export function createSo360SearchProvider(
  client: So360SearchClient,
  searchUrl: string,
): So360SearchProvider {
  return {
    id: "360",
    label: "360 Search",
    capabilities: CAPABILITIES,
    search: async (
      request: SearchRequest,
      signal?: AbortSignal,
    ): Promise<SearchResponse> => {
      if (request.searchType !== "web") {
        throw new WebSearchInputError("360 搜索仅支持 web 搜索。");
      }

      if (
        request.limit < CAPABILITIES.minLimit ||
        request.limit > CAPABILITIES.maxLimit
      ) {
        throw new WebSearchInputError(
          `360 搜索条数必须在 1 到 ${CAPABILITIES.maxLimit} 之间。`,
        );
      }

      const html = await client.search(
        { q: compileSearchQuery(request) },
        signal,
      );
      const parsed = parseSo360Html(html, searchUrl);
      const results = mapSo360SearchResults(parsed, request.limit);

      return {
        providerId: "360",
        query: request.query,
        results,
        billable: false,
      };
    },
  };
}
